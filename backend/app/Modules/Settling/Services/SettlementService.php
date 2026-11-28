<?php

namespace App\Modules\Settling\Services;

use App\Modules\Banking\Models\CurrentPayment;
use App\Modules\Contacts\Models\Contact;
use App\Modules\Investing\Services\InvestmentOpService;
use App\Modules\Settling\Models\Settlement;
use App\Modules\Shared\Support\ProductType;
use App\Modules\Trading\Models\Transaction;
use App\Modules\Trading\Services\AccountService;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use App\Modules\Shared\Support\DomainException;
use App\Modules\Shared\Support\PaymentMethod;


/**
 * منطق تسویه‌ی «پرداخت تمامی ریزمعاملات» (بخش ۸).
 */
class SettlementService
{
    /**
     * خرده‌ی مجازِ گِردکردن (ریال).
     *
     * مبلغِ پیشنهادیِ پرداخت در پنل تا ۱۰٬۰۰۰ ریال رند می‌شود، پس بعد از یک
     * پرداختِ کامل تا همین اندازه خرده روی فاکتور می‌ماند. این خرده «مانده»
     * حساب نمی‌شود — وگرنه فاکتور هیچ‌وقت بسته نمی‌شد.
     */
    private const ROUNDING_SLACK = 10000;

    /**
     * تسویه‌ی مبلغ absAmount روی پیش‌نویس‌های خرید/فروش یک مخاطب؛
     * مانده‌ها را به‌ترتیب صفر می‌کند و مقدار واقعاً اعمال‌شده را برمی‌گرداند.
     */
    /**
     * «مشتری به همکار»: بخشی از حسابِ مشتری با پرداخت به یکی از حساب‌های یک همکار تسویه می‌شود.
     * مانده‌ی مشتری کم می‌شود و یک تراکنش در معاملاتِ همان همکار (بازار) ثبت می‌شود.
     */
    public static function partnerPayment(int $customerId, string $scope, int $partnerId, array $account, float $amount, ?string $invoiceGroup = null): array
    {
        if ($amount <= 0) {
            throw new DomainException('مبلغ باید بزرگ‌تر از صفر باشد.');
        }
        $applied = self::apply($customerId, $scope, $amount, null, $invoiceGroup);

        $customer = Contact::find($customerId);
        $partner = Contact::find($partnerId);

        // کارت/شبایی که همین‌جا تازه وارد شده، از این به بعد جزوِ حساب‌های همان
        // همکار است تا دفعه‌ی بعد از فهرست انتخاب شود، نه دوباره دستی.
        self::rememberPartnerAccount($partner, $account);

        $settlement = Settlement::create([
            'contact_id' => $customerId,
            'scope' => $scope,
            'invoice_group' => $invoiceGroup,
            'direction' => 'in',
            'method' => PaymentMethod::VIA_PARTNER,
            'amount' => $applied,
            'allocations' => [['method' => PaymentMethod::VIA_PARTNER, 'amount' => $applied, 'partnerId' => $partnerId, 'account' => $account]],
            'date' => Carbon::now(),
        ]);

        // تراکنشِ ثبت‌شده در معاملاتِ همکار (بازار).
        // قاعده‌ی بازار: بدهکارتر شدنِ ما = مثبت. اینجا همکار بدهیِ ما را پرداخته،
        // پس بدهیِ ما به او زیاد شده → «دریافت» (+)، نه «پرداخت».
        //
        // عنوانِ ردیف عمداً نامِ صاحبِ کارت را نمی‌نویسد: این ردیف در کارتِ خودِ
        // همکار نشسته و باید به نامِ او شناخته شود، نه به نامِ حسابی که پول به آن
        // ریخته شده. جزئیاتِ حساب در values می‌ماند و در همان ردیف باز می‌شود.
        $partnerTx = Transaction::create([
            'contact_id' => $partnerId,
            'scope' => 'market',
            'mode' => ProductType::MODE_RECEIVE,
            'product_id' => null,
            'base_type' => 'cash',
            'product_name' => PaymentMethod::VIA_PARTNER,
            'payment_kind' => PaymentMethod::VIA_PARTNER,
            'values' => [
                'account' => $account,
                'fromCustomer' => $customer?->name,
                'settlementId' => $settlement->id,
                'invoiceGroup' => $invoiceGroup,
            ],
            'amount' => 0,
            'quantity' => $applied,
            'settled_amount' => 0,
            'status' => 'paid',
            'paid_at' => Carbon::now(),
        ]);

        // شناسه‌ی آن تراکنش در خودِ تسویه می‌ماند تا اگر فاکتور به پیش‌نویس
        // برگشت، بشود همان‌قدر از حسابِ همکار هم برگرداند.
        $settlement->update([
            'allocations' => [[
                'method' => PaymentMethod::VIA_PARTNER,
                'amount' => $applied,
                'partnerId' => $partnerId,
                'partnerName' => $partner?->name,
                'account' => $account,
                'partnerTxId' => $partnerTx->id,
            ]],
        ]);

        return ['applied' => $applied];
    }

