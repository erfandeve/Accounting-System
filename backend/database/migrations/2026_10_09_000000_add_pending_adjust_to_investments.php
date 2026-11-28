<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * «تعدیلِ معلق» — سهمِ روزهایی از ماهِ جاری که یک پول هنوز در سرمایه نبوده.
 *
 * سودِ ماه سرِ ماه روی کلِ مقدار حساب می‌شود، پس این سهم باید از آن کم شود؛
 * ولی سودِ امروز نیست و نباید حالا روی «درآمد» بنشیند — وگرنه کاربر درآمدِ
 * منفیِ بی‌معنی می‌بیند. اینجا کنار گذاشته می‌شود و سرِ همان ماه، همراهِ سودش،
 * به درآمد اضافه می‌شود.
 *
 * درآمدِ منفی از این به بعد فقط یک معنا دارد: بیشتر از سودِ موجود برداشت شده.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('investments', function (Blueprint $table) {
            $table->decimal('pending_adjust', 20, 4)->default(0)->after('income');
        });
    }

    public function down(): void
    {
        Schema::table('investments', function (Blueprint $table) {
            $table->dropColumn('pending_adjust');
        });
    }
};
