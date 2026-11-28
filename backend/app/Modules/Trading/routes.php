<?php

use App\Modules\Trading\Http\Controllers\ArchiveController;
use App\Modules\Trading\Http\Controllers\TransactionController;
use Illuminate\Support\Facades\Route;

/*
 | مسیرهای ماژولِ Trading — تنها جایی که آدرس‌های این دامنه تعریف می‌شوند.
 | routes/api.php فقط این فایل را بارگذاری می‌کند و از محتوایش خبر ندارد.
 */

// ── نیازمندِ ورود ──
Route::middleware('auth:sanctum')->group(function () {
    // ریزمعاملات
    Route::get('transactions', [TransactionController::class, 'index']);
    Route::post('transactions', [TransactionController::class, 'store']);
    Route::post('transactions/finalize', [TransactionController::class, 'finalize']);
    Route::post('transactions/invoice-note', [TransactionController::class, 'invoiceNote']);
    // تاریخِ فاکتور — یک تاریخ برای همه‌ی اقلامش
    Route::post('transactions/invoice-date', [TransactionController::class, 'invoiceDate']);
    Route::post('transactions/settle-zero-invoice', [TransactionController::class, 'settleZeroInvoice']);
    // برگشت، ویرایش و حذفِ یک ریزمعامله — پرسنل فقط تا یک روز پس از ثبتش
    Route::post('transactions/{transaction}/to-draft', [TransactionController::class, 'toDraft'])->middleware('recent');
    Route::post('transactions/{transaction}/to-paid', [TransactionController::class, 'toPaid'])->middleware('recent');
    Route::put('transactions/{transaction}', [TransactionController::class, 'update'])->middleware('recent');
    Route::delete('transactions/{transaction}', [TransactionController::class, 'destroy'])->middleware('recent');
    Route::get('transactions/account/{contactId}', [TransactionController::class, 'accountBalance']);
    // بایگانی ریزمعاملات
    Route::get('archive', [ArchiveController::class, 'index']);
    Route::delete('archive/{archive}', [ArchiveController::class, 'destroy']);
});
