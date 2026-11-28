<?php

namespace App\Modules\Trading\Services;

use App\Modules\Auditing\Support\Auditor;
use App\Modules\Catalog\Models\Product;
use App\Modules\Investing\Services\InvestmentIncome;
use App\Modules\Settling\Services\SettlementService;
use App\Modules\Shared\Support\PaymentMethod;
use App\Modules\Shared\Support\ProductType;
use App\Modules\Trading\Models\ArchivedTransaction;
use App\Modules\Trading\Models\Transaction;
use Illuminate\Support\Facades\DB;

/**
 * چرخه‌ی عمرِ یک ریزمعامله: ثبت، ویرایش، تغییرِ وضعیت و حذف (بایگانی).
 *
 * همه‌ی قواعدِ پول اینجاست و کنترلر فقط ورودی/خروجی HTTP را می‌گیرد و می‌دهد.
 * هر متدی که وضعیت را عوض می‌کند ردیف را داخلِ تراکنش قفل می‌کند تا دو درخواستِ
 * هم‌زمان یک اثر را دوبار اعمال نکنند.
 */
class TransactionService
{
    /**
     * ثبتِ یک ریزمعامله از داده‌ی اعتبارسنجی‌شده.
     * مبلغ و مقدار همیشه سمتِ سرور محاسبه می‌شود؛ به عددِ کلاینت اعتماد نمی‌کنیم.
     */
    public static function create(array $data): Transaction
    {
        $product = Product::find($data['product_id']);
        $scope = $data['scope'] ?? 'dashboard';
        $isMarket = $scope === 'market';   // بازار پیش‌نویس ندارد؛ مستقیم قطعی ثبت می‌شود

        $computed = self::price($product->base_type, $data['mode'], $data['values'] ?? []);

        // پولِ پوز فقط بعد از نیمه‌شبِ همان روز روی موجودی می‌نشیند
        $posDeviceId = ($data['payment_kind'] ?? null) === PaymentMethod::POS ? ($data['pos_device_id'] ?? null) : null;

        $tx = Transaction::create([
            'contact_id' => $data['contact_id'],
            'scope' => $scope,
            'invoice_group' => $data['invoice_group'] ?? null,
            'invoice_name' => $data['invoice_name'] ?? null,
            'invoice_note' => $data['invoice_note'] ?? null,
            'mode' => $data['mode'],
            'product_id' => $product->id,
            'bank_account_id' => $data['bank_account_id'] ?? null,
            'payment_kind' => $data['payment_kind'] ?? null,
            'pos_device_id' => $posDeviceId,
            'pos_settles_at' => $posDeviceId ? now()->addDay()->startOfDay() : null,
            'base_type' => $product->base_type,
            'product_name' => $product->name,
            'values' => $data['values'] ?? [],
            'amount' => $computed['amount'],
            'quantity' => $computed['quantity'],
            'settled_amount' => 0,
            'date' => ! empty($data['date']) ? $data['date'] : now(),
            'status' => $isMarket ? 'paid' : 'draft',
            'paid_at' => $isMarket ? now() : null,
        ]);

        // اگر معامله هیچ اثری روی حساب ندارد (مبلغِ صفر)، چیزی برای پرداخت نیست
        // و مستقیم «پرداخت‌شده» ثبت می‌شود، نه پیش‌نویس.
        if (! $isMarket && abs(AccountService::signedContribution($tx)) < 1e-6) {
            $tx->update(['status' => 'paid', 'paid_at' => now()]);
        }

        self::applyMarketCurrentPayment($tx, $data);

        return $tx->refresh();
    }

    /**
     * ویرایشِ یک ریزمعامله.
     *
     * ردیف قفل می‌شود و وضعیتش *داخلِ* قفل دوباره خوانده می‌شود: اگر بینِ بازکردنِ فرم
     * و ثبتِ ویرایش، کسی همان ریزمعامله را پرداخت کرده باشد، ویرایش نباید بی‌سروصدا
     * روی معامله‌ی پرداخت‌شده بنشیند. با ناهماهنگی، null برمی‌گردد.
     *
     * @return Transaction|null  null یعنی ویرایش مجاز نبود (پرداخت‌شده و کاربر سوپرادمین نیست)
     */
    public static function update(Transaction $transaction, array $data, bool $isSuper): ?Transaction
    {
        return DB::transaction(function () use ($transaction, $data, $isSuper) {
            $locked = Transaction::whereKey($transaction->getKey())->lockForUpdate()->first();
            if (! $locked) {
                return null;
            }
            if ($locked->status === 'paid' && ! $isSuper) {
                return null;
            }

            $mode = $data['mode'] ?? $locked->mode;
            $product = Product::find($data['product_id'] ?? $locked->product_id);
            $values = $data['values'] ?? $locked->values ?? [];
            $computed = self::price($product->base_type, $mode, $values);

            $locked->update([
                'mode' => $mode,
                'product_id' => $product->id,
                'base_type' => $product->base_type,
                'product_name' => $product->name,
                'values' => $values,
                'amount' => $computed['amount'],
                'quantity' => $computed['quantity'],
            ]);

            return $locked;
        });
    }

