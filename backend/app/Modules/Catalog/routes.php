<?php

use App\Modules\Catalog\Http\Controllers\ProductCategoryController;
use App\Modules\Catalog\Http\Controllers\ProductController;
use Illuminate\Support\Facades\Route;

/*
 | مسیرهای ماژولِ Catalog — تنها جایی که آدرس‌های این دامنه تعریف می‌شوند.
 | routes/api.php فقط این فایل را بارگذاری می‌کند و از محتوایش خبر ندارد.
 */

// ── نیازمندِ ورود ──
Route::middleware('auth:sanctum')->group(function () {
    // محصولات — مشاهده برای همه، تعریف فقط سوپرادمین (پایین‌تر)
    Route::get('products', [ProductController::class, 'index']);
    Route::get('product-categories', [ProductCategoryController::class, 'index']);
});

// ── فقط سوپرادمین ──
Route::middleware(['auth:sanctum', 'super'])->group(function () {
    Route::post('products', [ProductController::class, 'store']);
    Route::put('products/{product}', [ProductController::class, 'update']);
    Route::delete('products/{product}', [ProductController::class, 'destroy']);
    // سر‌دسته‌های محصول
    Route::post('product-categories', [ProductCategoryController::class, 'store']);
    Route::put('product-categories/{product_category}', [ProductCategoryController::class, 'update']);
    Route::delete('product-categories/{product_category}', [ProductCategoryController::class, 'destroy']);
});
