<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * «پوز» به روش‌های دریافتِ پولِ کارگاه اضافه شد (بیعانه و تسویه‌ی نهایی).
 *
 * پولِ پوز مثلِ همیشه تا نیمه‌شبِ همان روز روی حساب نمی‌نشیند، پس علاوه بر
 * دستگاه، لحظه‌ی نشستنش هم ذخیره می‌شود — دقیقاً همان قاعده‌ای که ریزمعامله‌های
 * پوزی دارند.
 */
return new class extends Migration
{
    private const COLUMNS = [
        'deposit_pos_device_id', 'deposit_pos_settles_at',
        'final_pos_device_id', 'final_pos_settles_at',
    ];

    public function up(): void
    {
        if (! Schema::hasTable('workshops') || Schema::hasColumn('workshops', 'deposit_pos_device_id')) {
            return;
        }

        Schema::table('workshops', function (Blueprint $table) {
            $table->foreignId('deposit_pos_device_id')->nullable()->constrained('pos_devices')->nullOnDelete();
            $table->timestamp('deposit_pos_settles_at')->nullable();
            $table->foreignId('final_pos_device_id')->nullable()->constrained('pos_devices')->nullOnDelete();
            $table->timestamp('final_pos_settles_at')->nullable();
        });
    }

    public function down(): void
    {
        if (! Schema::hasColumn('workshops', 'deposit_pos_device_id')) {
            return;
        }

        Schema::table('workshops', function (Blueprint $table) {
            $table->dropConstrainedForeignId('deposit_pos_device_id');
            $table->dropConstrainedForeignId('final_pos_device_id');
            $table->dropColumn(['deposit_pos_settles_at', 'final_pos_settles_at']);
        });
    }
};
