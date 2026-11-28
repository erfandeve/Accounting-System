<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * «چه‌قدر از درآمد را خودِ انباشتِ ماهانه ساخته است؟»
 *
 * درآمدِ یک سرمایه دو سرچشمه دارد:
 *   ۱) سودِ ماهانه که accrue هر ماه اضافه می‌کند
 *   ۲) دست‌کاری‌های دستی: برداشتِ درآمد، افزودن به سپرده، و تعدیلِ روزهای
 *      افزودن/برداشت/تبدیل
 *
 * تا امروز این دو از هم جدا نبودند، برای همین با ویرایشِ تاریخِ شروع (یا
 * مقدار) نمی‌شد سودِ ماه‌های گذشته را از نو حساب کرد — و درآمد همان می‌ماند
 * که بود. این ستون فقط سرچشمه‌ی اول را نگه می‌دارد تا بشود آن را دور ریخت و
 * دوباره ساخت، بی‌آنکه برداشت‌ها و تعدیل‌ها از بین بروند.
 *
 * فقط ستون اضافه می‌شود؛ هیچ ردیفی حذف یا جابه‌جا نمی‌شود.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('investments', function (Blueprint $table) {
            $table->decimal('accrued_income', 20, 4)->default(0)->after('income');
        });

        /*
         | پر کردنِ ردیف‌های موجود از روی بایگانی.
         |
         | ردیف‌های «سود ماهانه» که خودِ accrue نوشته، در meta کلیدِ
         | pending_folded دارند؛ ردیف‌های هم‌نامی که عملیات‌ها می‌نویسند
         | (سودِ ماه‌های گذشته برای پولِ تاریخ‌گذشته) ندارند و عمداً کنار
         | گذاشته می‌شوند — آن‌ها جزوِ دست‌کاری‌ها می‌مانند و دست نمی‌خورند.
         */
        DB::statement("
            update investments i
            left join (
                select investment_id, sum(cast(json_extract(meta, '$.amount') as decimal(20,6))) as acc
                from investment_logs
                where type = 'accrual' and json_contains_path(meta, 'one', '$.pending_folded')
                group by investment_id
            ) s on s.investment_id = i.id
            set i.accrued_income = coalesce(s.acc, 0)
        ");
    }

    public function down(): void
    {
        Schema::table('investments', function (Blueprint $table) {
            $table->dropColumn('accrued_income');
        });
    }
};
