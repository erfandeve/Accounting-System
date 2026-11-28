<?php

use App\Modules\Investing\Http\Controllers\InvestmentController;
use App\Modules\Investing\Http\Controllers\InvestmentLogController;
use App\Modules\Investing\Http\Controllers\InvestmentOpController;
use Illuminate\Support\Facades\Route;

/*
 | مسیرهای ماژولِ Investing — تنها جایی که آدرس‌های این دامنه تعریف می‌شوند.
 | routes/api.php فقط این فایل را بارگذاری می‌کند و از محتوایش خبر ندارد.
 */

// ── نیازمندِ ورود ──
Route::middleware('auth:sanctum')->group(function () {
    // سرمایه‌گذاری
    Route::get('investments', [InvestmentController::class, 'index']);
    Route::post('investments', [InvestmentController::class, 'store']);
    Route::put('investments/{investment}', [InvestmentController::class, 'update']);
    Route::delete('investments/{investment}', [InvestmentController::class, 'destroy']);
    Route::post('investments/{investment}/add-amount', [InvestmentController::class, 'addAmount']);
    Route::post('investments/{investment}/convert', [InvestmentController::class, 'convert']);
    Route::post('investments/{investment}/withdraw', [InvestmentController::class, 'withdraw']);
    Route::post('investments/{investment}/set-income', [InvestmentController::class, 'setIncome']);
    Route::get('investors', [InvestmentController::class, 'investors']);
    // عملیاتِ سرمایه‌گذاری با جریانِ پیش‌نویس/پرداخت
    Route::get('investment-ops', [InvestmentOpController::class, 'index']);
    Route::post('investment-ops', [InvestmentOpController::class, 'store']);
    // ویرایش و برگشتِ عملیاتِ سرمایه‌گذاری — پرسنل فقط تا یک روز پس از ثبتش
    Route::put('investment-ops/{investmentOp}', [InvestmentOpController::class, 'update'])->middleware('recent');
    Route::post('investment-ops/{investmentOp}/to-draft', [InvestmentOpController::class, 'toDraft'])->middleware('recent');
    Route::post('investment-ops/{investmentOp}/pay', [InvestmentOpController::class, 'pay']);
    Route::delete('investment-ops/{investmentOp}', [InvestmentOpController::class, 'destroy'])->middleware('recent');
    // بایگانی سرمایه‌گذاری
    Route::get('investment-logs', [InvestmentLogController::class, 'index']);
    Route::delete('investment-logs/{log}', [InvestmentLogController::class, 'destroy']);
});