    /**
     * افزودنِ حسابِ تازه‌واردشده به فهرستِ حساب‌های همکار.
     *
     * تکراری اضافه نمی‌شود: کارت یا شبا کلیدِ یکتایی است و اگر همان حساب از قبل
     * ثبت شده باشد، دوباره نوشته نمی‌شود.
     */
    private static function rememberPartnerAccount(?Contact $partner, array $account): void
    {
        $key = trim((string) ($account['accountNumber'] ?? '')).'|'.trim((string) ($account['sheba'] ?? ''));
        if (! $partner || $key === '|') {
            return;
        }

        $existing = (array) ($partner->partner_accounts ?? []);
        foreach ($existing as $a) {
            if (trim((string) ($a['accountNumber'] ?? '')).'|'.trim((string) ($a['sheba'] ?? '')) === $key) {
                return;
            }
        }

        $existing[] = $account;
        $partner->update(['partner_accounts' => $existing]);
    }

    /** کم‌کردنِ مبلغ از ماندهٔ حسابِ یک مخاطب — بیرون از کلاس هم لازم می‌شود. */
    public static function applyToBalance(int $contactId, string $scope, float $absAmount): float
    {
        return self::apply($contactId, $scope, $absAmount);
    }

    private static function apply(int $contactId, string $scope, float $absAmount, ?int $targetTxId = null, ?string $invoiceGroup = null): float
    {
        // قفلِ ردیف فقط داخلِ تراکنش معنا دارد. به‌جای اینکه به یادِ صداکننده‌ها
        // بسپاریم، خودمان تضمین می‌کنیم: اگر بیرونِ تراکنش صدا زده شد، همین‌جا
        // یکی باز می‌شود. (تراکنشِ تودرتو در لاراول به savepoint تبدیل می‌شود.)
        if (DB::transactionLevel() === 0) {
            return DB::transaction(fn () => self::applyLocked($contactId, $scope, $absAmount, $targetTxId, $invoiceGroup));
        }

        return self::applyLocked($contactId, $scope, $absAmount, $targetTxId, $invoiceGroup);
    }

    /** هسته‌ی تسویه — همیشه داخلِ تراکنش اجرا می‌شود. */
    private static function applyLocked(int $contactId, string $scope, float $absAmount, ?int $targetTxId, ?string $invoiceGroup): float
    {
        // قفلِ نوشتن: تا این تراکنش تمام نشود، تسویه‌ی هم‌زمانِ دیگری همین ردیف‌ها
        // را نمی‌خواند. بدونِ این، دو کاربر مانده‌ی یکسان می‌بینند و پول دوبار
        // تسویه می‌شود. (همه‌ی صداکننده‌ها داخلِ DB::transaction هستند.)
        $drafts = AccountService::draftsForUpdate($contactId, $scope)
            ->filter(fn (Transaction $t) => AccountService::affectsAccount($t));

        // تفکیک: اگر یک ریزمعامله‌ی مشخص هدف باشد، فقط همان تسویه می‌شود (نه همه).
        if ($targetTxId !== null) {
            $drafts = $drafts->filter(fn (Transaction $t) => (int) $t->id === $targetTxId);
        }
        // یا اگر یک فاکتور هدف باشد، فقط اقلامِ همان فاکتور
        if ($invoiceGroup !== null) {
            $ids = self::invoiceTxIds($invoiceGroup);
            $drafts = $drafts->filter(fn (Transaction $t) => in_array((int) $t->id, $ids, true));
        }

        $remaining = $absAmount;
        foreach ($drafts as $t) {
            if ($remaining <= 1e-6) {
                break;
            }
            $out = AccountService::outstanding($t);
            $outAbs = abs($out);
            if ($outAbs <= 1e-6) {
                continue;
            }
            $take = min($outAbs, $remaining);
            $sign = $out > 0 ? 1 : -1;
            $t->settled_amount = (float) $t->settled_amount + $sign * $take;
            $remaining -= $take;

            // باقیمانده‌ی کمتر از یک واحدِ گردکردن (۱۰۰۰ ریال) = کاملاً تسویه‌شده
            if (abs(AccountService::outstanding($t)) < 1000) {
                $t->settled_amount = AccountService::signedContribution($t); // دقیقاً صفر
                $t->status = 'paid';
                $t->paid_at = Carbon::now();
            }
            $t->save();
            InvestmentOpService::syncForTransaction($t); // سرمایه‌گذاریِ متصل مادی شود
        }

        return $absAmount - $remaining;
    }

