<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * بخشِ «پرسنل» و صاحبِ حساب‌ها.
 *
 * پرسنل همان مخاطبِ بازار است با یک نشانه: دفترش دقیقاً مثلِ همکار کار می‌کند
 * (دریافت/پرداخت، حواله، مانده به تفکیکِ کالا)، فقط در صفحه‌ی خودش نشان داده
 * می‌شود. این‌طور هیچ بخشی از منطقِ پولِ بازار دوباره نوشته نمی‌شود.
 *
 * حسابِ بانکی هم حالا می‌تواند صاحب داشته باشد (همکار یا پرسنل) — مثلِ پوز که از
 * قبل داشت. پولی که از حسابِ یک نفر رد شده، در دفترِ همان نفر دیده می‌شود.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('contacts') && ! Schema::hasColumn('contacts', 'is_staff')) {
            Schema::table('contacts', function (Blueprint $table) {
                $table->boolean('is_staff')->default(false)->after('scope');
            });
        }

        if (Schema::hasTable('bank_accounts') && ! Schema::hasColumn('bank_accounts', 'contact_id')) {
            Schema::table('bank_accounts', function (Blueprint $table) {
                $table->foreignId('contact_id')->nullable()->after('holder_name')->constrained('contacts')->nullOnDelete();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('bank_accounts', 'contact_id')) {
            Schema::table('bank_accounts', function (Blueprint $table) {
                $table->dropConstrainedForeignId('contact_id');
            });
        }
        if (Schema::hasColumn('contacts', 'is_staff')) {
            Schema::table('contacts', function (Blueprint $table) {
                $table->dropColumn('is_staff');
            });
        }
    }
};
