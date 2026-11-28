<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    /*
     | کامندهای artisan.
     |
     | دادنِ مسیرِ routes/console.php به withRouting، جای کشفِ خودکارِ
     | app/Console/Commands می‌نشیند؛ برای همین باید مسیرها را صریح بدهیم.
     | هر ماژول کامندهای خودش را در پوشه‌ی Console دارد و مثلِ routes.php
     | خودکار پیدا می‌شود — ماژولِ تازه نیازی به دست‌زدن به این فایل ندارد.
     */
    ->withCommands([
        __DIR__.'/../app/Console/Commands',
        ...glob(__DIR__.'/../app/Modules/*/Console'),
    ])
    ->withMiddleware(function (Middleware $middleware): void {
        /*
         | پاسخ‌های API فشرده می‌شوند. فهرست‌های پنل روی داده‌ی واقعی چند
         | مگابایت‌اند و nginxِ سرور (که دستِ ما نیست) فقط html را فشرده می‌کند.
         */
        $middleware->api(prepend: [
            // ترتیب مهم است: اثرانگشت روی بدنه‌ی فشرده‌نشده حساب می‌شود، و اگر
            // پاسخ «۳۰۴» شد اصلاً چیزی برای فشرده‌کردن نمی‌ماند.
            \App\Modules\Shared\Http\Middleware\CompressJsonResponse::class,
            \App\Modules\Shared\Http\Middleware\ConditionalGet::class,
        ]);
        $middleware->alias([
            'super' => \App\Modules\Identity\Http\Middleware\EnsureSuperAdmin::class,
            // ویرایش/برگشتِ کارهای قدیمی‌تر از یک روز فقط برای سوپرادمین
            'recent' => \App\Modules\Identity\Http\Middleware\EnsureRecentOrSuper::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*'),
        );
    })->create();
