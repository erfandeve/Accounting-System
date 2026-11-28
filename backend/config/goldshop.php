<?php

/*
 | تنظیماتِ خودِ کسب‌وکار.
 |
 | هر چیزی که از .env خوانده می‌شود باید اینجا باشد، نه وسطِ کد: با
 | `php artisan config:cache` روی سرور، تابعِ env() بیرون از پوشه‌ی config
 | همیشه null برمی‌گرداند و مقدارِ پیش‌فرض بی‌سروصدا جای تنظیمِ واقعی می‌نشیند.
 */

return [

    'investing' => [
        /*
         | حالتِ تست انباشتِ سود: اگر بزرگ‌تر از صفر باشد، به‌جای انباشتِ ماهانه،
         | هر این‌قدر دقیقه یک «سودِ ماهانه‌ی کامل» اضافه می‌شود تا سریع دیده شود.
         | روی سرورِ واقعی باید صفر بماند.
         */
        'accrual_test_minutes' => (int) env('INVEST_ACCRUAL_TEST_MINUTES', 0),
    ],

    'auditing' => [
        /* گزارشِ فعالیت‌ها چند روز نگه داشته شود (کامندِ audit:prune). */
        'retention_days' => (int) env('AUDIT_RETENTION_DAYS', 365),
    ],

    'attachments' => [
        /*
         | دیسکِ نگه‌داریِ عکسِ فیش‌ها و کالاها.
         | روی سرور 's3' (فضای ابری) و روی لپ‌تاپِ توسعه 'local'.
         */
        'disk' => env('ATTACHMENTS_DISK', 'local'),

        /*
         | ریشه‌ی آدرسِ عمومیِ عکس‌ها. این رشته داخلِ ردیف‌ها ذخیره می‌شود، پس باید
         | همان آدرسی باشد که مرورگرِ کاربر با آن به API می‌رسد. اگر عوض شود،
         | با `php artisan attachments:rebase` آدرسِ ردیف‌های قبلی اصلاح می‌شود.
         */
        'base_url' => rtrim((string) env('ATTACHMENTS_BASE_URL', env('APP_URL', 'http://localhost')), '/'),

        /* پوشه‌ی داخلِ آن دیسک */
        'root' => env('ATTACHMENTS_ROOT', 'attachments'),

        /* بیشترین حجمِ مجازِ هر فایل، بر حسب کیلوبایت (فرانت خودش فشرده می‌کند) */
        'max_kb' => (int) env('ATTACHMENTS_MAX_KB', 8192),

        /*
         | مدتِ اعتبارِ لینکِ موقتی که برای خواندن از فضای ابری ساخته می‌شود.
         | آدرسی که در دیتابیس می‌ماند دائمی است؛ این فقط عمرِ ریدایرکت است.
         */
        'signed_url_minutes' => (int) env('ATTACHMENTS_SIGNED_URL_MINUTES', 15),
    ],

    /*
     | دستیارِ تحلیلِ حساب.
     |
     | کلید فقط روی سرور می‌ماند و هیچ‌وقت به مرورگر نمی‌رود. اگر خالی باشد،
     | صفحه‌ی دستیار خودش می‌گوید تنظیم نشده و هیچ درخواستی بیرون نمی‌رود.
     */
    'assistant' => [
        'key' => env('OPENAI_API_KEY'),
        'base' => rtrim((string) env('OPENAI_BASE_URL', 'https://api.openai.com/v1'), '/'),
        'model' => env('OPENAI_MODEL', 'gpt-5.1'),

        /* بیشترین ردیفی که یک کوئریِ خواندنی برمی‌گرداند */
        'max_rows' => (int) env('ASSISTANT_MAX_ROWS', 300),

        /* بیشترین دورِ «ابزار بزن و دوباره بپرس» در یک پرسش */
        'max_steps' => (int) env('ASSISTANT_MAX_STEPS', 8),

        /* مهلتِ هر درخواست به OpenAI، بر حسب ثانیه */
        'timeout' => (int) env('ASSISTANT_TIMEOUT', 120),
    ],

];
