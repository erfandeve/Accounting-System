<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** توضیحاتِ پرداختِ فاکتور — همان چیزی که موقعِ پرداخت نوشته می‌شود و روی فاکتور می‌ماند. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('settlements', function (Blueprint $table) {
            $table->string('note', 1000)->nullable()->after('allocations');
        });
    }

    public function down(): void
    {
        Schema::table('settlements', function (Blueprint $table) {
            $table->dropColumn('note');
        });
    }
};