    /**
     * ریز پرداخت: مبلغ کل بین چند روش تقسیم می‌شود (کش+صندوق، کارت‌به‌کارت،
     * حساب‌به‌حساب، پرداختنی جاری). هر خط مبلغ خودش را روی حساب اعمال می‌کند و
     * خطوط «پرداختنی جاری» یک بدهیِ آینده هم می‌سازند. مستقل از مثبت/منفی بودن حساب.
     *
     * @param  array<int, array{method:string, amount:float, cashRegisterId?:int, bank?:array}>  $lines
     */
    public static function split(int $contactId, string $scope, array $lines, ?string $date = null, ?int $targetTxId = null, ?string $invoiceGroup = null, ?string $note = null): array
    {
        $contact = Contact::find($contactId);
        $balance = AccountService::balance($contactId, $scope);

        // اول رکورد تسویه ساخته می‌شود تا بدهی‌های جاریِ ساخته‌شده به آن لینک شوند
        $settlement = Settlement::create([
            'contact_id' => $contactId,
            'scope' => $scope,
            // به فاکتور وصل می‌شود تا بعداً روی خودِ فاکتور بنویسیم چطور پرداخت شد
            'invoice_group' => $invoiceGroup,
            'direction' => $balance >= 0 ? 'in' : 'out',
            'method' => 'ریز پرداخت',
            'amount' => 0,
            'allocations' => [],
            // توضیحاتی که موقعِ پرداخت نوشته شده — روی فاکتور دیده می‌شود
            'note' => $note,
            'date' => ! empty($date) ? $date : now(),
        ]);

        $totalApplied = 0.0;
        $recorded = [];
        foreach ($lines as $line) {
            $amt = (float) ($line['amount'] ?? 0);
            if ($amt <= 0) {
                continue;
            }
            $method = $line['method'] ?? PaymentMethod::CASH;
            $applied = self::apply($contactId, $scope, $amt, $targetTxId, $invoiceGroup);
            $totalApplied += $applied;

            if ($method === PaymentMethod::CURRENT && $applied > 1e-6) {
                CurrentPayment::create(array_merge(self::bankFields($line['bank'] ?? []), [
                    'contact_id' => $contactId,
                    'settlement_id' => $settlement->id,
                    'contact_name' => $contact?->name,
                    'amount' => $applied,
                    'remaining' => $applied,
                    'direction' => 'out',
                    'phone' => ($line['bank']['phone'] ?? null) ?: $contact?->phone,
                    'status' => 'open',
                ]));
            }

            $recorded[] = [
                'method' => $method,
                'amount' => $applied,
                'bankAccountId' => $line['bankAccountId'] ?? null,
                'posDeviceId' => $line['posDeviceId'] ?? null,   // «پوز»: کدام دستگاه
            ];
        }

        if ($totalApplied <= 1e-6 && ! CurrentPayment::where('settlement_id', $settlement->id)->exists()) {
            // چیزی اعمال نشد و بدهیِ جاری‌ای هم نساخته — یعنی حساب همین الان
            // توسطِ کسِ دیگری تسویه شده. رکوردِ صفر در فهرست نماند.
            $settlement->delete();

            return ['applied' => 0.0, 'lines' => [], 'already_settled' => true];
        }

        $settlement->update(['amount' => $totalApplied, 'allocations' => $recorded]);

        return ['applied' => $totalApplied, 'lines' => $recorded];
    }

    /**
     * حذفِ یک ریز پرداخت و برگرداندنِ اثر آن:
     *   مبلغِ اعمال‌شده روی حساب برگردانده می‌شود (تراکنش‌ها دوباره باز می‌شوند)
     *   و بدهی‌های جاریِ ساخته‌شده از همین تسویه پاک می‌شوند.
     */
    public static function reverse(Settlement $s): void
    {
        // ۱) بدهی‌های جاریِ ساخته‌شده از این تسویه (ریز پرداختِ خروجی) پاک شوند
        CurrentPayment::where('settlement_id', $s->id)->delete();

        // ۲) اگر تسویه، تخصیص به بدهی‌های موجود بوده (ورودی)، آن بدهی‌ها برگردانده
        //    شوند؛ و خطِ «مشتری به همکار» از معاملاتِ همان همکار برداشته شود.
        foreach ((array) $s->allocations as $a) {
            $amount = (float) ($a['amount'] ?? 0);
            self::shrinkPartnerTransaction($a, $amount);
            self::restoreAllocation($a, $amount);
        }

        // ۳) مبلغِ اعمال‌شده روی حساب برگردانده شود (تراکنش‌ها دوباره باز می‌شوند)
        $remaining = (float) $s->amount;
        $rows = Transaction::where('contact_id', $s->contact_id)
            ->where('scope', $s->scope ?? 'dashboard')
            ->where('settled_amount', '!=', 0)
            ->orderByDesc('id')
            ->get()
            ->filter(fn (Transaction $t) => AccountService::affectsAccount($t));

        foreach ($rows as $t) {
            if ($remaining <= 1e-6) {
                break;
            }
            $settled = abs((float) $t->settled_amount);
            $take = min($settled, $remaining);
            $sign = $t->settled_amount > 0 ? 1 : -1;
            $t->settled_amount = (float) $t->settled_amount - $sign * $take;
            if (abs((float) $t->settled_amount) < 1000) {
                $t->settled_amount = 0;
                $t->status = 'draft';
                $t->paid_at = null;
            }
            $t->save();
            InvestmentOpService::syncForTransaction($t); // اثرِ سرمایه‌گذاری برگردد
            $remaining -= $take;
        }

        $s->delete();
    }

