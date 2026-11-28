<?php

namespace App\Modules\Investing\Services;

use App\Modules\Investing\Models\Investment;
use App\Modules\Investing\Models\InvestmentLog;
use App\Modules\Investing\Support\IncomeRound;
use App\Modules\Shared\Support\Jalali;
use App\Modules\Shared\Support\ProductType;
use App\Modules\Trading\Models\Transaction;
use Carbon\Carbon;

/**
 * انباشت روزانه‌ی سود سرمایه‌گذاری (بخش ۹).
 *   سود ماهانه = مقدار × درصد ماهانه ؛ انباشت روزانه = سود ماهانه ÷ روزهای آن ماه.
 *   زیر ۱۲ ماه سودی تعلق نمی‌گیرد. توسط کران‌جاب ساعتی صدا زده می‌شود.
 */
class InvestmentIncome
{
    /**
     * سرمایه‌گذاری سلف سود درصدی نمی‌گیرد (قیمت نهایی از پیش مشخص است).
     * سرمایه‌گذاری عادی تا ۱۲ ماه سود می‌گیرد.
     */
    // حالتِ تست: اگر بزرگ‌تر از صفر باشد، به‌جای انباشتِ ماهانه هر چند دقیقه یک
    // «سود ماهانه‌ی کامل» اضافه می‌شود تا سریع دیده شود سود می‌دهد یا نه.
    // از config خوانده می‌شود نه env، چون روی سرور config کش می‌شود.
    public static function testMinutes(): int
    {
        return (int) config('goldshop.investing.accrual_test_minutes', 0);
    }

    public static function earnsInterest(Investment $inv): bool
    {
        if ($inv->is_forward) {
            return false;
        }
        // سرمایه‌گذاریِ معمولی مدت‌دار نیست: تا وقتی فعال و ثبت است سود می‌گیرد.
        return true;
    }

    /**
     * درصدِ سودِ خودکار — وقتی کاربر درصد را خالی گذاشته، از روی نوعِ سرمایه و
     * مدتی که از شروعش گذشته حساب می‌شود:
     *
     *   ریالی:  زیر ۱۵ روز ۰٪ | تا ۳ ماه ۲٫۵٪ | بیشتر از ۳ ماه ۳٫۵٪
     *   کالایی: تا ۶ ماه ۰٪   | بیشتر از ۶ ماه ۱٪
     *
     * برای سرمایه‌ی پیشین هم همین است: تاریخِ شروع مبناست، نه تاریخِ ثبت. چون
     * درصد با گذشتِ زمان بالا می‌رود، برای هر ماهِ انباشت جداگانه حساب می‌شود.
     */
    public static function autoRate(?string $baseType, Carbon $start, Carbon $at): float
    {
        if ($at->lt($start)) {
            return 0.0;
        }

        if (ProductType::isCash($baseType)) {
            if ($start->diffInDays($at) < 15) {
                return 0.0;
            }

            return $at->lte(Jalali::addMonths($start, 3)) ? 2.5 : 3.5;
        }

        return $at->lte(Jalali::addMonths($start, 6)) ? 0.0 : 1.0;
    }

    /** درصدِ سودِ این سرمایه در یک لحظه‌ی مشخص (خودکار یا همان درصدِ واردشده) */
    public static function rateAt(Investment $inv, ?Carbon $at = null): float
    {
        if (! self::earnsInterest($inv)) {
            return 0.0;
        }
        if (! $inv->auto_rate) {
            return (float) $inv->monthly_rate;
        }

        return self::autoRate($inv->base_type, Carbon::parse($inv->start_date), $at ?? Carbon::now());
    }

