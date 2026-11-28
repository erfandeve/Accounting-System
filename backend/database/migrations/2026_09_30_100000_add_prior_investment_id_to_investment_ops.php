<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * وقتی فاکتورِ «افزودن به سرمایه» برگردانده می‌شود، سرمایه‌ای که ساخته بود حذف
 * می‌شود؛ پرداختِ دوباره سرمایه‌ی تازه‌ای با شناسه‌ی جدید می‌سازد. عملیات‌های
 * دیگری که به سرمایه‌ی قبلی اشاره داشتند (برداشت، تبدیل، درآمد) بی‌صدا به هوا
 * می‌خوردند. اینجا شناسه‌ی سرمایه‌ی حذف‌شده نگه داشته می‌شود تا با ساخته‌شدنِ
 * دوباره، آن عملیات‌ها به سرمایه‌ی تازه وصل شوند.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('investment_ops', function (Blueprint $table) {
            $table->unsignedBigInteger('prior_investment_id')->nullable()->after('investment_id');
            $table->index('prior_investment_id');
        });
    }

    public function down(): void
    {
        Schema::table('investment_ops', function (Blueprint $table) {
            $table->dropIndex(['prior_investment_id']);
            $table->dropColumn('prior_investment_id');
        });
    }
};
