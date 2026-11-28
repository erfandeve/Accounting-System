<?php

namespace App\Modules\Banking\Services;

use App\Modules\Banking\Models\CurrentPayment;
use App\Modules\Contacts\Models\Contact;
use App\Modules\Settling\Models\Settlement;
use App\Modules\Settling\Services\SettlementService;
use App\Modules\Shared\Support\DomainException;
use App\Modules\Trading\Services\AccountService;
use Illuminate\Support\Facades\DB;

/**
 * «پرداختنی جاری» — پولی که قرار است بعداً جابه‌جا شود: ساخت، پرداخت و بستنِ آن.
 *
 * ساختنِ این رکورد (به‌ویژه شکل‌دادنِ کارت‌ها) پیش‌تر در سه جا کپی شده بود؛ حالا
 * تنها راهِ ساختنش همین‌جاست و ماژول‌های دیگر ستون‌های جدول را نمی‌شناسند.
 *
 * هر پرداختی ردیف را داخلِ تراکنش قفل می‌کند: بدونِ آن، دو پرداختِ هم‌زمان هر دو
 * ماندهٔ قدیمی را می‌خوانند و بیشتر از بدهی پرداخت می‌شود.
 */
class CurrentPaymentService
{
    public const IN = 'in';    // پول قرار است به ما برسد
    public const OUT = 'out';  // پول قرار است از ما برود

    /** روشی که در ریز پرداخت‌های مشتری برای «پرداخت از محلِ طلبِ او» ثبت می‌شود */
    private const FROM_CUSTOMER = 'پرداخت به پرداختنی جاری';

    /**
     * ثبتِ یک بدهی/طلبِ آینده.
     *
     * @param  string  $party  عنوانی که در فهرست دیده می‌شود، مثل «کارگاه: فلانی»
     * @param  array  $bank  اطلاعاتِ کارت/شبا/تلفن/سررسید که کاربر وارد کرده
     * @param  string|null  $fallbackPhone  اگر در $bank تلفنی نبود
     */
    public static function open(
        string $party,
        float $amount,
        string $direction,
        array $bank = [],
        ?string $fallbackPhone = null,
    ): CurrentPayment {
        $cards = self::cards($bank);

        return CurrentPayment::create([
            'contact_id' => null,
            'contact_name' => $party,
            'amount' => $amount,
            'remaining' => $amount,
            'direction' => $direction,
            'card_number' => $cards[0]['cardNumber'] ?? '',
            'sheba' => $cards[0]['sheba'] ?? '',
            'holder_name' => $cards[0]['holderName'] ?? '',
            'cards' => $cards,
            'phone' => $bank['phone'] ?? $fallbackPhone,
            'due_date' => $bank['dueDate'] ?? null,
            'status' => 'open',
        ]);
    }

    /**
     * پرداخت از حساب/صندوق: مبلغی از این بدهی پرداخت می‌شود، مانده کم می‌شود و
     * با رسیدن به صفر، بدهی «تسویه» می‌گردد.
     *
     * ردیف داخلِ تراکنش قفل می‌شود تا خواندنِ مانده و کم‌کردنش اتمیک باشد؛ وگرنه
     * دو پرداختِ هم‌زمان هر دو همان ماندهٔ قدیمی را می‌بینند و بیش از بدهی پرداخت می‌شود.
     */
    public static function pay(CurrentPayment $payment, float $amount, ?int $accountId, ?string $receipt): CurrentPayment
    {
        return DB::transaction(function () use ($payment, $amount, $accountId, $receipt) {
            $cp = self::lock($payment);
            $applied = min($amount, (float) $cp->remaining);
            if ($applied <= 0) {
                throw new DomainException('مانده‌ای برای پرداخت وجود ندارد.');
            }

            return self::settlePortion($cp, $applied, [
                'accountId' => $accountId,
                'amount' => $applied,
                'receipt' => $receipt,
                'date' => now()->toISOString(),
            ]);
        });
    }

