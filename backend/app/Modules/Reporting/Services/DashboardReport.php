<?php

namespace App\Modules\Reporting\Services;

use App\Modules\Banking\Services\TreasuryService;
use App\Modules\Contacts\Models\Contact;
use App\Modules\Expenses\Models\Expense;
use App\Modules\Identity\Models\User;
use App\Modules\Investing\Models\Investment;
use App\Modules\Investing\Services\InvestmentOpService;
use App\Modules\Investing\Services\InvestmentService;
use App\Modules\Shared\Support\Jalali;
use App\Modules\Shared\Support\ProductType;
use App\Modules\Stock\Models\InventoryDeposit;
use App\Modules\Stock\Services\InventoryService;
use App\Modules\Trading\Models\Transaction;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * گزارشِ داشبورد — فقط خواندنی.
 *
 * ارقامِ پول (صندوق، حساب‌ها، پوز) از خزانه‌ی ماژولِ بانکی می‌آید و موجودیِ کالا از
 * ماژولِ انبار؛ اینجا فقط کنارِ هم چیده و با آمارِ خرید/فروش ترکیب می‌شوند.
 */
class DashboardReport
{
    public static function build(): array
    {
        $monthStart = Jalali::monthStart();

        $trade = self::tradeTotals($monthStart);
        $investments = self::investmentTotals();
        $expenses = (float) Expense::where('created_at', '>=', $monthStart)->sum('amount');
        $deposits = (float) InventoryDeposit::where('created_at', '>=', $monthStart)->sum('quantity');

        return [
            'salesCount' => $trade['salesCount'],
            'salesAmount' => $trade['sales'],
            'buysCount' => $trade['buysCount'],
            'buysAmount' => $trade['buys'],
            'investorCount' => $investments['investorCount'],
            'totalCapital' => $investments['totalCapital'],
            'totalIncome' => $investments['totalIncome'],
            'contactsCount' => Contact::count(),
            'staffCount' => User::count(),
            'paidCount' => Transaction::where('status', 'paid')->count(),
            'draftCount' => Transaction::where('status', 'draft')->count(),
            /*
             | در گزارش‌ها نوعِ جنس خودش موضوع است: «۴۰۰ گرم مستعمل گرفتم» باید
             | در ردیفِ مستعمل دیده شود. جمع‌شدنِ طلاها روی «آبشده» برای حسابِ
             | جنسیِ بازار و موجودیِ کلِ مغازه است، نه برای گزارشِ محصول‌به‌محصول.
             */
            'inventory' => InventoryService::computeByProduct(),
            // موجودیِ یک‌کاسه (همه‌ی طلاها روی آبشده) — برای صفحه‌ی موجودی و بازار
            'inventoryMerged' => InventoryService::compute(),
            'cashProductId' => InventoryService::cashProductId(),
            'depositsThisMonth' => $deposits,
            'expensesThisMonth' => $expenses,
            'profit' => $trade['sales'] - $trade['buys'] - $expenses,
            'monthlySeries' => self::monthlySeries(),
            'accountFlows' => TreasuryService::accountFlows($monthStart),
            'boxes' => TreasuryService::boxes(),
            'posBalances' => TreasuryService::posBalances(),
        ];
    }

    /**
     * جمعِ خرید و فروشِ یک بازه. بدونِ $to یعنی «از $from تا حالا».
     * اثرِ حسابیِ سرمایه‌گذاری و معامله‌ی متناظرش خرید/فروشِ واقعی نیستند و
     * کنار گذاشته می‌شوند.
     *
     * فقط معامله‌ی قطعی شمرده می‌شود: پیش‌نویس هنوز اتفاق نیفتاده، و فاکتوری که
     * به پیش‌نویس برگشته باید اثرش از گزارش هم برود — همان قاعده‌ی موجودی.
     *
     * جمع در خودِ دیتابیس زده می‌شود؛ پیش از این ردیف‌های یک ماه (با ۳۰۰ فیش در
     * روز حدود ۹ هزار ردیف) به‌صورت مدلِ Eloquent به رم می‌آمدند، و نمودارِ شش
     * ماهه این کار را شش بار تکرار می‌کرد.
     *
     * @return array{sales: float, salesCount: int, buys: float, buysCount: int}
     */
    private static function tradeTotals(Carbon $from, ?Carbon $to = null): array
    {
        $query = DB::table('transactions')
            ->where('status', 'paid')
            ->where('created_at', '>=', $from)
            ->where(fn ($q) => $q->whereNull('payment_kind')->orWhereNotIn('payment_kind', [
                InvestmentService::PAYMENT_KIND,
                InvestmentOpService::MIRROR,
            ]));

        if ($to) {
            $query->where('created_at', '<=', $to);
        }

        $row = $query->selectRaw(
            'sum(case when mode = ? then amount else 0 end) as sales,
             sum(case when mode = ? then 1 else 0 end) as sales_count,
             sum(case when mode = ? then amount else 0 end) as buys,
             sum(case when mode = ? then 1 else 0 end) as buys_count',
            [ProductType::MODE_SELL, ProductType::MODE_SELL, ProductType::MODE_BUY, ProductType::MODE_BUY],
        )->first();

        return [
            'sales' => (float) ($row->sales ?? 0),
            'salesCount' => (int) ($row->sales_count ?? 0),
            'buys' => (float) ($row->buys ?? 0),
            'buysCount' => (int) ($row->buys_count ?? 0),
        ];
    }

