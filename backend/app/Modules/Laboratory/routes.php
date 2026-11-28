<?php

use App\Modules\Laboratory\Http\Controllers\LabController;
use App\Modules\Laboratory\Http\Controllers\LabNameController;
use App\Modules\Laboratory\Http\Controllers\LabPaymentController;
use Illuminate\Support\Facades\Route;

/*
 | مسیرهای ماژولِ Laboratory — تنها جایی که آدرس‌های این دامنه تعریف می‌شوند.
 | routes/api.php فقط این فایل را بارگذاری می‌کند و از محتوایش خبر ندارد.
 */

// ── نیازمندِ ورود ──
Route::middleware('auth:sanctum')->group(function () {
    // آزمایشگاه
    Route::get('lab', [LabController::class, 'index']);
    Route::get('lab-names', [LabNameController::class, 'index']);
    Route::post('lab-names', [LabNameController::class, 'store']);
    Route::put('lab-names/{labName}', [LabNameController::class, 'update']);
    Route::delete('lab-names/{labName}', [LabNameController::class, 'destroy']);
    Route::get('lab-payments', [LabPaymentController::class, 'index']);
    Route::post('lab-payments', [LabPaymentController::class, 'store']);
    Route::delete('lab-payments/{labPayment}', [LabPaymentController::class, 'destroy']);
    Route::post('lab', [LabController::class, 'store']);
    Route::post('lab/{lab}/convert', [LabController::class, 'convert']);
    Route::delete('lab/{lab}', [LabController::class, 'destroy']);
});
