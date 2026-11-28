<?php

use App\Modules\Auditing\Http\Controllers\AuditLogController;
use App\Modules\Auditing\Http\Controllers\DeletedRecordController;
use Illuminate\Support\Facades\Route;

/*
 | مسیرهای ماژولِ Auditing — تنها جایی که آدرس‌های این دامنه تعریف می‌شوند.
 | routes/api.php فقط این فایل را بارگذاری می‌کند و از محتوایش خبر ندارد.
 */

// ── فقط سوپرادمین ──
Route::middleware(['auth:sanctum', 'super'])->group(function () {
    // گزارشِ فعالیت‌ها — فقط خواندنی، فقط سوپرادمین
    Route::get('audit-logs', [AuditLogController::class, 'index']);
    Route::get('audit-logs/filters', [AuditLogController::class, 'filters']);
    // بایگانیِ حذف‌شده‌ها — از روی عکسِ لحظه‌ی حذف در همین گزارش
    Route::get('deleted-records', [DeletedRecordController::class, 'index']);
});
