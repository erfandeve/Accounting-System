<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * توضیحاتِ فاکتور — همان لحظه‌ی ثبتِ فاکتور نوشته می‌شود (کنارِ قیمت نهایی)، نه
 * موقعِ پرداخت؛ پس روی خودِ اقلامِ فاکتور می‌نشیند تا پیش‌نویس هم داشته باشدش.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->string('invoice_note', 1000)->nullable()->after('invoice_name');
        });
        Schema::table('investment_ops', function (Blueprint $table) {
            $table->string('invoice_note', 1000)->nullable()->after('invoice_name');
        });
    }

    public function down(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->dropColumn('invoice_note');
        });
        Schema::table('investment_ops', function (Blueprint $table) {
            $table->dropColumn('invoice_note');
        });
    }
};
