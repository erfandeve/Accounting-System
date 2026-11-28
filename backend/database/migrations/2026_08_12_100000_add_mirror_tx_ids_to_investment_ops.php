<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** شناسه‌ی معامله‌های متناظرِ یک عملیات (خرید/فروشِ ثبت‌شده) — از پیش‌نویس تا پرداخت همراهش هستند. */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('investment_ops') && ! Schema::hasColumn('investment_ops', 'mirror_tx_ids')) {
            Schema::table('investment_ops', function (Blueprint $t) {
                $t->json('mirror_tx_ids')->nullable();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('investment_ops') && Schema::hasColumn('investment_ops', 'mirror_tx_ids')) {
            Schema::table('investment_ops', function (Blueprint $t) {
                $t->dropColumn('mirror_tx_ids');
            });
        }
    }
};