    /**
     * برگرداندنِ اثرِ همه‌ی ریز پرداخت‌هایی که یک ریزمعامله را تسویه کرده‌اند.
     *
     * پیش از حذفِ ریزمعامله لازم است؛ تسویه‌ها از تازه به قدیم برگردانده می‌شوند تا
     * جایی که دیگر مبلغِ تسویه‌شده‌ای روی این ریزمعامله نماند. با این متد، ماژول‌های
     * دیگر برای پاک‌کردنِ اثرِ پول لازم نیست جدولِ settlements را بشناسند.
     */
    public static function unwindFor(Transaction $t): void
    {
        if ((float) $t->settled_amount === 0.0) {
            return;
        }

        $settlements = Settlement::where('contact_id', $t->contact_id)
            ->where('scope', $t->scope ?? 'dashboard')
            ->orderByDesc('id')
            ->get();

        foreach ($settlements as $s) {
            if ((float) $t->fresh()->settled_amount === 0.0) {
                break;  // این ریزمعامله کاملاً برگشت خورد
            }
            self::reverse($s);
        }
    }

    /**
     * برگرداندنِ فقط «یک ریزمعامله»ی پرداخت‌شده به پیش‌نویس (بدون دست‌زدن به بقیه).
     *
     * سناریو: چند ریزمعامله با یک «پرداختنی جاری» باهم تسویه شده‌اند. حالا فقط یکی
     * برمی‌گردد به پیش‌نویس؛ باید همان‌قدر (سهمِ خودش) از تسویه/پرداختنیِ جاری کم شود،
     * نه کلِ تسویه. مثال: خرید −۱۰۰م و −۵۰م باهم پرداختنیِ جاریِ ۱۵۰م شدند؛ با برگشتِ
     * ۵۰م، پرداختنیِ جاری می‌شود ۱۰۰م و فقط همان ریزمعامله پیش‌نویس می‌شود.
     */
    public static function reverseTransaction(Transaction $t): void
    {
        $portion = abs((float) $t->settled_amount);

        // ۱) خودِ ریزمعامله دوباره باز/پیش‌نویس می‌شود
        $t->settled_amount = 0;
        $t->status = 'draft';
        $t->paid_at = null;
        $t->save();
        InvestmentOpService::syncForTransaction($t); // اثرِ سرمایه‌گذاری برگردد

        if ($portion <= 1e-6) {
            return; // بازار یا تسویه‌نشده — چیزی برای برگرداندن نیست
        }

        // ۲) به‌اندازه‌ی سهمِ همین ریزمعامله از تسویه‌ها (جدیدترین اول) کم می‌شود:
        //    مبلغِ تسویه، پرداختنی‌های جاریِ لینک‌شده، و خطوطِ تخصیص — تا صفر شدنِ سهم.
        $settlements = Settlement::where('contact_id', $t->contact_id)
            ->where('scope', $t->scope ?? 'dashboard')
            ->where('amount', '>', 0)
            ->orderByDesc('id')
            ->get();

        $remaining = $portion;
        foreach ($settlements as $s) {
            if ($remaining <= 1e-6) {
                break;
            }
            $take = min((float) $s->amount, $remaining);

            self::shrinkCurrentPayments($s->id, $take);
            $s->allocations = self::shrinkAllocations((array) $s->allocations, $take);
            $s->amount = (float) $s->amount - $take;

            if ((float) $s->amount <= 1e-6) {
                CurrentPayment::where('settlement_id', $s->id)->delete();
                $s->delete();
            } else {
                $s->save();
            }
            $remaining -= $take;
        }
    }

