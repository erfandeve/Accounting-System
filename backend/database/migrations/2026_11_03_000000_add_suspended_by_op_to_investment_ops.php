<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * «معلق به‌خاطرِ برگشتِ فاکتورِ دیگر».
 *
 * وقتی فاکتورِ یک سرمایه‌گذاری برگشت می‌خورد، عملیات‌هایی که روی همان سرمایه
 * نشسته‌اند (برداشت، محاسبه‌ی درآمد، تبدیل) دیگر هدفی ندارند. اثرشان برگشت
 * می‌خورد و در «پیش‌نویس‌ها» معلق می‌مانند؛ همین ستون می‌گوید منتظرِ کدام
 * عملیات‌اند تا با ثبتِ دوباره‌ی آن، خودشان هم دوباره اعمال شوند.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('investment_ops', function (Blueprint $table) {
            $table->unsignedBigInteger('suspended_by_op_id')->nullable()->after('prior_investment_id');
            $table->index('suspended_by_op_id');
        });
    }

    public function down(): void
    {
        Schema::table('investment_ops', function (Blueprint $table) {
            $table->dropIndex(['suspended_by_op_id']);
            $table->dropColumn('suspended_by_op_id');
        });
    }
};
