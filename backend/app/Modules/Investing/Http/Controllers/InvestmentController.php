<?php

namespace App\Modules\Investing\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Investing\Http\Requests\AddAmountRequest;
use App\Modules\Investing\Http\Requests\ConvertInvestmentRequest;
use App\Modules\Investing\Http\Requests\SetIncomeRequest;
use App\Modules\Investing\Http\Requests\StoreInvestmentRequest;
use App\Modules\Investing\Http\Requests\UpdateInvestmentRequest;
use App\Modules\Investing\Http\Requests\WithdrawInvestmentRequest;
use App\Modules\Investing\Models\Investment;
use App\Modules\Investing\Models\InvestmentOp;
use App\Modules\Investing\Services\InvestmentService;
use Illuminate\Http\Request;

/** لایه‌ی HTTPِ سرمایه‌گذاری — قواعد در InvestmentService است. */
class InvestmentController extends Controller
{
    public function index(Request $r)
    {
        // انباشتِ سود دیگر اینجا انجام نمی‌شود: نوشتن روی مسیرِ خواندن، با ۱۵
        // کاربر یعنی نوشتن و قفلِ مداوم روی همه‌ی سرمایه‌گذاری‌های فعال. حالا
        // کامندِ investments:accrue هر پنج دقیقه با زمان‌بند اجرا می‌شود.
        $q = Investment::query();

        if (! $r->boolean('all')) {
            if ($r->boolean('legacy')) {
                $q->where('is_legacy', true);
            } else {
                $q->where('is_legacy', false)->where('status', 'active');
            }
        }
        if ($r->filled('contact_id')) {
            $q->where('contact_id', $r->query('contact_id'));
        }

        $rows = $q->orderByDesc('id')->get();

        // آیا این سرمایه پشتوانه‌ی فاکتور دارد؟ سرمایه‌ای که هیچ عملیاتی به آن
        // اشاره نکند «جامانده» است (مثلاً از یک ثبتِ نیمه‌کاره) و با حذفِ فاکتور
        // هم نمی‌رود؛ پنل برای همین‌ها دکمه‌ی حذف نشان می‌دهد.
        // جست‌وجوی کلیددار، نه in_array روی آرایه‌ی چندهزارتایی برای هر ردیف
        $linked = array_flip(self::linkedInvestmentIds($rows->pluck('contact_id')->unique()->all()));
        $rows->each(fn (Investment $i) => $i->setAttribute('linked', isset($linked[(int) $i->id])));

        return $rows;
    }

    /**
     * شناسه‌ی سرمایه‌هایی که یک عملیاتِ مادی‌شده به آن‌ها وصل است.
     *
     * @param  array<int, int|string>  $contactIds
     * @return array<int, int>
     */
    private static function linkedInvestmentIds(array $contactIds): array
    {
        if (! $contactIds) {
            return [];
        }
        $ids = [];
        // فقط سه ستونِ لازم — کلِ ردیف (با paramsِ هر عملیات) چند صد کیلوبایت
        // بی‌مصرف به رم می‌آورد
        $ops = InvestmentOp::whereIn('contact_id', $contactIds)
            ->select(['id', 'investment_id', 'reversal'])
            ->get();
        foreach ($ops as $op) {
            $rev = (array) $op->reversal;
            foreach (['created_investment_id', 'target_investment_id'] as $key) {
                if (! empty($rev[$key])) {
                    $ids[] = (int) $rev[$key];
                }
            }
            if ($op->investment_id) {
                $ids[] = (int) $op->investment_id;
            }
        }

        return array_values(array_unique($ids));
    }

    public function store(StoreInvestmentRequest $r)
    {
        $result = InvestmentService::create($r->validated());

        return is_string($result)
            ? response()->json(['message' => $result], 422)
            : response()->json($result, 201);
    }

    public function addAmount(AddAmountRequest $r, Investment $investment)
    {
        return InvestmentService::addAmount($investment, $r->validated());
    }

    public function convert(ConvertInvestmentRequest $r, Investment $investment)
    {
        return InvestmentService::convert($investment, $r->validated());
    }

    public function withdraw(WithdrawInvestmentRequest $r, Investment $investment)
    {
        return InvestmentService::withdraw($investment, $r->validated(), $r->user()?->name);
    }

    public function setIncome(SetIncomeRequest $r, Investment $investment)
    {
        return InvestmentService::setIncome($investment, $r->validated(), $r->user()?->name);
    }

    public function update(UpdateInvestmentRequest $r, Investment $investment)
    {
        return InvestmentService::update($investment, $r->validated());
    }

    public function destroy(Investment $investment)
    {
        InvestmentService::destroy($investment);

        return response()->noContent();
    }

    /** سرمایه‌گذارها: تجمیع بر اساسِ مخاطب (فقط فعال و غیرقدیمی). */
    public function investors()
    {
        return response()->json(InvestmentService::investors());
    }
}
