<?php

use App\Modules\Reporting\Http\Controllers\ReportController;
use Illuminate\Support\Facades\Route;

/*
 | مسیرهای ماژولِ Reporting — تنها جایی که آدرس‌های این دامنه تعریف می‌شوند.
 | routes/api.php فقط این فایل را بارگذاری می‌کند و از محتوایش خبر ندارد.
 */

// ── فقط سوپرادمین ──
Route::middleware(['auth:sanctum', 'super'])->group(function () {
    Route::get('reports', [ReportController::class, 'index']);
    Route::get('reports/range', [ReportController::class, 'range']);
    // ریزِ هر روشِ پرداخت — «با کش چه شد؟»
    Route::get('reports/by-method', [ReportController::class, 'byMethod']);
});
