<?php

use App\Modules\Assistant\Http\Controllers\AssistantController;
use Illuminate\Support\Facades\Route;

/*
 | مسیرهای ماژولِ Assistant — تنها جایی که آدرس‌های این دامنه تعریف می‌شوند.
 | routes/api.php فقط این فایل را بارگذاری می‌کند و از محتوایش خبر ندارد.
 */

// ── فقط سوپرادمین ──
Route::middleware(['auth:sanctum', 'super'])->group(function () {
    Route::get('assistant/status', [AssistantController::class, 'status']);
    // هر پرسش یک رفت‌وبرگشت با OpenAI است؛ نرخ محدود می‌شود تا هزینه از دست نرود
    Route::post('assistant/chat', [AssistantController::class, 'chat'])->middleware('throttle:20,1');
});
