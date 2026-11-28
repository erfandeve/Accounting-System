<?php

use App\Modules\Media\Http\Controllers\AttachmentController;
use Illuminate\Support\Facades\Route;

/*
 | مسیرهای ماژولِ Media — تنها جایی که آدرس‌های این دامنه تعریف می‌شوند.
 | routes/api.php فقط این فایل را بارگذاری می‌کند و از محتوایش خبر ندارد.
 */

// ── عمومی — بدونِ ورود ──
// تگِ <img> نمی‌تواند توکنِ ورود بفرستد؛ امنیت با توکنِ تصادفیِ داخلِ آدرس است.
// throttle جلوی حدس‌زدنِ پشت‌سرهم را می‌گیرد.
Route::get('attachments/{attachment}/{token}', [AttachmentController::class, 'show'])
    ->middleware('throttle:120,1')
    ->name('attachments.show');

// ── نیازمندِ ورود ──
Route::middleware('auth:sanctum')->group(function () {
    Route::post('attachments', [AttachmentController::class, 'store']);
});
