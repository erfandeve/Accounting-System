<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * ایندکس‌های لازم برای رشدِ داده.
 *
 * با ۳۰۰ فیش در روز، سالی حدود ۱۱۰ هزار ردیفِ ریزمعامله و تسویه ساخته می‌شود.
 * تا امروز چند کوئریِ داغ هیچ ایندکسی نداشتند و کلِ جدول را می‌خواندند:
 *   • برگشتِ تسویه (reverse/unwindFor) روی settlements(contact_id, scope)
 *   • گزارشِ ماهانه روی transactions(created_at) و expenses(created_at)
 *   • شمارشِ پیش‌نویس/پرداخت‌شده روی transactions(status)
 *   • جمعِ موجودی روی transactions(status, product_id)
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('settlements', function (Blueprint $table) {
            $table->index(['contact_id', 'scope'], 'settlements_contact_id_scope_index');
            $table->index('created_at', 'settlements_created_at_index');
        });

        Schema::table('transactions', function (Blueprint $table) {
            $table->index('created_at', 'transactions_created_at_index');
            $table->index(['status', 'product_id'], 'transactions_status_product_id_index');
        });

        Schema::table('current_payments', function (Blueprint $table) {
            $table->index('status', 'current_payments_status_index');
        });

        Schema::table('expenses', function (Blueprint $table) {
            $table->index('created_at', 'expenses_created_at_index');
        });

        Schema::table('workshops', function (Blueprint $table) {
            $table->index('created_at', 'workshops_created_at_index');
        });
    }

    public function down(): void
    {
        Schema::table('settlements', function (Blueprint $table) {
            $table->dropIndex('settlements_contact_id_scope_index');
            $table->dropIndex('settlements_created_at_index');
        });

        Schema::table('transactions', function (Blueprint $table) {
            $table->dropIndex('transactions_created_at_index');
            $table->dropIndex('transactions_status_product_id_index');
        });

        Schema::table('current_payments', function (Blueprint $table) {
            $table->dropIndex('current_payments_status_index');
        });

        Schema::table('expenses', function (Blueprint $table) {
            $table->dropIndex('expenses_created_at_index');
        });

        Schema::table('workshops', function (Blueprint $table) {
            $table->dropIndex('workshops_created_at_index');
        });
    }
};
