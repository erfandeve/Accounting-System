<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** کارگاه: کنارِ «نوع» (مثلاً طلا)، «مدل» هم ثبت می‌شود (مثلاً نو، آبشده…). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('workshops', function (Blueprint $table) {
            $table->string('gold_model')->nullable()->after('gold_type');
        });
    }

    public function down(): void
    {
        Schema::table('workshops', function (Blueprint $table) {
            $table->dropColumn('gold_model');
        });
    }
};
