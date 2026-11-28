<?php

use App\Modules\Stock\Http\Controllers\InventoryController;
use Illuminate\Support\Facades\Route;

/*
 | مسیرهای ماژولِ Stock — تنها جایی که آدرس‌های این دامنه تعریف می‌شوند.
 | routes/api.php فقط این فایل را بارگذاری می‌کند و از محتوایش خبر ندارد.
 */

// ── فقط سوپرادمین ──
Route::middleware(['auth:sanctum', 'super'])->group(function () {
    Route::get('inventory', [InventoryController::class, 'index']);
    Route::get('inventory/deposits', [InventoryController::class, 'deposits']);
    Route::post('inventory/deposits', [InventoryController::class, 'storeDeposit']);
});