    /**
     * اثرِ یک تغییرِ سرمایه روی درآمد، وقتی تغییر تاریخِ خودش را دارد.
     *
     * سود روی «سرمایه‌ای که واقعاً در آن ماه پیشِ ما بوده» حساب می‌شود، نه روی
     * مقدارِ امروز. اگر ۶۰ میلیون در ۱۸ فروردین گذاشته شود و ۲۴ فروردین نصفش
     * برداشته شود، شش روزِ اول مالِ ۶۰ میلیون است و باقیِ ماه مالِ ۳۰ میلیون.
     * برای سرمایه‌ی پیشین این خیلی بیشتر به چشم می‌آید: سرمایه‌ای که چهار ماه
     * پیش شروع شده و دو ماه پیش نصفش برداشته شده، درآمدِ چهار ماهِ کامل ندارد.
     *
     * accrue فقط مقدارِ فعلی را می‌شناسد، پس همین‌جا — لحظه‌ی خودِ تغییر — تفاوت
     * حساب می‌شود:
     *   ماهی که سودش قبلاً حساب شده  → سهمِ بعد از تاریخِ تغییر جا مانده، اضافه می‌شود
     *   ماهی که هنوز حساب نشده      → با مقدارِ تازه حساب خواهد شد، پس سهمِ پیش از
     *                                 تاریخِ تغییر همین حالا کنار گذاشته می‌شود
     * جمعِ این دو یعنی هر ماه دقیقاً به اندازه‌ی میانگینِ سرمایه‌ی همان ماه سود بگیرد.
     *
     * @param  float  $delta  تغییرِ سرمایه (برداشت منفی است)
     * @param  Carbon|null  $at  تاریخی که تغییر واقعاً رخ داده؛ خالی یعنی همین حالا
     */
    public static function incomeForChange(Investment $inv, float $delta, ?Carbon $at, ?Carbon $now = null): float
    {
        $parts = self::incomeForChangeParts($inv, $delta, $at, $now);

        return $parts['earned'] + $parts['pending'];
    }

    /**
     * همان اثر، ولی تفکیک‌شده به «کسب‌شده» و «معلق».
     *
     *   earned  → ماه‌هایی که سودشان قبلاً بسته شده. این سودِ واقعی است و همین
     *             حالا روی درآمد می‌نشیند.
     *   pending → ماهی که هنوز بسته نشده. سودش سرِ ماه روی کلِ مقدارِ تازه
     *             حساب می‌شود، پس سهمِ روزهایی که این پول نبوده باید از آن کم
     *             شود. ولی این «کم‌شدن» سودِ امروز نیست و نباید حالا روی درآمد
     *             بنشیند — وگرنه درآمدِ منفیِ بی‌معنی دیده می‌شود. کنار گذاشته
     *             می‌شود (pending_adjust) و سرِ همان ماه با سودش جمع می‌شود.
     *
     * نتیجه‌ی سرِ ماه دقیقاً همان سودِ روزشمر است: ۸٬۸۵۰٬۰۰۰٬۰۰۰ برای هشت روزِ
     * اول و ۸٬۹۵۰٬۰۰۰٬۰۰۰ برای باقیِ ماه.
     *
     * @return array{earned: float, pending: float}
     */
    public static function incomeForChangeParts(Investment $inv, float $delta, ?Carbon $at, ?Carbon $now = null): array
    {
        $none = ['earned' => 0.0, 'pending' => 0.0];
        if (abs($delta) < 1e-9 || ! self::earnsInterest($inv)) {
            return $none;
        }

        $now ??= Carbon::now();
        $start = self::dayStart(Carbon::parse($inv->start_date));
        $at = $at ? self::dayStart($at) : self::dayStart($now);
        // پیش از شروعِ سرمایه سودی وجود ندارد
        if ($at->lt($start)) {
            $at = $start->copy();
        }
        $last = self::dayStart(Carbon::parse($inv->last_accrual ?? $inv->start_date));
        if ($last->lt($start)) {
            $last = $start->copy();
        }

        $limit = $last->gt($at) ? $last : $at;
        $earned = 0.0;
        $pending = 0.0;
        $from = $start->copy();
        $guard = 0;

        while ($from->lt($limit) && $guard++ < 5000) {
            $to = Jalali::nextMonthStart($from);
            $span = abs($from->diffInSeconds($to));
            if ($span <= 0) {
                break;
            }
            // سودِ این دوره = مقدار × درصد × (طولِ دوره ÷ طولِ ماهِ شمسی).
            // دوره‌ی اول ناقص است (از تاریخِ شروع تا آخرِ همان ماه).
            $weight = $span / Jalali::monthSeconds($from);
            $rate = self::rateAt($inv, $to) / 100;
            // تاریخِ تغییر، بریده‌شده داخلِ همین دوره
            $cut = $at->lt($from) ? $from : ($at->gt($to) ? $to : $at);
            $before = abs($from->diffInSeconds($cut)) / $span;

            if ($to->lte($last)) {
                $earned += $delta * $rate * $weight * (1 - $before);
            } else {
                $pending += -$delta * $rate * $weight * $before;
            }

            $from = $to;
        }

        return ['earned' => $earned, 'pending' => $pending];
    }

