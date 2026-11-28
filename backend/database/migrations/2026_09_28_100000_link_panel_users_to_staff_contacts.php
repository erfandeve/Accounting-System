<?php

use App\Modules\Identity\Models\User;
use App\Modules\Identity\Services\StaffProfile;
use Illuminate\Database\Migrations\Migration;

/**
 * پرسنلی که تا امروز فقط حسابِ ورود داشتند، کارتِ خودشان را در صفحه‌ی «پرسنل»
 * هم می‌گیرند — تا در فهرستِ «این حساب مالِ کیست؟» بالای همکارها دیده شوند.
 *
 * برگشت ندارد: کارت‌ها ممکن است تا آن موقع دفترِ حساب پیدا کرده باشند و پاک‌کردنشان
 * داده از بین می‌برد.
 */
return new class extends Migration
{
    public function up(): void
    {
        User::all()->each(fn (User $user) => StaffProfile::sync($user));
    }

    public function down(): void
    {
        // عمداً خالی
    }
};
