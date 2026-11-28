<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * ایندکس برای فهرست‌هایی که زیاد خوانده می‌شوند.
 *
 * فقط ایندکس اضافه می‌شود — نه ستونی عوض می‌شود، نه ردیفی دست می‌خورد.
 *
 *   investment_logs       → بایگانیِ سرمایه‌گذاری؛ بزرگ‌ترین جدولِ در حالِ رشد
 *                           بعد از گزارشِ فعالیت‌ها، و تا امروز هیچ ایندکسی جز
 *                           کلیدِ اصلی نداشت.
 *   archived_transactions → بایگانیِ ریزمعاملات، همین‌طور.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('investment_logs', function (Blueprint $table) {
            // کارتِ مخاطب: ریزهای همین نفر | بایگانی: جدیدترین‌ها
            $table->index(['contact_id', 'id'], 'investment_logs_contact_id_id_index');
            $table->index('investment_id', 'investment_logs_investment_id_index');
        });

        Schema::table('archived_transactions', function (Blueprint $table) {
            $table->index('contact_id', 'archived_transactions_contact_id_index');
            $table->index('created_at', 'archived_transactions_created_at_index');
        });
    }

    public function down(): void
    {
        Schema::table('investment_logs', function (Blueprint $table) {
            $table->dropIndex('investment_logs_contact_id_id_index');
            $table->dropIndex('investment_logs_investment_id_index');
        });

        Schema::table('archived_transactions', function (Blueprint $table) {
            $table->dropIndex('archived_transactions_contact_id_index');
            $table->dropIndex('archived_transactions_created_at_index');
        });
    }
};
