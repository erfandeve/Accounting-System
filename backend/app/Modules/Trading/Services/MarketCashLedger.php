<?php

namespace App\Modules\Trading\Services;

use App\Modules\Catalog\Models\Product;
use App\Modules\Shared\Support\BoxTotals;
use App\Modules\Shared\Support\PaymentMethod;
use App\Modules\Shared\Support\ProductType;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * اثرِ ریزمعاملات روی صندوق و حساب‌های بانکی.
 *
 * همه‌ی جمع‌ها در خودِ دیتابیس انجام می‌شوند؛ هر کوئری یک ردیف به‌ازای هر صندوق
 * برمی‌گرداند، نه یک ردیف به‌ازای هر معامله.
 */
class MarketCashLedger
{
    /**
     * معاملاتِ ریالیِ قطعیِ بازار (محصولِ نقدی، دریافت/پرداخت).
     * «پرداختنی جاری» هنوز پولی جابه‌جا نکرده، پس روی صندوق نمی‌نشیند.
     */
    public static function boxTotals(): BoxTotals
    {
        $cashProductIds = Product::where('category', 'cash')->pluck('id')->all();
        if (! $cashProductIds) {
            return new BoxTotals;
        }

        $rows = DB::table('transactions')
            ->selectRaw(
                'case when payment_kind = ? then ? else bank_account_id end as box,
                 sum(case when mode = ? then quantity else -quantity end) as total',
                [PaymentMethod::CASH, BoxTotals::CASH, ProductType::MODE_RECEIVE],
            )
            ->where('scope', 'market')
            ->where('status', 'paid')
            ->whereIn('product_id', $cashProductIds)
            ->where(fn ($q) => $q->whereNull('payment_kind')->orWhere('payment_kind', '!=', PaymentMethod::CURRENT))
            // روشِ «کش» به صندوق می‌رود؛ بقیه فقط اگر حسابِ بانکی داشته باشند
            ->where(fn ($q) => $q->where('payment_kind', PaymentMethod::CASH)->orWhereNotNull('bank_account_id'))
            ->groupBy('box')
            ->get();

        return BoxTotals::from($rows->map(fn ($r) => [$r->box, $r->total]));
    }

    /**
     * گردشِ حساب‌های بانکی از یک تاریخ به بعد.
     * فروش/دریافت ورودی است و خرید/پرداخت خروجی.
     *
     * @return array<int, array{account: int, in: float, out: float}>
     */
    public static function accountFlowsSince(Carbon $since): array
    {
        $rows = DB::table('transactions')
            ->selectRaw(
                'bank_account_id,
                 sum(case when mode in (?, ?) then amount else 0 end) as inflow,
                 sum(case when mode in (?, ?) then 0 else amount end) as outflow',
                [ProductType::MODE_SELL, ProductType::MODE_RECEIVE, ProductType::MODE_SELL, ProductType::MODE_RECEIVE],
            )
            ->whereNotNull('bank_account_id')
            ->where('created_at', '>=', $since)
            ->groupBy('bank_account_id')
            ->get();

        return $rows->map(fn ($r) => [
            'account' => (int) $r->bank_account_id,
            'in' => (float) $r->inflow,
            'out' => (float) $r->outflow,
        ])->all();
    }
}
