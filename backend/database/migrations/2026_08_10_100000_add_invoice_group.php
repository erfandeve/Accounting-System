<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * گروهِ فاکتور: اقلامِ یک فاکتور (ریزمعامله‌ها و سرمایه‌گذاری‌ها) با یک شناسه به هم
 * وصل می‌شوند تا در «فاکتورهای ثبت شده» به‌صورتِ یک باکسِ کشویی نمایش داده شوند.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('transactions') && ! Schema::hasColumn('transactions', 'invoice_group')) {
            Schema::table('transactions', function (Blueprint $table) {
                $table->string('invoice_group', 64)->nullable()->index();
            });
        }
        if (Schema::hasTable('investment_ops') && ! Schema::hasColumn('investment_ops', 'invoice_group')) {
            Schema::table('investment_ops', function (Blueprint $table) {
                $table->string('invoice_group', 64)->nullable()->index();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('transactions') && Schema::hasColumn('transactions', 'invoice_group')) {
            Schema::table('transactions', function (Blueprint $table) {
                $table->dropColumn('invoice_group');
            });
        }
        if (Schema::hasTable('investment_ops') && Schema::hasColumn('investment_ops', 'invoice_group')) {
            Schema::table('investment_ops', function (Blueprint $table) {
                $table->dropColumn('invoice_group');
            });
        }
    }
};
