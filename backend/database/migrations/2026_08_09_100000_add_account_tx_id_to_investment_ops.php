<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * لینکِ عملیاتِ سرمایه‌گذاری به ریزمعامله‌ی اثرِ حساب (ریالی).
 * عملیات از همان لحظه‌ی پیش‌نویس روی حساب اثر می‌گذارد؛ «پرداخت» یعنی تسویه‌ی
 * همین ریزمعامله (با انتخابِ روشِ پرداخت) — دقیقاً مثلِ ریزمعاملات.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('investment_ops') || Schema::hasColumn('investment_ops', 'account_tx_id')) {
            return;
        }
        Schema::table('investment_ops', function (Blueprint $table) {
            $table->unsignedBigInteger('account_tx_id')->nullable();
        });
    }

    public function down(): void
    {
        if (Schema::hasTable('investment_ops') && Schema::hasColumn('investment_ops', 'account_tx_id')) {
            Schema::table('investment_ops', function (Blueprint $table) {
                $table->dropColumn('account_tx_id');
            });
        }
    }
};
