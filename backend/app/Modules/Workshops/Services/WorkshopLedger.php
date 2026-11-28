<?php

namespace App\Modules\Workshops\Services;

use App\Modules\Shared\Support\BoxTotals;
use App\Modules\Shared\Support\PaymentMethod;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * آنچه کارگاه‌ها روی صندوق و حساب‌های ما می‌گذارند یا برمی‌دارند.
 * جمع‌ها در دیتابیس انجام می‌شوند تا با رشدِ کارها حافظه بالا نرود.
 */
class WorkshopLedger
{
    /**
     * بیعانه و مبلغِ نهاییِ دریافتی از مشتری (ورودی) و پرداختی به کارگاه (خروجی)،
     * به‌علاوه‌ی پرداختِ بدهیِ کارگاه‌ها.
     */
    public static function boxTotals(): BoxTotals
    {
        $totals = new BoxTotals;

        // بیعانه و مبلغِ نهایی — فقط روش‌هایی که پول‌شان واقعاً به ما می‌رسد
        foreach (['deposit' => 'deposit_method', 'final_amount' => 'final_method'] as $amount => $method) {
            $prefix = $amount === 'deposit' ? 'deposit' : 'final';
            $account = $prefix.'_account_id';
            $settles = $prefix.'_pos_settles_at';
            $rows = DB::table('workshops')
                ->selectRaw("$account as box, sum($amount) as total")
                ->where($amount, '>', 0)
                ->where(fn ($q) => $q->whereNull($method)->orWhereNotIn($method, PaymentMethod::NOT_IN_OUR_BOX))
                // پولِ پوز تا نیمه‌شبِ همان روز هنوز پیشِ کارت‌خوان است
                ->where(fn ($q) => $q->whereNull($settles)->orWhere($settles, '<=', now()))
                ->groupBy($account)
                ->get();
            $totals->merge(BoxTotals::from($rows->map(fn ($r) => [$r->box, $r->total])));
        }

        // پرداختیِ خودِ ما به کارگاه، ثبت‌شده روی همان کار
        $paid = DB::table('workshops')
            ->selectRaw('paid_account_id as box, -sum(paid_amount) as total')
            ->where('paid_amount', '>', 0)
            ->groupBy('paid_account_id')
            ->get();
        $totals->merge(BoxTotals::from($paid->map(fn ($r) => [$r->box, $r->total])));

        return $totals->merge(self::debtPayments('workshop_payments'));
    }

    /**
     * پرداختِ بدهی به یک همکار (کارگاه یا آزمایشگاه) از دیدِ صندوق.
     * «پرداختنی جاری» هنوز پولی نداده و «مشتری به همکار» به حسابِ همکار رفته،
     * پس هیچ‌کدام روی صندوقِ ما نمی‌نشینند. آزمایشگاه هم از همین استفاده می‌کند.
     */
    public static function debtPayments(string $table): BoxTotals
    {
        $rows = DB::table($table)
            ->selectRaw('bank_account_id as box, -sum(amount) as total')
            ->where('amount', '>', 0)
            ->where(fn ($q) => $q->whereNull('method')->orWhereNotIn('method', PaymentMethod::NOT_IN_OUR_BOX))
            ->groupBy('bank_account_id')
            ->get();

        return BoxTotals::from($rows->map(fn ($r) => [$r->box, $r->total]));
    }

    /**
     * سهمِ هر دستگاهِ پوز از بیعانه‌ها و تسویه‌های کارگاه.
     *
     * موجودیِ دستگاه از همان لحظه‌ی کشیدنِ کارت بالا می‌رود (برخلافِ صندوق که تا
     * نیمه‌شب صبر می‌کند)، پس اینجا شرطِ زمانی ندارد.
     *
     * @return BoxTotals نگاشتِ شناسه‌ی دستگاه → مبلغ
     */
    public static function posTotals(): BoxTotals
    {
        $totals = new BoxTotals;

        foreach (['deposit' => 'deposit_pos_device_id', 'final_amount' => 'final_pos_device_id'] as $amount => $device) {
            $rows = DB::table('workshops')
                ->selectRaw("$device as box, sum($amount) as total")
                ->where($amount, '>', 0)
                ->whereNotNull($device)
                ->groupBy($device)
                ->get();
            $totals->merge(BoxTotals::from($rows->map(fn ($r) => [$r->box, $r->total])));
        }

        return $totals;
    }

    /**
     * گردشِ ورودیِ حساب‌های بانکی از بیعانه و مبلغِ نهایی، از یک تاریخ به بعد.
     *
     * @return array<int, array{account: int, in: float}>
     */
    public static function inflowsSince(Carbon $since): array
    {
        $rows = DB::table('workshops')
            ->selectRaw('deposit_account_id, final_account_id, sum(deposit) as deposits, sum(final_amount) as finals')
            ->where('created_at', '>=', $since)
            ->groupBy('deposit_account_id', 'final_account_id')
            ->get();

        $flows = [];
        foreach ($rows as $r) {
            if ($r->deposit_account_id) {
                $flows[] = ['account' => (int) $r->deposit_account_id, 'in' => (float) $r->deposits];
            }
            if ($r->final_account_id) {
                $flows[] = ['account' => (int) $r->final_account_id, 'in' => (float) $r->finals];
            }
        }

        return $flows;
    }
}
