<?php

namespace App\Modules\Shared\Support;

/**
 * واژگانِ مشترکِ «روش پرداخت» در کلِ سایت.
 *
 * این رشته‌ها پیش‌تر در ده فایل دستی تکرار شده بودند و یک غلطِ املایی کافی بود تا
 * یک روشِ پرداخت بی‌صدا از گزارش‌ها بیفتد. هر جا روشِ پرداخت مقایسه یا اعتبارسنجی
 * می‌شود باید از همین ثابت‌ها استفاده کند.
 */
class PaymentMethod
{
    public const CASH = 'کش';
    public const TRANSFER = 'حساب به حساب';
    public const CURRENT = 'پرداختنی جاری';
    public const VIA_PARTNER = 'مشتری به همکار';
    public const POS = 'پوز';
    public const GOLD = 'طلا';

    /**
     * تراکنشی که پیش از راه‌افتادنِ سیستم انجام شده است.
     *
     * فقط ثبتِ سابقه است: روشِ پرداختش دیگر پرسیده نمی‌شود و پولش هم روی صندوق و
     * حساب‌های امروزِ ما نمی‌نشیند، چون آن پول قبلاً جابه‌جا شده بوده.
     */
    public const LEGACY = 'قدیمی';

    /** روش‌هایی که مشتریِ عادی می‌تواند انتخاب کند */
    public const SITE_METHODS = [self::CASH, self::TRANSFER, self::CURRENT, self::VIA_PARTNER];

    /**
     * روش‌های «گرفتنِ پول از مشتری» — همان‌ها به‌علاوه‌ی پوز.
     * پوز فقط ورودی است: کارت‌خوان پول می‌گیرد، پول نمی‌دهد.
     */
    public const INCOMING_METHODS = [self::CASH, self::TRANSFER, self::POS, self::CURRENT, self::VIA_PARTNER, self::LEGACY];

    /** روش‌های پرداختِ بدهی به همکار (کارگاه/آزمایشگاه) — طلایی هم دارد */
    public const PARTY_METHODS = [self::CASH, self::TRANSFER, self::CURRENT, self::VIA_PARTNER, self::GOLD, self::LEGACY];

    /**
     * روش‌هایی که پولشان به صندوق/حسابِ ما نمی‌رسد — برای فیلترِ مستقیم در SQL.
     * (رشته‌ای که null باشد یعنی پرداختِ ساده‌ی قدیمی و در صندوق می‌نشیند.)
     */
    public const NOT_IN_OUR_BOX = [self::CURRENT, self::VIA_PARTNER, self::LEGACY];

    /**
     * آیا پولِ این روش واقعاً به صندوق/حسابِ ما می‌نشیند؟
     *
     * «پرداختنی جاری» هنوز پولی جابه‌جا نکرده و «مشتری به همکار» به حسابِ همکار
     * رفته است؛ هیچ‌کدام روی خزانه‌ی ما اثر ندارند. روشِ نامشخص (null) یعنی
     * پرداختِ ساده‌ی قدیمی و در صندوق می‌نشیند.
     */
    public static function landsInOurBox(?string $method): bool
    {
        return ! in_array($method, self::NOT_IN_OUR_BOX, true);
    }
}