    /**
     * گزارشِ یک بازه‌ی دلخواه: جمعِ خرید و فروش و هزینه و سود، و برای هر محصول
     * چه‌قدر فروخته و خریده شده (مقدار، مبلغ و تعدادِ معامله).
     *
     * تاریخِ هر معامله همان تاریخی است که کاربر زده (ستونِ date) و اگر خالی
     * بود، لحظه‌ی ثبت؛ وگرنه معامله‌ای که با تاریخِ عقب ثبت شده، در روزِ ثبتش
     * شمرده می‌شد.
     *
     * معاملاتِ متناظرِ سرمایه‌گذاری و اثرِ ریالی‌اش خرید و فروشِ واقعیِ مغازه
     * نیستند و کنار می‌روند (قبلاً در تعدادِ فروش‌ها شمرده می‌شدند).
     *
     * پیش‌نویس‌ها — چه هنوز پرداخت‌نشده، چه فاکتوری که به پیش‌نویس برگشته —
     * شمرده نمی‌شوند.
     *
     * @return array<string, mixed>
     */
    public static function range(Carbon $from, Carbon $to): array
    {
        $base = fn () => DB::table('transactions')
            ->where('status', 'paid')
            ->whereRaw('coalesce(`date`, `created_at`) >= ? and coalesce(`date`, `created_at`) <= ?', [$from, $to])
            ->whereIn('mode', [ProductType::MODE_SELL, ProductType::MODE_BUY])
            ->where(fn ($q) => $q->whereNull('payment_kind')->orWhereNotIn('payment_kind', [
                InvestmentService::PAYMENT_KIND,
                InvestmentOpService::MIRROR,
            ]));

        $sums = 'sum(case when mode = ? then amount else 0 end) as sold_amount,
                 sum(case when mode = ? then 1 else 0 end) as sold_count,
                 sum(case when mode = ? then amount else 0 end) as bought_amount,
                 sum(case when mode = ? then 1 else 0 end) as bought_count';
        $bind = [ProductType::MODE_SELL, ProductType::MODE_SELL, ProductType::MODE_BUY, ProductType::MODE_BUY];

        $t = $base()->selectRaw($sums, $bind)->first();

        $products = $base()
            ->whereNotNull('product_id')
            ->selectRaw(
                'product_id,
                 sum(case when mode = ? then quantity else 0 end) as sold_qty,
                 sum(case when mode = ? then quantity else 0 end) as bought_qty, '.$sums,
                [ProductType::MODE_SELL, ProductType::MODE_BUY, ...$bind],
            )
            ->groupBy('product_id')
            ->get()
            // هر محصول ردیفِ خودش را دارد. یکی‌کردنِ طلاها فقط در دفترِ «دریافت و
            // پرداختِ بازار» معنا دارد (آنجا مهم این است که سرجمع چقدر طلا داریم)،
            // ولی در گزارش باید معلوم باشد چه مقدار «نو» خریده‌ایم و چه مقدار «آبشده».
            ->reduce(function (array $rows, $r) {
                $id = (string) $r->product_id;
                // کلیدها camelCase‌اند: کلاینت فقط کلیدهای سطحِ اول را تبدیل می‌کند
                $row = $rows[$id] ?? [
                    'productId' => $id,
                    'soldQty' => 0.0, 'soldAmount' => 0.0, 'soldCount' => 0,
                    'boughtQty' => 0.0, 'boughtAmount' => 0.0, 'boughtCount' => 0,
                ];
                $row['soldQty'] += (float) $r->sold_qty;
                $row['soldAmount'] += (float) $r->sold_amount;
                $row['soldCount'] += (int) $r->sold_count;
                $row['boughtQty'] += (float) $r->bought_qty;
                $row['boughtAmount'] += (float) $r->bought_amount;
                $row['boughtCount'] += (int) $r->bought_count;
                $rows[$id] = $row;

                return $rows;
            }, []);
        $products = array_values($products);

        $sales = (float) ($t->sold_amount ?? 0);
        $buys = (float) ($t->bought_amount ?? 0);
        $expenses = (float) Expense::whereBetween('created_at', [$from, $to])->sum('amount');

        return [
            'from' => $from->toISOString(),
            'to' => $to->toISOString(),
            'salesAmount' => $sales,
            'salesCount' => (int) ($t->sold_count ?? 0),
            'buysAmount' => $buys,
            'buysCount' => (int) ($t->bought_count ?? 0),
            'expenses' => $expenses,
            'profit' => $sales - $buys - $expenses,
            'products' => $products,
        ];
    }

    /** @return array{totalCapital: float, totalIncome: float, investorCount: int} */
    private static function investmentTotals(): array
    {
        $active = Investment::where('status', 'active')->where('is_legacy', false)->get();

        return [
            'totalCapital' => (float) $active->sum(fn ($i) => (float) $i->amount),
            // درآمدِ منفی (برداشتِ بیش از سود) در جمع می‌آید؛ تعدیلِ روزهای
            // میانِ ماه اصلاً در income نیست و سرِ ماه با سودش جمع می‌شود.
            'totalIncome' => (float) $active->sum(fn ($i) => (float) $i->income),
            'investorCount' => $active->pluck('contact_id')->unique()->count(),
        ];
    }

    /** خرید/فروش/سودِ شش ماهِ گذشته، برای نمودارِ داشبورد. */
    private static function monthlySeries(): array
    {
        $buckets = [];
        $base = Carbon::now();

        for ($i = 5; $i >= 0; $i--) {
            $start = $base->copy()->startOfMonth()->subMonths($i);
            $end = $start->copy()->addMonth();

            $trade = self::tradeTotals($start, $end);
            $expenses = (float) Expense::whereBetween('created_at', [$start, $end])->sum('amount');

            $buckets[] = [
                'month' => Jalali::monthName($start),
                'فروش' => $trade['sales'],
                'خرید' => $trade['buys'],
                'سود' => $trade['sales'] - $trade['buys'] - $expenses,
            ];
        }

        return $buckets;
    }
}
