<?php

/*
 | آدرس‌هایی که اجازه دارند به این API درخواست بزنند.
 |
 | اگر فرانت و بک‌اند روی یک دامنه باشند (مثلاً سایت روی example.com و
 | بک‌اند روی example.com/api) اصلاً CORS لازم نیست و همین تنظیمات کافی است.
 |
 | اگر بک‌اند روی زیردامنه یا پورت جدا باشد، در فایل .env بنویسید:
 |     CORS_ALLOWED_ORIGINS=https://panel.example.com,https://www.example.com
 | چند آدرس را با کاما جدا کنید.
 */

$origins = array_values(array_filter(array_map(
    'trim',
    explode(',', (string) env('CORS_ALLOWED_ORIGINS', ''))
)));

return [
    'paths' => ['api/*', 'sanctum/csrf-cookie'],
    'allowed_methods' => ['*'],
    'allowed_origins' => $origins,
    'allowed_origins_patterns' => [
        // توسعه‌ی محلی روی هر پورتی
        '#^http://localhost(:\d+)?$#',
        '#^http://127\.0\.0\.1(:\d+)?$#',
    ],
    'allowed_headers' => ['*'],
    // پنل باید ETag را بخواند تا دفعه‌ی بعد بپرسد «عوض شده؟» و اگر نشده،
    // بدنه دوباره نیاید. (روی دامنه‌ی یکسان اصلاً لازم نیست؛ برای حالتِ
    // جدابودنِ فرانت و بک‌اند است.)
    'exposed_headers' => ['ETag'],
    'max_age' => 0,
    'supports_credentials' => false,
];
