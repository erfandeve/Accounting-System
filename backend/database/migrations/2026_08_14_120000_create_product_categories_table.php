<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * سر‌دسته‌های محصول — تا ادمین بتواند خودش دسته اضافه/ویرایش/حذف کند.
 * products.category همان `key` این جدول را نگه می‌دارد (رشته، بدون کلید خارجی)،
 * تا محصولاتِ قدیمی با دسته‌ی حذف‌شده هم بی‌صاحب نشوند.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('product_categories')) {
            return;
        }
        Schema::create('product_categories', function (Blueprint $table) {
            $table->id();
            $table->string('key', 40)->unique();   // شناسه‌ی متنی، مثل coin
            $table->string('label', 60);           // نامِ نمایشی، مثل سکه
            $table->unsignedInteger('sort_order')->default(100);
            $table->timestamps();
        });

        // دسته‌های فعلی که تا امروز در کد ثابت بودند
        $now = now();
        DB::table('product_categories')->insert([
            ['key' => 'coin',     'label' => 'سکه',    'sort_order' => 0,  'created_at' => $now, 'updated_at' => $now],
            ['key' => 'gold',     'label' => 'طلا',    'sort_order' => 1,  'created_at' => $now, 'updated_at' => $now],
            ['key' => 'cash',     'label' => 'ریالی',  'sort_order' => 2,  'created_at' => $now, 'updated_at' => $now],
            ['key' => 'currency', 'label' => 'ارز',    'sort_order' => 3,  'created_at' => $now, 'updated_at' => $now],
            ['key' => 'silver',   'label' => 'نقره',   'sort_order' => 4,  'created_at' => $now, 'updated_at' => $now],
            ['key' => 'saffron',  'label' => 'زعفران', 'sort_order' => 5,  'created_at' => $now, 'updated_at' => $now],
            ['key' => 'other',    'label' => 'سایر',   'sort_order' => 99, 'created_at' => $now, 'updated_at' => $now],
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('product_categories');
    }
};