    /**
     * خودِ روز، بی ساعتش.
     *
     * روزِ شروع کامل حساب می‌شود: سرمایه‌ای که ۱ شهریور ثبت شود — هر ساعتی از
     * آن روز — سودِ کلِ آن ماهِ ۳۱ روزه را می‌گیرد، نه ۳۰ روز و ۱۵ ساعت. برای
     * تغییرهای میانِ ماه هم همین است: پولی که روزِ نهم آمده، از ابتدای روزِ
     * نهم حساب می‌شود.
     */
    private static function dayStart(Carbon $at): Carbon
    {
        return self::wallClock($at)->startOfDay();
    }

    /**
     * تاریخِ انتخابیِ کاربر، روی همان ساعتی که تاریخ‌های سرمایه در دیتابیس نشسته‌اند.
     *
     * فرم تاریخ را به‌صورت ISO با «Z» می‌فرستد، ولی ستون‌های تاریخ با ساعتِ محلیِ
     * برنامه خوانده می‌شوند. اگر یکی UTC و دیگری محلی خوانده شود، مقایسه‌شان سه
     * ساعت و نیم می‌لغزد و «درست سرِ سرِ ماه» چند ساعت این‌ور و آن‌ورِ مرزِ ماه
     * می‌افتد — آن‌وقت به‌جای دقیقاً دو ماه، دو ماه و چند ساعت سود حساب می‌شود.
     * اینجا فقط ساعتِ دیواری نگه داشته می‌شود تا هر دو یک مبنا داشته باشند.
     */
    private static function wallClock(Carbon $at): Carbon
    {
        return Carbon::parse($at->format('Y-m-d H:i:s'));
    }

    /**
     * پایانِ دوره — فقط برای «سلف» معنا دارد که مدتِ مشخص دارد.
     * سرمایه‌گذاریِ معمولی سقفِ زمانی ندارد، پس هیچ‌وقت قطع نمی‌شود.
     */
    public static function periodEnd(Investment $inv): Carbon
    {
        $months = (int) $inv->months;
        if ($inv->is_forward && $months > 0) {
            return Jalali::addMonths(Carbon::parse($inv->start_date), $months);
        }

        // سرمایه‌گذاریِ معمولی سقفِ زمانی ندارد؛ یک تاریخِ خیلی دور یعنی «بی‌پایان»
        return Carbon::create(2999, 12, 31);
    }

    /**
     * چند ماهِ کامل از $from تا حالا گذشته — همان شمارشی که accrue می‌کند
     * (هر ماه = همان روز در ماهِ بعد؛ روزِ ۳۱ در ماهِ کوتاه‌تر روزِ آخرش).
     */
    public static function monthsElapsed(Carbon $from, ?Carbon $now = null): int
    {
        $now ??= Carbon::now();
        $cursor = $from->copy();
        $n = 0;
        while (Jalali::nextMonthStart($cursor)->lte($now) && $n < 5000) {
            $cursor = Jalali::nextMonthStart($cursor);
            $n++;
        }

        return $n;
    }