    /**
     * برگرداندنِ سهمِ یک خطِ تخصیص به بدهیِ جاریِ مقصد.
     *
     * یک جای واحد برای هر دو مسیرِ برگشت — چه کلِ تسویه حذف شود و چه فقط سهمِ
     * یک ریزمعامله از آن کم شود. پیش از این فقط مسیرِ اول این کار را می‌کرد و
     * مسیرِ دوم تسویه را پاک می‌کرد بی‌آنکه بدهی را باز کند.
     */
    private static function restoreAllocation(array $a, float $amount): void
    {
        // رکوردهای قدیمیِ «از حسابِ مشتری» این کلید را با نامِ دیگری دارند
        $paymentId = $a['paymentId'] ?? $a['currentPaymentId'] ?? null;
        if (! $paymentId || $amount <= 1e-6) {
            return;
        }
        $cp = CurrentPayment::find($paymentId);
        if (! $cp) {
            return;
        }

        // مانده هیچ‌وقت از کلِ بدهی بیشتر نمی‌شود
        $cp->remaining = min((float) $cp->amount, (float) $cp->remaining + $amount);
        if ($cp->remaining > 1e-6) {
            $cp->status = 'open';
            $cp->settled_at = null;
        }
        $cp->payments = self::reduceEntry((array) $cp->payments, $amount);
        $cp->save();
    }

    /**
     * کم‌کردنِ یک پرداختِ برگشت‌خورده از جزئیاتِ بدهیِ جاری.
     * از تازه‌ترین شروع می‌کند؛ ردیفی که صفر شود کلاً برداشته می‌شود — وگرنه در
     * «نمایش جزئیات» پرداختی دیده می‌شد که برگشت خورده و جمعِ ردیف‌ها با مانده
     * نمی‌خواند.
     */
    private static function reduceEntry(array $payments, float $amount): array
    {
        $left = $amount;
        for ($i = count($payments) - 1; $i >= 0 && $left > 1e-6; $i--) {
            $amt = (float) ($payments[$i]['amount'] ?? 0);
            if ($amt <= 0) {
                continue;
            }
            $cut = min($amt, $left);
            $payments[$i]['amount'] = $amt - $cut;
            $left -= $cut;
        }

        return array_values(array_filter($payments, fn ($p) => (float) ($p['amount'] ?? 0) > 1e-6));
    }

    /** کم‌کردنِ مجموعِ $take از پرداختنی‌های جاریِ یک تسویه (جدیدترین اول) */
    private static function shrinkCurrentPayments(int $settlementId, float $take): void
    {
        $cps = CurrentPayment::where('settlement_id', $settlementId)->orderByDesc('id')->get();
        $left = $take;
        foreach ($cps as $cp) {
            if ($left <= 1e-6) {
                break;
            }
            $cut = min((float) $cp->amount, $left);
            $cp->amount = (float) $cp->amount - $cut;
            $cp->remaining = max(0, (float) $cp->remaining - $cut);
            if ((float) $cp->amount <= 1e-6) {
                $cp->delete();
            } else {
                $cp->save();
            }
            $left -= $cut;
        }
    }

    /**
     * کم‌کردنِ مجموعِ $take از مبالغِ خطوطِ تخصیص (از آخر) و حذفِ خطِ صفرشده.
     *
     * خطِ «مشتری به همکار» علاوه بر خودش، معامله‌ی بازارِ همان همکار را هم به
     * همان اندازه کوچک می‌کند — دقیقاً همان خطی که کم شد، نه بیشتر و نه کمتر.
     */
    private static function shrinkAllocations(array $allocations, float $take): array
    {
        $left = $take;
        for ($i = count($allocations) - 1; $i >= 0 && $left > 1e-6; $i--) {
            $amt = (float) ($allocations[$i]['amount'] ?? 0);
            if ($amt <= 0) {
                continue;
            }
            $cut = min($amt, $left);
            $allocations[$i]['amount'] = $amt - $cut;
            self::shrinkPartnerTransaction($allocations[$i], $cut);
            // سهمی که از این خط برداشته شد باید به بدهیِ جاریِ مقصد برگردد.
            // بدونِ این، برگشتِ یک ریزمعامله تسویه را پاک می‌کرد ولی بدهی
            // تسویه‌شده می‌ماند — یعنی پولی که هیچ‌وقت پرداخت نشد، پرداخت‌شده
            // حساب می‌شد.
            self::restoreAllocation($allocations[$i], $cut);
            $left -= $cut;
        }

        return array_values(array_filter($allocations, fn ($a) => (float) ($a['amount'] ?? 0) > 1e-6));
    }