    /**
     * پرداختِ این بدهی از محلِ طلبِ یک مشتری: مبلغ از حسابِ مشتری کم می‌شود (و در
     * ریز پرداخت‌هایش ثبت می‌شود) و ماندهٔ همین بدهی به همان اندازه کم می‌شود.
     */
    public static function payFromCustomer(CurrentPayment $payment, Contact $customer, float $amount, ?string $receipt): CurrentPayment
    {
        return DB::transaction(function () use ($payment, $customer, $amount, $receipt) {
            // قفلِ ردیفِ بدهی و خواندنِ تازه‌ی طلبِ مشتری، هر دو داخلِ یک تراکنش
            $cp = self::lock($payment);

            $balance = AccountService::balance($customer->id, 'dashboard');
            if ($balance <= 1) {
                throw new DomainException('حساب این مشتری مثبت نیست.');
            }

            $amount = min($amount, (float) $cp->remaining, $balance);
            if ($amount <= 0) {
                throw new DomainException('مبلغِ قابلِ انتقال صفر است.');
            }

            // ۱) از حسابِ مشتری کم می‌شود
            $applied = SettlementService::applyToBalance($customer->id, 'dashboard', $amount);

            // ۲) در ریز پرداخت‌های همان مشتری ثبت می‌شود
            Settlement::create([
                'contact_id' => $customer->id,
                'scope' => 'dashboard',
                'direction' => 'in',
                'method' => self::FROM_CUSTOMER,
                'amount' => $applied,
                'allocations' => [[
                    'method' => self::FROM_CUSTOMER,
                    'amount' => $applied,
                    // کلیدش باید «paymentId» باشد: برگشتِ تسویه با همین نام دنبالِ
                    // بدهیِ جاری می‌گردد تا مانده‌اش را برگرداند. با نامِ دیگر،
                    // برگشت بی‌صدا از رویش رد می‌شد و بدهی تسویه‌شده می‌ماند.
                    'paymentId' => $cp->id,
                    'currentPaymentId' => $cp->id,   // برای رکوردهای قدیمی
                    'to' => $cp->contact_name,
                ]],
                'date' => now(),
            ]);

            // ۳) ماندهٔ همین بدهی کم می‌شود
            return self::settlePortion($cp, $applied, [
                'accountId' => null,
                'fromCustomerId' => (string) $customer->id,
                'fromCustomerName' => $customer->name,
                'amount' => $applied,
                'receipt' => $receipt,
                'date' => now()->toISOString(),
            ]);
        });
    }

    /** افزودنِ عکسِ فیش به یک بدهیِ جاری (بدونِ اثرِ مالی). */
    public static function addReceipt(CurrentPayment $payment, string $receipt): CurrentPayment
    {
        return self::appendEntry($payment, [
            'kind' => 'فیش',
            'amount' => 0,
            'receipt' => $receipt,
            'date' => now()->toISOString(),
        ]);
    }

    /** ست/حذفِ عکسِ فیشِ یک ردیفِ مشخص از جزئیات؛ receipt خالی یعنی حذفِ عکس. */
    public static function setEntryReceipt(CurrentPayment $payment, int $index, ?string $receipt): CurrentPayment
    {
        $entries = $payment->payments ?? [];
        if (! isset($entries[$index])) {
            throw DomainException::notFound('ردیف یافت نشد.');
        }

        $entries[$index]['receipt'] = $receipt;
        $payment->payments = $entries;
        $payment->save();

        return $payment->refresh();
    }

    /** بستنِ یک پرداختنیِ جاری وقتی چیزی که ساخته بودش حذف می‌شود. */
    public static function drop(?int $id): void
    {
        if ($id) {
            CurrentPayment::whereKey($id)->delete();
        }
    }

    /** ثبتِ یک ردیفِ پرداخت + کم‌کردنِ مانده؛ با رسیدن به صفر بدهی بسته می‌شود. */
    private static function settlePortion(CurrentPayment $cp, float $applied, array $entry): CurrentPayment
    {
        $cp->payments = array_merge($cp->payments ?? [], [$entry]);
        $cp->remaining = max(0, (float) $cp->remaining - $applied);
        if ($cp->remaining <= 1e-6) {
            $cp->status = 'settled';
            $cp->settled_at = now();
        }
        $cp->save();

        return $cp->refresh();
    }

    /** افزودنِ یک ردیف به جزئیات، بدونِ دست‌زدن به مانده. */
    private static function appendEntry(CurrentPayment $payment, array $entry): CurrentPayment
    {
        $payment->payments = array_merge($payment->payments ?? [], [$entry]);
        $payment->save();

        return $payment->refresh();
    }

    /** ردیفِ بدهی با قفلِ نوشتن — همیشه داخلِ تراکنش. */
    private static function lock(CurrentPayment $payment): CurrentPayment
    {
        return CurrentPayment::whereKey($payment->getKey())->lockForUpdate()->first()
            ?? throw DomainException::notFound('این بدهی پیدا نشد.');
    }

    /**
     * فرمِ قدیمی یک کارت را تک‌تک می‌فرستد و فرمِ جدید فهرستِ cards را؛
     * هر دو به یک فهرست تبدیل می‌شوند.
     */
    private static function cards(array $bank): array
    {
        if (! empty($bank['cards'])) {
            return $bank['cards'];
        }

        return [[
            'cardNumber' => $bank['cardNumber'] ?? '',
            'sheba' => $bank['sheba'] ?? '',
            'holderName' => $bank['holderName'] ?? '',
        ]];
    }
}