    public static function monthlyIncome(Investment $inv): float
    {
        if (! self::earnsInterest($inv)) {
            return 0.0;
        }

        // با درصدِ خودکار، سودِ ماهِ بعد با درصدِ همان موقع حساب می‌شود
        return (float) $inv->amount * (self::rateAt($inv, Jalali::nextMonthStart(Carbon::now())) / 100);
    }

    /**
     * انباشت از last_accrual تا now (محدود به [start_date, periodEnd]).
     * سود ماه‌به‌ماه است: هر ماهِ کاملی که بگذرد، کلِ درصدِ ماهانه اضافه می‌شود.
     * inv را به‌روز و ذخیره می‌کند؛ مقدار افزوده‌شده را برمی‌گرداند.
     */
    public static function accrue(Investment $inv, ?Carbon $now = null): float
    {
        $now ??= Carbon::now();
        if ($inv->status !== 'active') {
            return 0.0;
        }

        if (! self::earnsInterest($inv)) {
            $inv->last_accrual = $now;
            $inv->save();

            return 0.0;
        }

        // حالت تست: هر testMinutes دقیقه یک سود ماهانه‌ی کامل
        $test = self::testMinutes();
        if ($test > 0) {
            $cursor = Carbon::parse($inv->last_accrual ?? $inv->start_date);
            $monthly = (float) $inv->amount * (self::rateAt($inv, $now) / 100);
            $added = 0.0;
            $guard = 0;
            while ($cursor->copy()->addMinutes($test)->lte($now) && $guard < 5000) {
                $added += $monthly;
                $cursor->addMinutes($test);
                $guard++;
            }
            $before = (float) $inv->income;
            $inv->income = IncomeRound::apply($inv->base_type, $before + $added);
            $inv->accrued_income = (float) $inv->accrued_income + ((float) $inv->income - $before);
            $inv->last_accrual = $cursor;
            $inv->save();

            return (float) $inv->income - $before;
        }

        // روزِ شروع کامل حساب می‌شود؛ ساعتِ ثبت در سود اثری ندارد
        $start = self::dayStart(Carbon::parse($inv->start_date));
        $end = self::periodEnd($inv);
        $cursor = self::dayStart(Carbon::parse($inv->last_accrual ?? $inv->start_date));
        if ($cursor->lt($start)) {
            $cursor = $start->copy();
        }
        $target = $now->lt($end) ? $now : $end;

        $principal = (float) $inv->amount;
        $added = 0.0;

        /*
         | دوره‌ها مرزِ ماهِ شمسی‌اند، نه سالگردِ تاریخِ شروع.
         |
         | سرمایه‌ای که ۴ مهر ثبت شود، آخرِ مهر سودِ همان ۲۷ روز را می‌گیرد و
         | از آبان به بعد ماهِ کامل — نه اینکه تا ۴ آبان منتظرِ «یک ماه» بماند.
         | همین برای سرمایه‌ی پیشین هم هست، چون مبنا تاریخِ شروعِ خودش است.
         */
        $guard = 0;
        $months = 0;
        while (($next = Jalali::nextMonthStart($cursor))->lte($target) && $guard < 5000) {
            $span = abs($cursor->diffInSeconds($next));
            // سهمِ این دوره از یک ماهِ کامل: دوره‌ی اول ناقص است، بقیه کامل
            $weight = $span > 0 ? $span / Jalali::monthSeconds($cursor) : 0.0;
            // درصد برای هر ماه جداگانه: با درصدِ خودکار، هرچه سرمایه بیشتر
            // بماند درصدش بالاتر می‌رود.
            $added += $principal * (self::rateAt($inv, $next) / 100) * $weight;
            $cursor = $next;
            $guard++;
            $months++;
        }

        /*
         | ماه که بسته شد، «تعدیلِ معلق» هم با سودِ همان ماه جمع می‌شود.
         |
         | سودِ ماه روی کلِ مقدارِ امروز حساب شد، پس سهمِ روزهایی که پولِ
         | وسط‌ماه نبوده باید از آن کم شود. حاصل دقیقاً سودِ روزشمر است و
         | تا این لحظه هیچ عددِ منفی‌ای به کاربر نشان داده نشده است.
         */
        $pending = 0.0;
        if ($months > 0 && abs((float) $inv->pending_adjust) > 1e-9) {
            $pending = (float) $inv->pending_adjust;
            $inv->pending_adjust = 0;
        }

        /*
         | درآمد رند ذخیره می‌شود، نه فقط رند نشان داده شود.
         |
         | آنچه به مشتری پرداخت می‌شود عددِ رند است؛ اگر رقمِ ذخیره‌شده خرده
         | داشته باشد، «همه»ی درآمد از موجودی بیشتر درمی‌آید و یک درآمدِ منفیِ
         | کوچک جا می‌ماند. فقط وقتی ماهی بسته شده گرد می‌شود — وگرنه هر بار
         | که این متد صدا زده می‌شود، باقی‌مانده یک پله بالا می‌رفت.
         */
        $before = (float) $inv->income;
        $raw = $before + $added + $pending;
        $inv->income = $months > 0 ? IncomeRound::apply($inv->base_type, $raw) : $raw;
        $inv->last_accrual = $cursor;

        // آنچه واقعاً روی درآمد نشست (با سهمِ گِردکردن) — تا جمعِ ریزهای
        // بایگانی با درآمدِ ذخیره‌شده بخواند
        $total = (float) $inv->income - $before;
        /*
         | سهمِ «سودِ ماهانه» از درآمد جدا نگه داشته می‌شود.
         |
         | با ویرایشِ تاریخِ شروع یا مقدار، همین سهم دور ریخته و از نو حساب
         | می‌شود؛ برداشت‌ها و تعدیل‌ها دست نمی‌خورند. بی این ستون، ویرایش
         | هیچ اثری روی درآمد نداشت.
         */
        $inv->accrued_income = (float) $inv->accrued_income + $total;
        $inv->save();
        // هر سودی که ثبت می‌شود، ردیفِ خودش را در بایگانی می‌گذارد — وگرنه
        // «این درآمد از کجا آمده؟» جوابِ کامل ندارد و جمعِ ریزها با درآمدِ
        // ذخیره‌شده نمی‌خواند.
        if ($months > 0 && abs($total) > 1e-9) {
            self::logAccrual($inv, $total, $months, $pending);
        }

        return $total;
    }

