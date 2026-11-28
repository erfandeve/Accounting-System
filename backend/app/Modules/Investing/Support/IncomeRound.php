<?php

namespace App\Modules\Investing\Support;

use App\Modules\Shared\Support\ProductType;

/**
 * گِردکردنِ درآمدِ سرمایه‌گذاری — واقعی، نه فقط نمایشی.
 *
 * درآمدی که به مشتری پرداخت می‌شود عددِ رند است، پس همان عددِ رند هم باید در
 * دیتابیس بنشیند. پیش از این فقط پنل عددِ گردشده را *نشان* می‌داد و رقمِ
 * ذخیره‌شده خرده داشت؛ نتیجه‌اش این بود که «همه»ی درآمد، چند هزار ریال بیشتر
 * از موجودی برمی‌داشت و درآمد منفیِ کوچک می‌ماند.
 *
 *   ریالی  → رو به بالا تا پنج رقمِ آخر صفر شود (۱۵٬۲۶۹٬۴۵۰ → ۱۵٬۳۰۰٬۰۰۰)
 *   کالایی → رو به بالا تا سه رقمِ اعشار (طلای آبشده: ۳٫۴۸۳۳۳ → ۳٫۴۸۴ گرم)
 *
 * «رو به بالا» روی عددِ علامت‌دار است، پس برای منفی هم همان قاعده است و به
 * سمتِ صفر جمع می‌شود: ‎−۱۲٬۷۰۰ می‌شود صفر و ‎−۱٬۹۱۶٬۶۶۶ می‌شود ‎−۱٬۹۰۰٬۰۰۰.
 * یعنی خرده‌ی گِردکردن هیچ‌وقت به‌عنوانِ بدهی روی دستِ مشتری نمی‌ماند؛ عددِ
 * رندشده خودش عددِ درست است و حسابِ قبلی دوباره باز نمی‌شود.
 */
class IncomeRound
{
    /** پله‌ی گِردکردنِ مبلغِ ریالی — پنج رقمِ آخر صفر */
    public const RIAL_STEP = 100000;

    /** رقم‌های اعشارِ سودِ کالایی (گرم، عدد) */
    public const GOODS_DECIMALS = 3;

    public static function apply(?string $baseType, float $income): float
    {
        if (ProductType::isCash($baseType)) {
            return self::zeroSafe(ceil(self::clean($income / self::RIAL_STEP)) * self::RIAL_STEP);
        }

        $factor = 10 ** self::GOODS_DECIMALS;

        return self::zeroSafe(ceil(self::clean($income * $factor)) / $factor);
    }

    /** صفرِ منفیِ ممیزِ شناور («‎−۰») در پنل زشت دیده می‌شود */
    private static function zeroSafe(float $v): float
    {
        return $v == 0.0 ? 0.0 : $v;
    }

    /**
     * خرده‌ی شناورِ بی‌معنی را پاک می‌کند تا ceil آن را یک پله بالا نبرد:
     * ۳٫۵ گرم در ممیزِ شناور ممکن است ۳۵۰۰٫۰۰۰۰۰۰۰۰۰۰۰۱ شود و بدونِ این،
     * ۳٫۵۰۱ گرم از آب درمی‌آمد.
     */
    private static function clean(float $v): float
    {
        return round($v, 6);
    }
}
