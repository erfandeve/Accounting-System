<?php

namespace App\Modules\Contacts\Support;

/**
 * «آیا این دو، یک نفرند؟» — یک جای واحد برای یکسان‌سازیِ شماره و نام.
 *
 * هم اعتبارسنجیِ مخاطبِ تکراری و هم وصل‌کردنِ کاربرِ پنل به کارتِ پرسنلی‌اش از
 * همین‌جا می‌خوانند؛ اگر دو تعریفِ جدا داشتند، یک نفر می‌توانست در یک‌جا تکراری
 * شمرده شود و در جای دیگر نه.
 */
final class ContactKeys
{
    /** ارقامِ فارسی/عربی → انگلیسی، حذفِ فاصله و خط‌تیره؛ خالی → null */
    public static function phone(?string $phone): ?string
    {
        if ($phone === null || trim($phone) === '') {
            return null;
        }
        $fa = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
        $ar = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
        $en = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
        $phone = str_replace($fa, $en, $phone);
        $phone = str_replace($ar, $en, $phone);
        $phone = str_replace([' ', '-', "\u{200c}"], '', $phone);

        return trim($phone) === '' ? null : $phone;
    }

    /**
     * شکلِ یکسان‌شده‌ی یک نام: فاصله‌های اضافی یکی می‌شوند و حرف‌های هم‌آوا
     * (ی/ي، ک/ك، ه/ة و الف‌ها) یک‌شکل، تا «علی  رضایی» و «علي رضائی» یک نام باشند.
     */
    public static function name(?string $name): string
    {
        $name = trim((string) $name);
        if ($name === '') {
            return '';
        }
        $name = str_replace(['ي'], 'ی', $name);
        $name = str_replace(['ك'], 'ک', $name);
        $name = str_replace(['ة'], 'ه', $name);
        $name = str_replace(['أ', 'إ', 'آ'], 'ا', $name);
        $name = str_replace(["\u{200c}", "\u{200e}", "\u{200f}"], ' ', $name);

        return preg_replace('/\s+/u', ' ', $name);
    }
}
