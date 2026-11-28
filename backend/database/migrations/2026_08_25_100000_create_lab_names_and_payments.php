<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * آزمایشگاه‌ها — دقیقاً مثلِ کارگاه‌ها:
 *   lab_names    → نامِ آزمایشگاه‌هایی که کار به آن‌ها سپرده می‌شود
 *   lab_payments → پرداختِ بدهیِ ما به هر آزمایشگاه (طلایی یا ریالی)
 * و در جدولِ labs: آزمایشگاهِ مربوطه + تخمینِ کسریِ نگین.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('lab_names')) {
            Schema::create('lab_names', function (Blueprint $table) {
                $table->id();
                $table->string('name');
                $table->string('phone', 32)->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('lab_payments')) {
            Schema::create('lab_payments', function (Blueprint $table) {
                $table->id();
                $table->foreignId('lab_name_id')->constrained()->cascadeOnDelete();
                $table->string('method', 32);                      // کش | حساب به حساب | پرداختنی جاری | مشتری به همکار | طلا
                $table->decimal('amount', 20, 4)->default(0);       // مبلغِ ریالیِ پرداختی
                $table->decimal('gold_weight', 20, 4)->default(0);  // طلای پرداختی (گرم)
                $table->unsignedBigInteger('product_id')->nullable(); // «پرداخت طلایی»: از موجودیِ همین محصول کم می‌شود
                $table->unsignedBigInteger('bank_account_id')->nullable();
                $table->unsignedBigInteger('partner_id')->nullable();
                $table->json('bank')->nullable();
                $table->unsignedBigInteger('current_payment_id')->nullable();
                $table->timestamp('date')->nullable();
                $table->timestamps();
                $table->index('lab_name_id');
                $table->index('product_id');
            });
        }

        if (Schema::hasTable('labs') && ! Schema::hasColumn('labs', 'lab_name_id')) {
            Schema::table('labs', function (Blueprint $table) {
                $table->unsignedBigInteger('lab_name_id')->nullable()->after('status');
                $table->string('lab_name')->nullable()->after('lab_name_id');
                $table->decimal('stone_deficit', 20, 4)->nullable()->after('lab_name'); // تخمینِ کسریِ نگین (گرم)
                $table->index('lab_name_id');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('lab_payments');
        Schema::dropIfExists('lab_names');
        if (Schema::hasColumn('labs', 'lab_name_id')) {
            Schema::table('labs', function (Blueprint $table) {
                $table->dropIndex(['lab_name_id']);
                $table->dropColumn(['lab_name_id', 'lab_name', 'stone_deficit']);
            });
        }
    }
};
