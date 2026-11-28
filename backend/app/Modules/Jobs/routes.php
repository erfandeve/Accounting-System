<?php

use App\Modules\Jobs\Http\Controllers\ArchivedJobController;
use Illuminate\Support\Facades\Route;

/*
 | مسیرهای ماژولِ Jobs — تنها جایی که آدرس‌های این دامنه تعریف می‌شوند.
 | routes/api.php فقط این فایل را بارگذاری می‌کند و از محتوایش خبر ندارد.
 */

// ── نیازمندِ ورود ──
Route::middleware('auth:sanctum')->group(function () {
    // بایگانی حذف‌شده‌های کارگاه/آزمایشگاه
    Route::get('archived-jobs', [ArchivedJobController::class, 'index']);
    Route::delete('archived-jobs/{archived_job}', [ArchivedJobController::class, 'destroy']);
});
