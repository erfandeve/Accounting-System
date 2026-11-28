<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * عملیاتِ سرمایه‌گذاری به‌صورتِ پیش‌نویس/پرداخت‌شده.
 *
 * هر عملیات (اضافه/تبدیل/برداشت/درآمد) اول به‌صورتِ «پیش‌نویس» ثبت می‌شود و هیچ
 * اثری روی سرمایه/حساب ندارد؛ با «پرداخت» اعمال می‌شود و در reversal تمامِ ردِ
 * رکوردهای ساخته‌شده (لاگ/تراکنشِ حساب/تعدیلِ انبار) + عکسِ قبلیِ سرمایه ذخیره
 * می‌شود تا «بازگشت به پیش‌نویس» بتواند دقیقاً همه‌چیز را به حالتِ قبل برگرداند.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('investment_ops')) {
            return;
        }
        Schema::create('investment_ops', function (Blueprint $table) {
            $table->id();
            $table->foreignId('contact_id')->constrained()->cascadeOnDelete();
            $table->string('op', 16);                 // add | convert | withdraw | income
            $table->unsignedBigInteger('investment_id')->nullable(); // هدفِ عملیات (برای تبدیل/برداشت/درآمد)
            $table->json('params');                   // ورودی‌های فرم (کلیدها camelCase)
            $table->string('label', 255)->nullable(); // خلاصه‌ی نمایشی
            $table->string('status', 12)->default('draft'); // draft | paid
            $table->json('reversal')->nullable();     // اطلاعاتِ لازم برای برگشت (پس از پرداخت)
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();
            $table->index(['contact_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('investment_ops');
    }
};
