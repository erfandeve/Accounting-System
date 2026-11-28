<?php

namespace App\Modules\Trading\Services;

use App\Modules\Auditing\Support\Auditor;
use App\Modules\Investing\Services\InvestmentOpService;
use App\Modules\Shared\Support\ProductType;
use App\Modules\Trading\Models\Transaction;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * عملیاتِ سطحِ «فاکتور» — جایی که چند ریزمعامله با هم یک واحدِ معنایی می‌سازند:
 * بستنِ اقلامی که اثرِ ریالی ندارند، و نشاندنِ قیمتِ نهایی روی کلِ فاکتور.
 */
class InvoiceService
{
    /**
     * پایانِ ثبتِ یک فاکتور: اقلامی که *خودشان* اثرِ ریالی ندارند (مثلِ تبدیل یا
     * کالا به کالا) مستقیم «پرداخت‌شده» می‌شوند، چون چیزی برای پرداخت ندارند.
     *
     * خواندن و بستنِ اقلام باید اتمیک باشد؛ وگرنه دو «پرداختِ فاکتور»ِ هم‌زمان
     * هر دو همان اقلام را باز می‌بینند و دوبار می‌بندند.
     *
     * @param  array<int, int>  $transactionIds  برای ثبت‌های تکیِ بدونِ فاکتور
     * @return array{settled: bool, count: int, remaining: float}
     */
    public static function settleZeroItems(int $contactId, ?string $invoiceGroup, array $transactionIds = []): array
    {
        return DB::transaction(function () use ($contactId, $invoiceGroup, $transactionIds) {
            $rows = $invoiceGroup
                ? self::lockInvoiceDrafts($contactId, $invoiceGroup)
                : Transaction::whereIn('id', $transactionIds)
                    ->where('status', 'draft')->lockForUpdate()->get();

            $result = self::closeZeroRows($rows);

            // اگر از فاکتور چیزی برای پرداخت نمانده، عملیات‌هایی که اصلاً
            // ریزمعامله‌ی حساب ندارند (سرمایه‌ی پیشین) هم همین‌جا قطعی می‌شوند؛
            // وگرنه فاکتوری که به پیش‌نویس برگشته و فقط سرمایه‌ی پیشین دارد، با
            // «پرداخت فاکتور» هیچ‌وقت دوباره ثبت نمی‌شد. اگر پولی مانده باشد،
            // همراهِ پرداختِ خودِ فاکتور قطعی می‌شوند (settleInvoice).
            if ($invoiceGroup && abs($result['remaining']) < 1) {
                InvestmentOpService::materializeUnpayableInGroup($invoiceGroup);
            }

            return $result;
        });
    }

    /**
     * برداشتنِ «قیمت نهایی» از یک فاکتور — خطِ تخفیفش پاک می‌شود و جمعِ فاکتور
     * دوباره همان جمعِ اقلامش می‌شود.
     *
     * لازم است چون بعد از ویرایش یا حذفِ یک قلم، قیمتِ نهاییِ قبلی دیگر معنا
     * ندارد: اگر بماند، جمعِ تازه‌ی اقلام را بی‌صدا به همان عددِ قدیمی برمی‌گرداند.
     */
    public static function clearFinalPrice(string $invoiceGroup): void
    {
        Transaction::where('invoice_group', $invoiceGroup)
            ->where('payment_kind', 'تخفیف')
            ->where('status', 'draft')
            ->delete();
    }

    /**
     * قیمتِ نهایی (تخفیف): مبلغِ نهایی وارد می‌شود و یک ریزمعامله‌ی «تخفیف» ساخته
     * می‌شود تا ماندهٔ حساب دقیقاً برابرِ همان مبلغ شود. این ریزمعامله product_id
     * ندارد، پس فقط روی حساب اثر دارد و به موجودی/صندوق دست نمی‌زند.
     *
     * @param  string|null  $invoiceGroup  اگر بیاید، قیمتِ نهایی فقط برای همین فاکتور است
     * @return array{ok: bool, delta: float, total: float, target: float}
     */
    public static function setFinalPrice(int $contactId, string $scope, float $finalAmount, ?string $invoiceGroup = null): array
    {
        return DB::transaction(function () use ($contactId, $scope, $finalAmount, $invoiceGroup) {
            [$total, $target, $name] = $invoiceGroup
                ? self::invoiceTarget($invoiceGroup, $finalAmount)
                : [AccountService::balance($contactId, $scope), $finalAmount, null];

            $delta = $target - $total;   // چه‌قدر باید حساب تغییر کند
            if (abs($delta) < 1e-6) {
                return ['ok' => true, 'delta' => 0.0, 'total' => $total, 'target' => $target];
            }

            // cash RECEIVE = +quantity ، cash PAY = −quantity  →  با علامتِ delta تنظیم می‌شود
            Transaction::create([
                'contact_id' => $contactId,
                'scope' => $scope,
                'invoice_group' => $invoiceGroup,
                'invoice_name' => $name,
                'mode' => $delta > 0 ? ProductType::MODE_RECEIVE : ProductType::MODE_PAY,
                'product_id' => null,
                'base_type' => 'cash',
                'product_name' => 'تخفیف / قیمت نهایی فاکتور',
                'payment_kind' => 'تخفیف',
                'values' => ['finalAmount' => $target, 'before' => $total],
                'amount' => 0,
                'quantity' => abs($delta),
                'settled_amount' => 0,
                'status' => 'draft',
            ]);

            Auditor::record(
                action: 'invoice_final_price',
                entityType: 'Contact',
                entityId: $contactId,
                summary: 'قیمت نهایی فاکتور: '.number_format($target).' ریال (پیش از آن '.number_format($total).')',
                before: ['total' => $total],
                after: ['final' => $target, 'delta' => $delta],
                context: ['contact_id' => $contactId, 'invoice_group' => $invoiceGroup],
            );

            return ['ok' => true, 'delta' => $delta, 'total' => $total, 'target' => $target];
        });
    }

