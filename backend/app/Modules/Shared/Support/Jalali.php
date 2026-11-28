<?php

namespace App\Modules\Shared\Support;

use Carbon\Carbon;
use IntlCalendar;

/**
 * کمک‌تابع تاریخ شمسی برای گزارش‌ها (ابتدای ماه جاری شمسی).
 * از افزونه‌ی intl استفاده می‌کند؛ در نبودِ آن، به ماه میلادی برمی‌گردد.
 */
class Jalali
{
    /**
     * ساعتِ محلیِ برنامه برای تقویمِ ICU.
     *
     * بی این، ICU با ساعتِ UTC حساب می‌کرد و مرزِ ماهِ شمسی یک روز عقب می‌افتاد
     * (اولِ مهرِ ۱۴۰۵ را ۲۲ سپتامبر می‌گرفت، نه ۲۳). همین یک روز هم مرزِ
     * گزارشِ ماهانه را جابه‌جا می‌کرد و هم دوره‌ی سود را.
     */
    private static function tz(): string
    {
        return (string) (config('app.timezone') ?: 'Asia/Tehran');
    }

    public static function monthStart(?Carbon $now = null): Carbon
    {
        $now ??= Carbon::now();

        if (class_exists(IntlCalendar::class)) {
            $cal = IntlCalendar::createInstance(self::tz(), 'fa_IR@calendar=persian');
            $cal->setTime($now->getTimestamp() * 1000);
            $cal->set(IntlCalendar::FIELD_DAY_OF_MONTH, 1);
            $cal->set(IntlCalendar::FIELD_HOUR_OF_DAY, 0);
            $cal->set(IntlCalendar::FIELD_MINUTE, 0);
            $cal->set(IntlCalendar::FIELD_SECOND, 0);
            $cal->set(IntlCalendar::FIELD_MILLISECOND, 0);

            return Carbon::createFromTimestampMs($cal->getTime(), self::tz());
        }

        return $now->copy()->startOfMonth();
    }

    /**
     * شروعِ ماهِ شمسیِ بعد از تاریخِ داده‌شده.
     *
     * مرزِ دوره‌های سود همین است: سود سرِ هر ماهِ شمسی ثبت می‌شود، نه سرِ سالگردِ
     * تاریخِ شروع. سرمایه‌ای که ۴ مهر ثبت شود، آخرِ مهر سودِ همان ۲۷ روز را
     * می‌گیرد — نه اینکه تا ۴ آبان منتظر بماند.
     */
    public static function nextMonthStart(Carbon $date): Carbon
    {
        if (class_exists(IntlCalendar::class)) {
            $cal = IntlCalendar::createInstance(self::tz(), 'fa_IR@calendar=persian');
            $cal->setTime($date->getTimestamp() * 1000);
            $cal->set(IntlCalendar::FIELD_DAY_OF_MONTH, 1);
            $cal->set(IntlCalendar::FIELD_HOUR_OF_DAY, 0);
            $cal->set(IntlCalendar::FIELD_MINUTE, 0);
            $cal->set(IntlCalendar::FIELD_SECOND, 0);
            $cal->set(IntlCalendar::FIELD_MILLISECOND, 0);
            $cal->add(IntlCalendar::FIELD_MONTH, 1);

            return Carbon::createFromTimestampMs($cal->getTime(), self::tz());
        }

        return $date->copy()->startOfMonth()->addMonthNoOverflow();
    }

    /**
     * چند ماهِ شمسی جلوتر — برای سرمایه‌ی سلف که مدتش ماه‌شمار است و برای
     * پله‌های درصدِ خودکار (۳ ماه، ۶ ماه).
     */
    public static function addMonths(Carbon $date, int $months): Carbon
    {
        if ($months === 0) {
            return $date->copy();
        }
        if (class_exists(IntlCalendar::class)) {
            $cal = IntlCalendar::createInstance(self::tz(), 'fa_IR@calendar=persian');
            $cal->setTime($date->getTimestamp() * 1000);
            $cal->add(IntlCalendar::FIELD_MONTH, $months);

            return Carbon::createFromTimestampMs($cal->getTime(), self::tz());
        }

        return $date->copy()->addMonthsNoOverflow($months);
    }

    /** طولِ ماهِ شمسیِ در بر گیرنده‌ی این تاریخ، به ثانیه (۲۹، ۳۰ یا ۳۱ روز) */
    public static function monthSeconds(Carbon $date): float
    {
        $start = self::monthStart($date);

        return (float) abs($start->diffInSeconds(self::nextMonthStart($start)));
    }

    /** نام ماه شمسی برای یک تاریخ */
    public static function monthName(Carbon $date): string
    {
        $months = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
        if (class_exists(IntlCalendar::class)) {
            $cal = IntlCalendar::createInstance(self::tz(), 'fa_IR@calendar=persian');
            $cal->setTime($date->getTimestamp() * 1000);
            $m = $cal->get(IntlCalendar::FIELD_MONTH); // 0-based

            return $months[$m] ?? '';
        }

        return $months[$date->month - 1] ?? '';
    }
}