    /**
     * برگرداندنِ سهمی از یک پرداختِ «مشتری به همکار» از معاملاتِ خودِ همکار.
     *
     * پولی که مشتری به حسابِ همکار ریخته بود، با برگشتِ فاکتور به پیش‌نویس دیگر
     * پرداخت‌نشده است؛ اگر آن خط در بازارِ همکار بماند، هم حسابِ همکار غلط
     * می‌شود و هم معلوم نیست فاکتور واقعاً برگشته یا نه. صفر که شد پاک می‌شود؛
     * پرداختِ دوباره‌ی همان فاکتور، خطِ تازه‌ی خودش را می‌سازد.
     *
     * @param  array<string, mixed>  $allocation  خطِ تخصیصِ همین تسویه
     */
    private static function shrinkPartnerTransaction(array $allocation, float $cut): void
    {
        $txId = $allocation['partnerTxId'] ?? null;
        if (! $txId || $cut <= 1e-6) {
            return;
        }

        $tx = Transaction::find($txId);
        if (! $tx) {
            return;   // دستی پاک شده — چیزی برای برگرداندن نمانده
        }

        $tx->quantity = (float) $tx->quantity - $cut;
        if ((float) $tx->quantity <= 1e-6) {
            $tx->delete();
        } else {
            $tx->save();
        }
    }

    /** شناسه‌ی ریزمعامله‌های یک فاکتور (خودِ اقلام + اثرِ ریالیِ سرمایه‌گذاری‌هایش) */
    public static function invoiceTxIds(string $invoiceGroup): array
    {
        $ids = Transaction::where('invoice_group', $invoiceGroup)->pluck('id')->all();
        $opIds = InvestmentOpService::accountTxIdsForInvoice($invoiceGroup);

        return array_map('intval', array_merge($ids, $opIds));
    }

    /**
     * پرداختِ کلِ یک فاکتور: مبلغِ خالصِ فاکتور با روش‌های انتخابی تسویه می‌شود و بعد
     * اقلامِ باقی‌مانده‌ی همان فاکتور (که با هم خنثی می‌شوند، مثلِ خرید و فروشِ هم‌زمان)
     * تسویه‌شده علامت می‌خورند — وگرنه هیچ‌کدام کامل «پرداخت‌شده» نمی‌شدند.
     */
    public static function settleInvoice(int $contactId, string $scope, string $invoiceGroup, array $lines, ?string $date = null, ?string $note = null): array
    {
        /*
         | فاکتوری که هنوز مانده دارد، بدونِ روشِ پرداخت بسته نمی‌شود.
         |
         | «بدونِ خط» فقط برای فاکتورهای واقعاً صفر است (کالا به کالا، تبدیل، یا
         | آنچه قبلاً با «مشتری به همکار» پرداخت شده). اگر مانده‌ای هست ولی خطی
         | نیامده، یعنی صفحه با نسخه‌ی قدیمیِ داده کار می‌کند؛ بستنِ بی‌صدای فاکتور
         | در این حالت پول را از حساب کم می‌کند بی‌آنکه هیچ پرداختی ثبت شود.
         */
        if (empty($lines)) {
            $pending = Transaction::whereIn('id', self::invoiceTxIds($invoiceGroup))
                ->where('status', 'draft')
                ->get()
                ->sum(fn (Transaction $t) => AccountService::outstanding($t));

            /*
             | «مانده» یعنی مانده‌ی واقعی، نه خرده‌ی گِردکردن: مبلغِ پیشنهادیِ
             | پرداخت تا ۱۰٬۰۰۰ ریال رند می‌شود، پس تا همین اندازه خرده می‌تواند
             | بماند و فاکتور باید بسته شود.
             */
            if (abs($pending) > self::ROUNDING_SLACK) {
                throw ValidationException::withMessages([
                    'lines' => 'این فاکتور '.number_format(abs($pending))
                        .' ریال مانده دارد ولی روشِ پرداختی برایش نیامده است. صفحه را تازه کنید و دوباره پرداخت را بزنید.',
                ]);
            }
        }

        // اگر خطی نمانده (مثلاً همه‌ی مبلغ با «مشتری به همکار» پرداخت شده)، فقط فاکتور بسته می‌شود
        $res = empty($lines)
            ? ['applied' => 0, 'lines' => []]
            : self::split($contactId, $scope, $lines, $date, null, $invoiceGroup, $note);

        // فاکتوری که خطِ ریز پرداخت ندارد (کلاً با «مشتری به همکار» پرداخت شده یا
        // جمعش صفر است) هم باید توضیحاتش بماند: روی تسویه‌ی خودِ همان فاکتور
        // می‌نشیند، وگرنه هیچ‌جا ثبت نمی‌شد.
        if (empty($lines) && $note !== null && trim($note) !== '') {
            Settlement::where('invoice_group', $invoiceGroup)
                ->orderByDesc('id')
                ->first()
                ?->update(['note' => $note]);
        }

        $ids = self::invoiceTxIds($invoiceGroup);
        /*
         | ترتیب مهم است و باید همان ترتیبِ ثبت باشد: «افزودن به سرمایه» باید پیش
         | از «برداشت» و «محاسبه‌ی درآمد»ِ همان سرمایه اعمال شود، وگرنه آن‌ها هدفی
         | برای کار کردن ندارند و بی‌صدا پیش‌نویس می‌مانند.
         |
         | بدونِ orderBy، ترتیبِ خروجیِ MySQL تضمینی نیست؛ روی یک سرور ممکن است
         | با ترتیبِ شناسه بیاید و روی سرورِ دیگر نه — و همان می‌شود «روی سرور
         | باگ‌های عجیب می‌خورد».
         */
        $rest = Transaction::whereIn('id', $ids)->where('status', 'draft')->orderBy('id')->get();
        foreach ($rest as $t) {
            $t->update([
                'settled_amount' => AccountService::signedContribution($t),
                'status' => 'paid',
                'paid_at' => Carbon::now(),
            ]);
            InvestmentOpService::syncForTransaction($t->fresh());
        }

        // عملیات‌هایی که ریزمعامله‌ی حساب ندارند (سرمایه‌ی پیشین) با تسویه‌ی
        // ریزمعامله‌ها قطعی نمی‌شوند؛ همین‌جا همراهِ فاکتور بسته می‌شوند.
        InvestmentOpService::materializeUnpayableInGroup($invoiceGroup);
        // و اگر عملیاتی موقعِ اعمال هدفی نداشت (سرمایه‌اش هنوز ساخته نشده بود)،
        // حالا که همه‌ی اقلام بسته شده‌اند یک بار دیگر امتحان می‌شود
        InvestmentOpService::retryUnappliedInGroup($invoiceGroup);

        return $res + ['closed' => $rest->count()];
    }