    /**
     * پیش‌نویس‌های یک فاکتور، قفل‌شده — خودِ اقلام به‌علاوه‌ی اثرِ ریالیِ
     * سرمایه‌گذاری‌های همان فاکتور (که invoice_group روی خودشان ندارند).
     *
     * @return Collection<int, Transaction>
     */
    private static function lockInvoiceDrafts(int $contactId, string $invoiceGroup): Collection
    {
        $rows = Transaction::where('contact_id', $contactId)
            ->where('invoice_group', $invoiceGroup)
            ->where('status', 'draft')
            ->lockForUpdate()
            ->get();

        $opRows = Transaction::whereIn('id', InvestmentOpService::accountTxIdsForInvoice($invoiceGroup))
            ->where('status', 'draft')
            ->lockForUpdate()
            ->get();

        return $rows->concat($opRows);
    }

    /**
     * بستنِ اقلامِ بی‌اثر + گزارشِ آنچه هنوز پول می‌خواهد.
     *
     * اقلامِ دیگرِ همان فاکتور دست‌نخورده می‌مانند تا واقعاً پرداخت شوند — وگرنه یک
     * قلمِ صفر باعث می‌شد کلِ فاکتور پرداخت‌شده حساب شود. عددِ remaining را فرانت
     * می‌خواند تا تصمیم بگیرد پنجره‌ی «نوع پرداخت» را باز کند یا نه.
     *
     * @param  Collection<int, Transaction>  $rows
     * @return array{settled: bool, count: int, remaining: float}
     */
    private static function closeZeroRows(Collection $rows): array
    {
        if ($rows->isEmpty()) {
            return ['settled' => false, 'count' => 0, 'remaining' => 0.0];
        }

        // اگر جمعِ کلِ اقلام صفر باشد، مشتری چیزی بدهکار نیست و همه با هم بسته
        // می‌شوند — مثلِ خرید و فروشِ هم‌مبلغ در یک فاکتور. (فرقش با حالتِ بعدی
        // این است که آنجا هر قلم جدا سنجیده می‌شود و یک قلمِ صفر نباید کلِ
        // فاکتورِ پولدار را پرداخت‌شده کند.)
        $net = (float) $rows->sum(fn (Transaction $t) => AccountService::outstanding($t));
        $zero = abs($net) < 1
            ? $rows
            : $rows->filter(fn (Transaction $t) => abs(AccountService::outstanding($t)) < 1);

        $remaining = (float) $rows->reject(fn (Transaction $t) => $zero->contains('id', $t->id))
            ->sum(fn (Transaction $t) => AccountService::outstanding($t));

        if ($zero->isEmpty()) {
            return ['settled' => false, 'count' => 0, 'remaining' => $remaining];
        }

        foreach ($zero as $t) {
            $t->update([
                'settled_amount' => AccountService::signedContribution($t),
                'status' => 'paid',
                'paid_at' => now(),
            ]);
            InvestmentOpService::syncForTransaction($t->fresh());
        }

        return ['settled' => true, 'count' => $zero->count(), 'remaining' => $remaining];
    }

    /**
     * جمعِ فعلیِ فاکتور و مبلغِ هدف. کاربر عددِ مطلق را وارد می‌کند؛ علامت از جمعِ
     * خودِ فاکتور گرفته می‌شود تا یک فاکتورِ بدهکار با قیمتِ نهایی بستانکار نشود.
     *
     * @return array{0: float, 1: float, 2: string|null}
     */
    private static function invoiceTarget(string $invoiceGroup, float $finalAmount): array
    {
        // خطِ تخفیفِ قبلیِ همین فاکتور پاک می‌شود تا ثبتِ دوباره روی هم انباشته نشود
        Transaction::where('invoice_group', $invoiceGroup)
            ->where('payment_kind', 'تخفیف')
            ->delete();

        $lines = Transaction::where('invoice_group', $invoiceGroup)
            ->orWhereIn('id', InvestmentOpService::accountTxIdsForInvoice($invoiceGroup))
            ->get();

        $total = (float) $lines->sum(fn (Transaction $t) => AccountService::signedContribution($t));
        $sign = $total < 0 ? -1 : 1;

        return [$total, $sign * abs($finalAmount), $lines->first(fn (Transaction $t) => ! empty($t->invoice_name))?->invoice_name];
    }
}
