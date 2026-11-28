<?php

namespace App\Modules\Catalog\Support;

use App\Modules\Catalog\Models\Product;
use App\Modules\Shared\Support\ProductType;

/**
 * همه‌ی طلاها یک کاسه‌اند: «طلای آبشده».
 *
 * نو، مستعمل، شکسته، متفرقه، پارسیان، شمش و تعمیرات هرکدام جدا ثبت می‌شوند، اما
 * اثرشان روی موجودی، گزارش‌ها و حسابِ جنسیِ بازار روی «آبشده» می‌نشیند — مثبت یا
 * منفی. ارز، ریالی، سکه، نقره و زعفران هرکدام مستقل می‌مانند.
 *
 * مقدارها همان‌طور که هستند جمع می‌شوند (تبدیلِ عیار انجام نمی‌شود).
 */
class GoldSink
{
    /** @var array<int|string, int|null>|null نگاشتِ محصول → محصولِ مقصد */
    private static ?array $map = null;

    /** شناسه‌ی محصولِ «طلای آبشده» (اگر تعریف شده باشد) */
    public static function id(): ?int
    {
        $id = Product::where('base_type', 'melted_gold')->min('id');

        return $id !== null ? (int) $id : null;
    }

    /** شناسه‌ی محصول را به مقصدش تبدیل می‌کند؛ غیرطلاها دست‌نخورده برمی‌گردند. */
    public static function map(int|string|null $productId): ?int
    {
        if ($productId === null || $productId === '') {
            return null;
        }
        self::$map ??= self::build();

        return self::$map[(int) $productId] ?? (int) $productId;
    }

    /** یک‌بار برای هر درخواست ساخته می‌شود؛ حافظه‌اش ناچیز است. */
    private static function build(): array
    {
        $sink = self::id();
        if ($sink === null) {
            return [];
        }
        $map = [];
        foreach (Product::query()->get(['id', 'base_type']) as $p) {
            if (ProductType::isGold($p->base_type)) {
                $map[(int) $p->id] = $sink;
            }
        }

        return $map;
    }

    /** برای تست‌ها و کارهای طولانی: نگاشت دوباره ساخته شود */
    public static function forget(): void
    {
        self::$map = null;
    }
}
