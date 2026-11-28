<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * مرحله‌ی «موجود در مغازه»: قیمتِ طلا (برای ارزش‌گذاریِ طلای اضافه‌شده) و سودِ فروشگاه.
 * مبلغِ مشتری = (قیمتِ طلا × طلای اضافه‌شده) + اجرت + سود − بیعانه
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('workshops')) {
            return;
        }
        Schema::table('workshops', function (Blueprint $t) {
            if (! Schema::hasColumn('workshops', 'shop_gold_price')) {
                $t->decimal('shop_gold_price', 20, 4)->default(0);
            }
            if (! Schema::hasColumn('workshops', 'profit')) {
                $t->decimal('profit', 20, 4)->default(0);
            }
            if (! Schema::hasColumn('workshops', 'profit_mode')) {
                $t->string('profit_mode', 10)->default('percent'); // percent | rial
            }
        });
    }

    public function down(): void
    {
        if (! Schema::hasTable('workshops')) {
            return;
        }
        Schema::table('workshops', function (Blueprint $t) {
            foreach (['shop_gold_price', 'profit', 'profit_mode'] as $c) {
                if (Schema::hasColumn('workshops', $c)) {
                    $t->dropColumn($c);
                }
            }
        });
    }
};