    /** روش‌های مستقیم: کش/کارت/پوز/انتقال */
    public static function direct(int $contactId, string $scope, string $method, ?int $posDeviceId = null): array
    {
        $balance = AccountService::balance($contactId, $scope);

        // پیش از تسویه، تراکنش‌های درگیر را برمی‌داریم تا در صورت «پوز» نشانه‌گذاری شوند
        $affected = AccountService::draftsForUpdate($contactId, $scope)
            ->filter(fn (Transaction $t) => AccountService::affectsAccount($t))
            ->filter(fn (Transaction $t) => abs(AccountService::outstanding($t)) > 1e-6);

        $applied = self::apply($contactId, $scope, abs($balance));

        // پول پوز فقط بعد از نیمه‌شبِ همان روز روی موجودی می‌نشیند
        if ($method === PaymentMethod::POS) {
            $settlesAt = Carbon::now()->addDay()->startOfDay();
            foreach ($affected as $t) {
                $t->pos_device_id = $posDeviceId;
                $t->pos_settles_at = $settlesAt;
                $t->save();
            }
        }

        Settlement::create([
            'contact_id' => $contactId,
            'scope' => $scope,
            'direction' => $balance > 0 ? 'in' : 'out',
            'method' => $method,
            'pos_device_id' => $method === PaymentMethod::POS ? $posDeviceId : null,
            'amount' => $applied,
        ]);

        return ['applied' => $applied];
    }

    /**
     * فیلدهای مشترک یک بدهیِ جاری از روی اطلاعات بانکی.
     * از آرایه‌ی cards پشتیبانی می‌کند؛ کارت اول در ستون‌های سازگاری هم ذخیره می‌شود.
     */
    private static function bankFields(array $bank): array
    {
        $cards = $bank['cards'] ?? null;
        if (! is_array($cards) || ! count($cards)) {
            // سازگاری با فرم تک‌کارتِ قدیمی
            $cards = [[
                'cardNumber' => $bank['cardNumber'] ?? null,
                'sheba' => $bank['sheba'] ?? null,
                'holderName' => $bank['holderName'] ?? null,
            ]];
        }
        $first = $cards[0];

        return [
            'product_label' => $bank['productLabel'] ?? null,
            'card_number' => $first['cardNumber'] ?? null,
            'sheba' => $first['sheba'] ?? null,
            'holder_name' => $first['holderName'] ?? null,
            'cards' => $cards,
            'phone' => $bank['phone'] ?? null,
            'due_date' => $bank['dueDate'] ?? null,
            'due_time' => $bank['dueTime'] ?? null,
        ];
    }

    /** خروجی + پرداختنی جاری: ساخت رکورد بدهی به مشتری و تسویه‌ی پیش‌نویس‌ها */
    public static function outgoingCurrent(int $contactId, string $scope, array $bank): array
    {
        $balance = AccountService::balance($contactId, $scope);
        $abs = abs($balance);
        $contact = Contact::find($contactId);

        $record = CurrentPayment::create(array_merge(self::bankFields($bank), [
            'contact_id' => $contactId,
            'contact_name' => $contact?->name,
            'amount' => $abs,
            'remaining' => $abs,
            'direction' => 'out',
            'phone' => $bank['phone'] ?? $contact?->phone,
            'status' => 'open',
        ]));

        self::apply($contactId, $scope, $abs);

        return ['record' => $record];
    }

