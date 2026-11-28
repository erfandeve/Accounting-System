<?php

namespace App\Modules\Reporting\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Banking\Services\AccountMovements;
use App\Modules\Reporting\Services\DashboardReport;
use App\Modules\Shared\Support\Jalali;
use App\Modules\Shared\Support\PaymentMethod;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** گزارشِ داشبورد — همه‌ی محاسبه در DashboardReport است. */
class ReportController extends Controller
{
    public function index()
    {
        return response()->json(DashboardReport::build());
    }

    /**
     * گزارشِ یک بازه. بدونِ تاریخ یعنی از اولِ همین ماهِ شمسی تا حالا.
     * «تا» تا آخرِ همان روز حساب می‌شود تا معاملاتِ امروز جا نمانند.
     */
    public function range(Request $r)
    {
        $data = $r->validate([
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
        ]);

        // تاریخ‌چینِ فرانت ISO با منطقه‌ی UTC می‌فرستد؛ اولِ روز باید اولِ روزِ
        // مغازه باشد، نه اولِ روزِ UTC (سه ساعت و نیم فرق).
        $tz = config('app.timezone');
        $day = fn (string $v) => Carbon::parse($v)->setTimezone($tz);
        $from = ! empty($data['from']) ? $day($data['from'])->startOfDay() : Jalali::monthStart();
        $to = ! empty($data['to']) ? $day($data['to'])->endOfDay() : Carbon::now()->endOfDay();

        return response()->json(DashboardReport::range($from, $to));
    }

    /**
     * ریزِ یک روشِ پرداخت: با «کش» (یا پوز، حساب‌به‌حساب…) چه چیزهایی جابه‌جا
     * شده‌اند — از تسویه و معامله گرفته تا کارگاه و آزمایشگاه.
     */
    public function byMethod(Request $r)
    {
        $data = $r->validate([
            'method' => ['required', 'string', Rule::in(array_unique(array_merge(
                PaymentMethod::INCOMING_METHODS,
                PaymentMethod::PARTY_METHODS,
            )))],
        ]);

        return response()->json(AccountMovements::forMethod($data['method']));
    }
}
