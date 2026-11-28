<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * گزارشِ فعالیت‌ها (Audit Log) — فقط افزودنی است: نه ویرایش می‌شود نه حذف.
 *
 * نامِ کاربر و نقشش «عکسِ لحظه‌ای» ذخیره می‌شوند تا با حذفِ کاربر، سابقه‌ی
 * کارهایش از بین نرود. before/after فقط فیلدهای تغییرکرده را نگه می‌دارند.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('audit_logs')) {
            return;
        }
        Schema::create('audit_logs', function (Blueprint $table) {
            $table->id();

            // چه کسی — عکسِ لحظه‌ای، تا حذفِ کاربر سابقه را پاک نکند
            $table->unsignedBigInteger('user_id')->nullable();
            $table->string('user_name', 120)->nullable();
            $table->string('user_role', 32)->nullable();

            // چه کاری
            $table->string('action', 40);              // created | updated | deleted | login | settle | …
            $table->string('entity_type', 60)->nullable(); // Transaction، Workshop، …
            $table->string('entity_id', 64)->nullable();
            $table->string('summary', 255)->nullable();    // شرحِ خوانا برای فهرست

            // چه تغییری — فقط فیلدهای عوض‌شده
            $table->json('before')->nullable();
            $table->json('after')->nullable();
            $table->json('context')->nullable();       // مخاطب، فاکتور، مبلغ… برای جست‌وجو

            // از کجا
            $table->string('ip', 45)->nullable();
            $table->string('user_agent', 255)->nullable();
            $table->string('method', 10)->nullable();
            $table->string('route', 160)->nullable();

            $table->timestamp('created_at')->useCurrent();

            $table->index('user_id');
            $table->index('action');
            $table->index('created_at');
            $table->index(['entity_type', 'entity_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('audit_logs');
    }
};
