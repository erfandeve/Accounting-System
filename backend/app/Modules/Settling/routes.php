<?php

use App\Modules\Settling\Http\Controllers\SettlementController;
use Illuminate\Support\Facades\Route;

/*
 | مسیرهای ماژولِ Settling — تنها جایی که آدرس‌های این دامنه تعریف می‌شوند.
 | routes/api.php فقط این فایل را بارگذاری می‌کند و از محتوایش خبر ندارد.
 */

// ── نیازمندِ ورود ──
Route::middleware('auth:sanctum')->group(function () {
    // تسویه
    Route::get('settlements', [SettlementController::class, 'index']);
    // برگشتِ تسویه = بازکردنِ دوباره‌ی فاکتور؛ پرسنل فقط تا یک روز
    Route::delete('settlements/{settlement}', [SettlementController::class, 'destroy'])->middleware('recent');
    Route::post('settlements', [SettlementController::class, 'store']);
    Route::post('settlements/split', [SettlementController::class, 'split']);
    Route::post('settlements/invoice', [SettlementController::class, 'settleInvoice']);
    Route::post('settlements/hawala', [SettlementController::class, 'hawala']);
    Route::post('settlements/partner-payment', [SettlementController::class, 'partnerPayment']);
    Route::put('settlements/hawala/{group}', [SettlementController::class, 'hawalaUpdate']);
    Route::get('settlements/goods-balances', [SettlementController::class, 'goodsBalances']);
});