    /**
     * بازگشت به پیش‌نویس: معامله‌ی پرداخت‌شده به پیش‌نویس برمی‌گردد و سهمِ خودش از
     * تسویه/پرداختنیِ جاری/حساب/گزارش‌ها برگردانده می‌شود — بدونِ حذفِ خودِ معامله.
     *
     * @return bool  false یعنی کسِ دیگری همین الان برش گردانده بود
     */
    public static function toDraft(Transaction $transaction): bool
    {
        $reverted = DB::transaction(function () use ($transaction) {
            // وضعیت باید داخلِ همان تراکنشی خوانده شود که عوضش می‌کنیم، وگرنه دو
            // «بازگشت به پیش‌نویس»ِ هم‌زمان هر دو اثر را برمی‌گردانند.
            $locked = Transaction::whereKey($transaction->getKey())->lockForUpdate()->first();
            if (! $locked || $locked->status !== 'paid') {
                return false;
            }
            SettlementService::reverseTransaction($locked);

            return true;
        });

        if ($reverted) {
            Auditor::record(
                action: 'revert_to_draft',
                entityType: 'Transaction',
                entityId: $transaction->id,
                summary: 'بازگشت به پیش‌نویس: '.$transaction->mode.' '.$transaction->product_name,
                context: [
                    'contact_id' => $transaction->contact_id,
                    'invoice_group' => $transaction->invoice_group,
                    'amount' => $transaction->amount,
                ],
            );
        }

        return $reverted;
    }

    /**
     * قطعی‌کردنِ یک معامله‌ی پیش‌نویسِ بازار (عکسِ toDraft).
     * بازار تسویه‌ی مرحله‌ای ندارد؛ معامله یا پیش‌نویس است یا قطعی.
     *
     * @return bool  false یعنی قبلاً قطعی شده بود
     */
    public static function toPaid(Transaction $transaction): bool
    {
        $changed = DB::transaction(function () use ($transaction) {
            $locked = Transaction::whereKey($transaction->getKey())->lockForUpdate()->first();
            if (! $locked || $locked->status === 'paid') {
                return false;
            }
            $locked->update(['status' => 'paid', 'paid_at' => now()]);

            return true;
        });

        if ($changed) {
            Auditor::record(
                action: 'finalize_market',
                entityType: 'Transaction',
                entityId: $transaction->id,
                summary: 'ثبت نهاییِ معامله‌ی بازار: '.$transaction->mode.' '.$transaction->product_name,
                context: ['contact_id' => $transaction->contact_id, 'quantity' => $transaction->quantity],
            );
        }

        return $changed;
    }

    /**
     * حذف = برگشتِ کاملِ اثرات + انتقال به بایگانی.
     *
     * همه‌ی کار داخلِ یک تراکنش انجام می‌شود تا نیمه‌کاره نماند: یا اثرِ پول برمی‌گردد
     * و ردیف بایگانی می‌شود، یا هیچ‌کدام.
     */
    public static function archive(Transaction $transaction): void
    {
        DB::transaction(function () use ($transaction) {
            // حواله دو طرف دارد؛ حذف از یک طرف، طرفِ دیگر را هم کامل حذف می‌کند
            $legs = $transaction->hawala_group
                ? Transaction::where('hawala_group', $transaction->hawala_group)->lockForUpdate()->get()
                : Transaction::whereKey($transaction->getKey())->lockForUpdate()->get();

            foreach ($legs as $leg) {
                // اگر از راهِ «تسویه» پرداخت شده بود، آن تسویه(ها) برمی‌گردد تا اثرِ
                // صندوق/گزارش‌ها و پرداختنی‌های جاریِ ساخته‌شده هم پاک شود
                SettlementService::unwindFor($leg);
                // برداشتِ درآمدِ سرمایه‌گذاری هم به خودِ سرمایه‌گذاری برمی‌گردد
                InvestmentIncome::restoreWithdrawal($leg);
            }

            foreach ($legs as $leg) {
                $leg->refresh();
                ArchivedTransaction::create([
                    'contact_id' => $leg->contact_id,
                    'scope' => $leg->scope,
                    'mode' => $leg->mode,
                    'product_id' => $leg->product_id,
                    'product_name' => $leg->product_name,
                    'values' => $leg->values,
                    'amount' => $leg->amount,
                    'quantity' => $leg->quantity,
                    'deleted_at' => now(),
                ]);
                $leg->delete();
            }
        });
    }

