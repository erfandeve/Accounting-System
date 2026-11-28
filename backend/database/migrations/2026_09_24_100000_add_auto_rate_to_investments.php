<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * «درصد سودِ خودکار» — وقتی کاربر درصد را خالی می‌گذارد، سود از روی مدتِ
 * سرمایه‌گذاری و نوعش حساب می‌شود (پله‌ای)، نه صفر.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('investments', function (Blueprint $table) {
            $table->boolean('auto_rate')->default(false)->after('monthly_rate');
        });
    }

    public function down(): void
    {
        Schema::table('investments', function (Blueprint $table) {
            $table->dropColumn('auto_rate');
        });
    }
};
