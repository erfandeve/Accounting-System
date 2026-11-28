<?php

use App\Modules\Banking\Http\Controllers\BankAccountController;
use App\Modules\Banking\Http\Controllers\CurrentPaymentController;
use App\Modules\Banking\Http\Controllers\PosDeviceController;
use Illuminate\Support\Facades\Route;

/*
 | مسیرهای ماژولِ Banking — تنها جایی که آدرس‌های این دامنه تعریف می‌شوند.
 | routes/api.php فقط این فایل را بارگذاری می‌کند و از محتوایش خبر ندارد.
 */

// ── نیازمندِ ورود ──
Route::middleware('auth:sanctum')->group(function () {
    // حساب‌های بانکی — مشاهده برای همه (فرم‌های کارگاه/بازار)، مدیریت فقط سوپرادمین
    Route::get('bank-accounts', [BankAccountController::class, 'index']);
    Route::get('pos-devices', [PosDeviceController::class, 'index']);
    Route::get('current-payments', [CurrentPaymentController::class, 'index']);
    Route::post('current-payments/{current_payment}/pay', [CurrentPaymentController::class, 'pay']);
    Route::get('current-payments/payable-customers', [CurrentPaymentController::class, 'payableCustomers']);
    Route::post('current-payments/{current_payment}/pay-from-customer', [CurrentPaymentController::class, 'payFromCustomer']);
    Route::delete('current-payments/{current_payment}', [CurrentPaymentController::class, 'destroy']);
    Route::post('current-payments/{current_payment}/receipt', [CurrentPaymentController::class, 'addReceipt']);
    Route::post('current-payments/{current_payment}/entry-receipt', [CurrentPaymentController::class, 'entryReceipt']);
});

// ── فقط سوپرادمین ──
Route::middleware(['auth:sanctum', 'super'])->group(function () {
    Route::post('pos-devices', [PosDeviceController::class, 'store']);
    Route::put('pos-devices/{pos_device}', [PosDeviceController::class, 'update']);
    Route::delete('pos-devices/{pos_device}', [PosDeviceController::class, 'destroy']);
    Route::post('bank-accounts', [BankAccountController::class, 'store']);
    Route::put('bank-accounts/{bank_account}', [BankAccountController::class, 'update']);
    Route::delete('bank-accounts/{bank_account}', [BankAccountController::class, 'destroy']);
    // گردشِ خط‌به‌خطِ یک حساب یا پوز — برای دفترِ صاحبش (همکار/پرسنل)
    Route::get('cash-box/movements', [BankAccountController::class, 'cashMovements']);
    Route::get('bank-accounts/{bank_account}/movements', [BankAccountController::class, 'movements']);
    Route::get('pos-devices/{pos_device}/movements', [PosDeviceController::class, 'movements']);
});
