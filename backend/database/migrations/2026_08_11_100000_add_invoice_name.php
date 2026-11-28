<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** نامِ دلخواهِ فاکتور (اختیاری) — کنارِ invoice_group ذخیره می‌شود. */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['transactions', 'investment_ops'] as $table) {
            if (Schema::hasTable($table) && ! Schema::hasColumn($table, 'invoice_name')) {
                Schema::table($table, function (Blueprint $t) {
                    $t->string('invoice_name', 120)->nullable();
                });
            }
        }
    }

    public function down(): void
    {
        foreach (['transactions', 'investment_ops'] as $table) {
            if (Schema::hasTable($table) && Schema::hasColumn($table, 'invoice_name')) {
                Schema::table($table, function (Blueprint $t) {
                    $t->dropColumn('invoice_name');
                });
            }
        }
    }
};
