<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * «پرداخت طلایی» به کارگاه: مشخص می‌کند طلای پرداختی از کدام نوع بوده،
 * تا همان مقدار از موجودیِ همان محصول کم شود.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('workshop_payments') || Schema::hasColumn('workshop_payments', 'product_id')) {
            return;
        }
        Schema::table('workshop_payments', function (Blueprint $table) {
            $table->unsignedBigInteger('product_id')->nullable()->after('gold_weight');
            $table->index('product_id');
        });
    }

    public function down(): void
    {
        if (Schema::hasColumn('workshop_payments', 'product_id')) {
            Schema::table('workshop_payments', function (Blueprint $table) {
                $table->dropIndex(['product_id']);
                $table->dropColumn('product_id');
            });
        }
    }
};