    /**
     * ثبتِ یک «خطِ ریالیِ حساب» — ردیفی که فقط روی حسابِ مخاطب اثر دارد و به موجودی
     * و صندوق کاری ندارد (product_id ندارد). ماژول‌های دیگر (مثلِ سرمایه‌گذاری) از
     * همین‌جا اثرِ ریالی می‌سازند تا لازم نباشد ساختارِ جدولِ ریزمعاملات را بشناسند.
     *
     * فروش (+) یعنی پول از مخاطب می‌گیریم، خرید (−) یعنی پول به او می‌دهیم.
     * مبلغِ صفر یا منفی نادیده گرفته می‌شود.
     */
    public static function cashLine(
        int $contactId,
        string $mode,
        float $amount,
        string $label,
        string $paymentKind,
        ?int $investmentId = null,
        array $values = [],
    ): ?Transaction {
        if ($amount <= 0) {
            return null;
        }

        return Transaction::create([
            'contact_id' => $contactId,
            'scope' => 'dashboard',
            'mode' => $mode,
            'product_id' => null,
            'base_type' => 'cash',
            'product_name' => $label,
            'payment_kind' => $paymentKind,
            'investment_id' => $investmentId,
            'values' => $values,
            'amount' => $amount,
            'quantity' => 0,
            'settled_amount' => 0,
            'status' => 'draft',
        ]);
    }

    /**
     * ثبتِ یک جابه‌جاییِ پولِ قطعی در حسابِ یک همکار (روشِ «مشتری به همکار»).
     *
     * پول به حسابِ همکار رفته یا از آن آمده، پس همان لحظه قطعی است و در بازار ثبت
     * می‌شود؛ مبلغ در quantity می‌نشیند چون خطِ ریالی است، نه معامله‌ی کالا.
     * کارگاه و آزمایشگاه هر دو از همین‌جا استفاده می‌کنند.
     */
    public static function partnerCashLine(
        int $partnerId,
        string $mode,
        float $amount,
        string $label,
        array $values = [],
    ): ?Transaction {
        if ($amount <= 0) {
            return null;
        }

        return Transaction::create([
            'contact_id' => $partnerId,
            'scope' => 'market',
            'mode' => $mode,
            'product_id' => null,
            'base_type' => 'cash',
            'product_name' => $label,
            'payment_kind' => PaymentMethod::VIA_PARTNER,
            'values' => $values,
            'amount' => 0,
            'quantity' => $amount,
            'settled_amount' => 0,
            'status' => 'paid',
            'paid_at' => now(),
        ]);
    }

    /** پاک‌کردنِ خط‌های حسابِ ساخته‌شده برای یک سرمایه‌گذاری (هنگامِ حذفِ آن). */
    public static function purgeForInvestment(int $investmentId): void
    {
        Transaction::where('investment_id', $investmentId)->delete();
    }

    /**
     * مبلغ و مقدارِ یک قلم.
     * «قیمت نهایی» (تخفیف) اگر وارد شده باشد جایگزینِ مبلغِ محاسبه‌شده می‌شود.
     *
     * @return array{amount: float, quantity: float}
     */
    private static function price(string $baseType, string $mode, array $values): array
    {
        $computed = ProductType::compute($baseType, $mode, $values);

        $final = $values['finalAmount'] ?? null;
        if (is_numeric($final) && (float) $final > 0) {
            $computed['amount'] = (float) $final;
        }

        return $computed;
    }

    /**
     * بازار + «پرداختنی جاری»:
     *   پرداخت → یک بدهیِ جاری به همان مبلغ ساخته می‌شود
     *   دریافت → مبلغِ دریافتی به بدهی‌های جاریِ باز تخصیص داده می‌شود
     */
    private static function applyMarketCurrentPayment(Transaction $tx, array $data): void
    {
        if ($tx->scope !== 'market' || ($data['payment_kind'] ?? null) !== PaymentMethod::CURRENT) {
            return;
        }

        $moved = (float) ($data['settle_amount'] ?? $tx->quantity);

        if ($tx->mode === ProductType::MODE_PAY) {
            SettlementService::currentForTransaction($tx, $data['bank'] ?? [], $moved);
        } elseif ($tx->mode === ProductType::MODE_RECEIVE) {
            SettlementService::allocateToCurrent($data['allocations'] ?? [], $moved, $tx->contact_id);
        }
    }
}
