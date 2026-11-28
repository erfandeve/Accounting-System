<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * پرداخت به کارگاه — بدهیِ ما به هر کارگاه (اجرت + طلای اضافه) یکجا جمع می‌شود
 * و از همین‌جا با همان روش‌های پرداختِ مشتری‌های معمولی تسویه می‌شود.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('workshop_payments')) {
            return;
        }
        Schema::create('workshop_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workshop_name_id')->constrained()->cascadeOnDelete();
            $table->string('method', 32);                     // کش | حساب به حساب | پرداختنی جاری | مشتری به همکار
            $table->decimal('amount', 20, 4)->default(0);      // مبلغِ ریالیِ پرداختی
            $table->decimal('gold_weight', 20, 4)->default(0); // طلای پرداختی (گرم)
            $table->unsignedBigInteger('bank_account_id')->nullable();
            $table->unsignedBigInteger('partner_id')->nullable(); // «مشتری به همکار»
            $table->json('bank')->nullable();                  // اطلاعاتِ کارت/حساب برای پرداختنی جاری
            $table->unsignedBigInteger('current_payment_id')->nullable();
            $table->timestamp('date')->nullable();
            $table->timestamps();
            $table->index('workshop_name_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('workshop_payments');
    }
};