    /** ردیفِ بایگانیِ یک انباشتِ سود */
    private static function logAccrual(Investment $inv, float $amount, int $months, float $pending): void
    {
        $unit = ProductType::isCash($inv->base_type) ? '' : ' '.$inv->product_name;
        InvestmentLog::create([
            'contact_id' => $inv->contact_id,
            'investment_id' => $inv->id,
            'type' => 'accrual',
            'text' => "سود {$months} ماه گذشته به درآمد اضافه شد: ".round($amount, 4).$unit,
            'meta' => [
                'months' => $months,
                'amount' => $amount,
                // سهمِ تعدیلِ روزها که همین‌جا در سود حل شد
                'pending_folded' => $pending,
                'product' => $inv->product_name,
                'baseType' => $inv->base_type,
                'date' => Carbon::now()->toISOString(),
            ],
        ]);
    }

    /**
     * برگشتِ یک «برداشتِ درآمد»: مبلغِ برداشت‌شده به درآمدِ سرمایه‌گذاری بازمی‌گردد.
     * ورودی‌های بی‌ربط (ریزمعامله‌ای که برداشتِ درآمد نیست) بی‌اثر رد می‌شوند، تا
     * فراخوان لازم نباشد شکلِ داده‌ی این ماژول را بشناسد.
     */
    public static function restoreWithdrawal(Transaction $t): void
    {
        if (! $t->investment_id || ! str_contains((string) $t->product_name, 'درآمد')) {
            return;
        }

        $inv = Investment::find($t->investment_id);
        if (! $inv) {
            return;
        }

        $withdrawn = (float) ($t->values['incomeWithdrawn'] ?? $t->amount);
        $inv->income = (float) $inv->income + $withdrawn;
        $inv->save();
    }
}
