<?php

use App\Modules\Workshops\Http\Controllers\WorkshopController;
use App\Modules\Workshops\Http\Controllers\WorkshopNameController;
use App\Modules\Workshops\Http\Controllers\WorkshopPaymentController;
use Illuminate\Support\Facades\Route;

/*
 | مسیرهای ماژولِ Workshops — تنها جایی که آدرس‌های این دامنه تعریف می‌شوند.
 | routes/api.php فقط این فایل را بارگذاری می‌کند و از محتوایش خبر ندارد.
 */

// ── نیازمندِ ورود ──
Route::middleware('auth:sanctum')->group(function () {
    // کارگاه
    Route::get('workshop', [WorkshopController::class, 'index']);
    Route::post('workshop', [WorkshopController::class, 'store']);
    Route::post('workshop/{workshop}/assign', [WorkshopController::class, 'assign']);
    Route::post('workshop/{workshop}/to-shop', [WorkshopController::class, 'toShop']);
    Route::post('workshop/{workshop}/deliver', [WorkshopController::class, 'deliver']);
    Route::post('workshop/{workshop}/back', [WorkshopController::class, 'back']);
    Route::delete('workshop/{workshop}', [WorkshopController::class, 'destroy']);
    // نام‌های کارگاه (موجودیت انتخابی)
    Route::get('workshop-names', [WorkshopNameController::class, 'index']);
    Route::post('workshop-names', [WorkshopNameController::class, 'store']);
    Route::put('workshop-names/{workshop_name}', [WorkshopNameController::class, 'update']);
    Route::delete('workshop-names/{workshop_name}', [WorkshopNameController::class, 'destroy']);
    // پرداختِ بدهی به کارگاه
    Route::get('workshop-payments', [WorkshopPaymentController::class, 'index']);
    Route::post('workshop-payments', [WorkshopPaymentController::class, 'store']);
    Route::delete('workshop-payments/{workshopPayment}', [WorkshopPaymentController::class, 'destroy']);
});
