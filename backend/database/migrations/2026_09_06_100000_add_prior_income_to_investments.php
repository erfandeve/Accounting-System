<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * «درآمد پیشین» — سودی که سرمایه‌گذارِ قدیمی پیش از ورود به این سامانه گرفته است.
 *
 * فقط برای سرمایه‌گذاری‌های «پیشین» پر می‌شود و فقط برای گزارش‌گیری است:
 * به درآمدِ جاریِ سرمایه‌گذار اضافه نمی‌شود، سود روی آن حساب نمی‌شود، و
 * بعد از ثبتِ اولیه دیگر کم و زیاد نمی‌شود.
 *
 * چون روی خودِ ردیفِ سرمایه‌گذاری می‌نشیند، با حذفِ آن سرمایه‌گذاری خودش هم می‌رود.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('investments', function (Blueprint $table) {
            $table->decimal('prior_income', 20, 4)->nullable()->after('income');
        });
    }

    public function down(): void
    {
        Schema::table('investments', function (Blueprint $table) {
            $table->dropColumn('prior_income');
        });
    }
};
