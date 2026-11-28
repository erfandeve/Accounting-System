<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * روش‌های پرداختِ بیعانه و تسویه‌ی نهاییِ کارگاه — همان روش‌های بقیه‌ی سایت:
 *   کش | حساب به حساب | پرداختنی جاری | مشتری به همکار
 * (تا حالا فقط نقد/حساب بود و جای ثبتِ کامل نداشت)
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('workshops') || Schema::hasColumn('workshops', 'deposit_method')) {
            return;
        }
        Schema::table('workshops', function (Blueprint $table) {
            $table->string('deposit_method', 32)->nullable()->after('deposit_account_id');
            $table->unsignedBigInteger('deposit_partner_id')->nullable()->after('deposit_method');
            $table->json('deposit_bank')->nullable()->after('deposit_partner_id');
            $table->unsignedBigInteger('deposit_current_payment_id')->nullable()->after('deposit_bank');

            $table->string('final_method', 32)->nullable();
            $table->unsignedBigInteger('final_partner_id')->nullable();
            $table->json('final_bank')->nullable();
            $table->unsignedBigInteger('final_current_payment_id')->nullable();
        });
    }

    public function down(): void
    {
        if (Schema::hasColumn('workshops', 'deposit_method')) {
            Schema::table('workshops', function (Blueprint $table) {
                $table->dropColumn([
                    'deposit_method', 'deposit_partner_id', 'deposit_bank', 'deposit_current_payment_id',
                    'final_method', 'final_partner_id', 'final_bank', 'final_current_payment_id',
                ]);
            });
        }
    }
};
