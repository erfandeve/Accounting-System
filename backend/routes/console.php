<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// انباشتِ سودِ سرمایه‌گذاری‌ها.
// سود ماه‌به‌ماه حساب می‌شود، پس یک بار در روز کافی است؛ خودِ accrue هم ماه‌های
// سپری‌شده را جبران می‌کند، بنابراین اگر یک روز اجرا نشود چیزی از دست نمی‌رود.
Schedule::command('investments:accrue')->dailyAt('03:00')->withoutOverlapping();

// پاک‌سازیِ دوره‌ایِ گزارشِ فعالیت‌ها (پیش‌فرض: نگهداریِ یک سال)
Schedule::command('audit:prune')->dailyAt('03:30')->withoutOverlapping();
