<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * تسویه‌ها تا امروز فقط به مخاطب وصل بودند، نه به فاکتور. برای اینکه روی خودِ
 * فاکتور بنویسیم «با چه روشی پرداخت شد» — مثلاً «مشتری به همکار: فلانی» —
 * باید بدانیم کدام تسویه مالِ کدام فاکتور بوده است.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('settlements') || Schema::hasColumn('settlements', 'invoice_group')) {
            return;
        }

        Schema::table('settlements', function (Blueprint $table) {
            $table->string('invoice_group')->nullable()->after('scope');
            $table->index('invoice_group');
        });
    }

    public function down(): void
    {
        if (! Schema::hasColumn('settlements', 'invoice_group')) {
            return;
        }

        Schema::table('settlements', function (Blueprint $table) {
            $table->dropIndex(['invoice_group']);
            $table->dropColumn('invoice_group');
        });
    }
};