    /**
     * بازار — «پرداختنی جاری» برای یک ریزمعامله‌ی پرداخت:
     * یک بدهی جاری به مبلغ خودِ همان معامله ساخته می‌شود (نه کل حساب مخاطب).
     */
    public static function currentForTransaction(Transaction $tx, array $bank, float $amount): CurrentPayment
    {
        $contact = Contact::find($tx->contact_id);
        $abs = abs($amount);
        $fields = self::bankFields($bank);
        $fields['product_label'] = $fields['product_label'] ?? $tx->product_name;

        return CurrentPayment::create(array_merge($fields, [
            'contact_id' => $tx->contact_id,
            'contact_name' => $contact?->name,
            'amount' => $abs,
            'remaining' => $abs,
            'direction' => 'out',
            'phone' => $bank['phone'] ?? $contact?->phone,
            'status' => 'open',
        ]));
    }

    /**
     * بازار — «پرداختنی جاری» برای یک ریزمعامله‌ی دریافت:
     * پول دریافتی به یک/چند بدهی جاریِ باز تخصیص داده می‌شود.
     * @param  array<int, array{paymentId:int, amount:float}>  $allocations
     */
    public static function allocateToCurrent(array $allocations, float $cap, ?int $byContactId = null): float
    {
        $total = 0.0;
        foreach ($allocations as $a) {
            $rec = CurrentPayment::find($a['paymentId'] ?? null);
            if (! $rec || $rec->status !== 'open') {
                continue;
            }
            $amt = min((float) ($a['amount'] ?? 0), (float) $rec->remaining, $cap - $total);
            if ($amt <= 0) {
                continue;
            }
            self::recordAllocation($rec, $amt, $a, $byContactId);
            $rec->remaining = max(0, (float) $rec->remaining - $amt);
            if ($rec->remaining <= 1e-6) {
                $rec->status = 'settled';
                $rec->settled_at = Carbon::now();
            }
            $rec->save();
            $total += $amt;
        }

        return $total;
    }

    /**
     * ورودی + پرداختنی جاری: تخصیص مبلغ ورودی به یک/چند پرداختنی جاری.
     * @param  array<int, array{paymentId:int, amount:float}>  $allocations
     */
    /**
     * ثبتِ جزئیاتِ تخصیصِ ورودی روی خودِ بدهیِ جاری (چه شخصی، چه تاریخی، چه مبلغی + عکس فیش).
     * در همان آرایه‌ی payments ذخیره می‌شود تا «نمایش جزئیات» و «مشاهده فیش» از آن بخوانند.
     */
    private static function recordAllocation(CurrentPayment $rec, float $amt, array $a, ?int $byContactId): void
    {
        $payments = $rec->payments ?? [];
        $payments[] = [
            'kind' => 'تخصیص دریافتی',
            'amount' => $amt,
            'receipt' => $a['receipt'] ?? null,
            'date' => Carbon::now()->toISOString(),
            'byContactId' => $byContactId,
            'byContact' => $byContactId ? (Contact::find($byContactId)?->name ?? '') : '',
        ];
        $rec->payments = $payments;
    }

    public static function incomingCurrent(int $contactId, string $scope, array $allocations): array
    {
        $balance = AccountService::balance($contactId, $scope);
        if ($balance <= 0) {
            return ['applied' => 0];
        }

        $totalAllocated = 0.0;
        foreach ($allocations as $a) {
            $rec = CurrentPayment::find($a['paymentId'] ?? null);
            if (! $rec || $rec->status !== 'open') {
                continue;
            }
            $amt = min((float) ($a['amount'] ?? 0), (float) $rec->remaining, $balance - $totalAllocated);
            if ($amt <= 0) {
                continue;
            }
            self::recordAllocation($rec, $amt, $a, $contactId);
            $rec->remaining = max(0, (float) $rec->remaining - $amt);
            if ($rec->remaining <= 1e-6) {
                $rec->status = 'settled';
                $rec->settled_at = Carbon::now();
            }
            $rec->save();
            $totalAllocated += $amt;
        }

        $applied = self::apply($contactId, $scope, $totalAllocated);

        Settlement::create([
            'contact_id' => $contactId,
            'scope' => $scope,
            'direction' => 'in',
            'method' => PaymentMethod::CURRENT,
            'amount' => $applied,
            'allocations' => $allocations,
        ]);

        return ['applied' => $totalAllocated];
    }
}
