<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * فایل‌های پیوست (عکسِ فیش، رسید، کالا).
 *
 * پیش از این، عکس‌ها به‌صورت base64 داخلِ خودِ ردیف‌ها ذخیره می‌شدند و یک ردیفِ
 * تسویه تا ۳ مگابایت می‌شد؛ هر گزارشی که Settlement::all() می‌زد همه‌ی آن‌ها را
 * به رم می‌آورد. حالا فایل روی فضای ابری می‌نشیند و در ردیف فقط آدرسش می‌ماند.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('attachments', function (Blueprint $table) {
            $table->uuid('id')->primary();

            // آدرسِ عمومیِ فایل با این توکن غیرقابل‌حدس می‌شود؛ تگِ <img> نمی‌تواند
            // هدرِ Authorization بفرستد، پس دسترسی با «دانستنِ لینک» کنترل می‌شود.
            $table->string('token', 43)->unique();

            $table->string('disk', 32);
            $table->string('path');
            $table->string('mime', 64);
            $table->unsignedBigInteger('size');
            $table->string('original_name')->nullable();

            // اثرِ انگشتِ محتوا: آپلودِ دوباره‌ی همان فایل، فایلِ تازه نمی‌سازد
            $table->char('checksum', 64)->unique();

            $table->foreignId('uploaded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('attachments');
    }
};
