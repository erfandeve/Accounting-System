<?php

namespace App\Modules\Shared\Support;

use Closure;
use Illuminate\Support\Facades\Cache;

/**
 * کشِ ارقامِ مشتق‌شده — موجودی، صندوق‌ها و دستگاه‌های پوز.
 *
 * این‌ها جمعِ «همه‌ی تاریخ»اند: با ۳۰۰ فیش در روز، سالی صد هزار ردیف باید خوانده
 * شود تا معلوم شود در صندوق چه‌قدر پول هست. حساب‌کردنش از صفر در هر بار باز
 * کردنِ داشبورد، کارِ درستی نیست.
 *
 * باطل‌سازی رویدادی است، نه زمانی: با هر نوشتنی که روی پول اثر دارد، شماره‌ی
 * نسخه یک واحد جلو می‌رود و همه‌ی مقادیرِ نسخه‌ی قبل یک‌جا از دسترس خارج می‌شوند.
 * پس عددِ بیات دیده نمی‌شود — برخلافِ کشِ زمان‌دار که تا انقضا رقمِ غلط نشان می‌دهد.
 * (TTL فقط تورِ ایمنی است تا اگر روزی مسیرِ نوشتنی از قلم افتاد، خودش ترمیم شود.)
 *
 * نکته‌ی مهم: ماندهٔ حسابِ مخاطب هیچ‌وقت کش نمی‌شود. آن عدد مبنای تسویه است و
 * حتی یک لحظه بیات‌بودنش یعنی خطای حسابداری؛ این‌ها فقط ارقامِ گزارشی‌اند.
 */
class DerivedCache
{
    /** کلیدی که شماره‌ی نسخه در آن نگه داشته می‌شود */
    private const VERSION_KEY = 'derived:version';

    /** تورِ ایمنی، به ثانیه */
    private const TTL = 900;

    /** آیا کش فعال است؟ در تست‌ها و کارهای پشتِ صحنه خاموش می‌شود. */
    private static bool $enabled = true;

    /**
     * مقدارِ کش‌شده، یا محاسبه‌اش کن و نگه دار.
     *
     * @template T
     *
     * @param  Closure(): T  $compute
     * @return T
     */
    public static function remember(string $key, Closure $compute): mixed
    {
        if (! self::$enabled) {
            return $compute();
        }

        return Cache::remember(self::key($key), self::TTL, $compute);
    }

    /**
     * همه‌ی ارقامِ مشتق‌شده را بی‌اعتبار کن.
     * چون فقط شماره‌ی نسخه جلو می‌رود، هیچ کلیدی نمی‌تواند جا بماند.
     */
    public static function flush(): void
    {
        Cache::increment(self::VERSION_KEY) ?: Cache::forever(self::VERSION_KEY, 1);
    }

    /** اجرای یک کار بدونِ کش — برای وارسی و مقایسه‌ی ارقام. */
    public static function without(Closure $callback): mixed
    {
        $previous = self::$enabled;
        self::$enabled = false;
        try {
            return $callback();
        } finally {
            self::$enabled = $previous;
        }
    }

    /**
     * شماره‌ی نسخه‌ی جاری.
     *
     * هر چیزی که داخلِ یک درخواست موقتاً نگه داشته می‌شود باید با این عدد
     * کلیدگذاری شود؛ وگرنه بعد از یک نوشتن، همان درخواست عددِ بیات می‌بیند.
     */
    public static function version(): int
    {
        return (int) Cache::get(self::VERSION_KEY, 0);
    }

    private static function key(string $key): string
    {
        return 'derived:v'.self::version().':'.$key;
    }
}
