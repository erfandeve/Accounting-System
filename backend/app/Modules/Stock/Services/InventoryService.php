<?php

namespace App\Modules\Stock\Services;

use App\Modules\Catalog\Models\Product;
use App\Modules\Catalog\Support\GoldSink;
use App\Modules\Investing\Services\InvestmentOpService;
use App\Modules\Investing\Services\InvestmentService;
use App\Modules\Shared\Support\DerivedCache;
use App\Modules\Shared\Support\ProductType;
use App\Modules\Stock\Models\InventoryAdjustment;
use Illuminate\Support\Facades\DB;

/**
 * موجودی = سپرده‌ها + ریزمعاملاتِ قطعی + پرداختِ طلاییِ کارگاه و آزمایشگاه + تعدیل‌ها.
 *
 * جمع‌زدن در خودِ دیتابیس انجام می‌شود، نه در PHP. پیش از این هر بار
 * Transaction::all() صدا زده می‌شد و همه‌ی ردیف‌ها به‌صورت مدلِ Eloquent به رم
 * می‌آمدند؛ هر مدل حدود ۵ کیلوبایت است، یعنی با ۱۱۰ هزار ردیفِ یک سال، ۵۵۰
 * مگابایت — چند برابرِ سقفِ حافظه‌ی PHP. حالا هر کوئری یک ردیف به‌ازای هر محصول
 * برمی‌گرداند و مصرفِ حافظه با تعدادِ ریزمعاملات رشد نمی‌کند.
 */
class InventoryService
{
    /** انواعِ پایه‌ای که «پول نقد» به حساب می‌آیند */
    private const CASH_BASE_TYPES = ['cash'];

    public static function cashProductId(): ?int
    {
        $id = Product::whereIn('base_type', self::cashBaseTypes())->min('id');

        return $id !== null ? (int) $id : null;
    }

    /**
     * @return array<int, float> نگاشت product_id => quantity
     */
    public static function compute(): array
    {
        return DerivedCache::remember('inventory', self::calculate(...));
    }

    /**
     * همان موجودی، ولی هر طلا به نامِ خودش — نو، مستعمل، شکسته، شمش…
     *
     * جمع‌شدنِ طلاها روی «آبشده» برای حسابِ جنسیِ بازار و موجودیِ کلِ مغازه
     * است: طلا طلاست و با هم آب می‌شود. ولی در گزارش‌ها نوعِ جنس خودش موضوع
     * است — «۴۰۰ گرم مستعمل گرفتم» باید در ردیفِ مستعمل دیده شود، نه آبشده.
     *
     * @return array<int, float> نگاشت product_id => quantity
     */
    public static function computeByProduct(): array
    {
        return DerivedCache::remember('inventory_by_product', fn () => self::calculate(merged: false));
    }

    /** @return array<int, float> */
    private static function calculate(bool $merged = true): array
    {
        $inventory = [];
        // در حالتِ merged همه‌ی طلاها روی «آبشده» می‌نشینند؛ بقیه‌ی کالاها هرکدام جدا
        $add = function (?int $productId, float $quantity) use (&$inventory, $merged) {
            $productId = $merged ? GoldSink::map($productId) : $productId;
            if ($productId !== null) {
                $inventory[$productId] = ($inventory[$productId] ?? 0) + $quantity;
            }
        };

        foreach (self::sources() as $rows) {
            foreach ($rows as $row) {
                $add((int) $row->product_id, (float) $row->qty);
            }
        }

        // اثرِ ریالیِ خرید و فروش روی صندوق — یک عدد، روی محصولِ «ریالی» می‌نشیند
        $add(self::cashProductId(), self::cashMovement());

        return $inventory;
    }

    public static function tomanBalance(): float
    {
        $cashId = self::cashProductId();
        if ($cashId === null) {
            return 0.0;
        }

        return self::compute()[$cashId] ?? 0.0;
    }

    /**
     * تعدیلِ دستیِ موجودیِ یک محصول — راهِ رسمیِ ماژول‌های دیگر برای دست‌بردن در
     * موجودی، تا جدولِ inventory_adjustments بیرون از این ماژول شناخته نشود.
     * delta مثبت یعنی به موجودی اضافه می‌شود.
     */
    public static function adjust(?int $productId, float $delta, string $reason): void
    {
        if ($productId === null || abs($delta) < 1e-9) {
            return;
        }

        InventoryAdjustment::create([
            'product_id' => $productId,
            'delta' => $delta,
            'reason' => $reason,
        ]);
    }

    /**
     * همه‌ی منابعِ جابه‌جاییِ کالا، هرکدام یک ردیف به‌ازای هر محصول.
     *
     * @return array<int, \Illuminate\Support\Collection>
     */
    private static function sources(): array
    {
        return [
            self::deposits(),
            self::marketMovement(),
            self::dashboardMovement(),
            self::partnerGoldPayments('workshop_payments'),
            self::partnerGoldPayments('lab_payments'),
            self::adjustments(),
        ];
    }

    /** سپرده‌های اولیه‌ی انبار */
    private static function deposits()
    {
        return DB::table('inventory_deposits')
            ->selectRaw('product_id, sum(quantity) as qty')
            ->whereNotNull('product_id')
            ->groupBy('product_id')
            ->get();
    }

    /**
     * بازار: فقط دریافت/پرداختِ قطعی روی موجودی اثر دارند؛ خرید و فروشِ بازار
     * جابه‌جاییِ کالای مغازه نیستند. پیش‌نویسِ بازار هنوز اتفاق نیفتاده، پس
     * «بازگشت به پیش‌نویس» اثرِ کالا را هم برمی‌دارد.
     */
    private static function marketMovement()
    {
        return DB::table('transactions')
            ->selectRaw('product_id, sum(case when mode = ? then quantity else -quantity end) as qty', [
                ProductType::MODE_RECEIVE,
            ])
            ->where('scope', 'market')
            ->where('status', 'paid')
            ->whereNotNull('product_id')
            ->whereIn('mode', [ProductType::MODE_RECEIVE, ProductType::MODE_PAY])
            ->groupBy('product_id')
            ->get();
    }

    /**
     * داشبورد: هر چهار حالت روی موجودی اثر دارند.
     *   دریافت/خرید → کالا وارد مغازه می‌شود   |   پرداخت/فروش → خارج می‌شود
     */
    private static function dashboardMovement()
    {
        return self::dashboardQuery()
            ->selectRaw('product_id, sum(case when mode in (?, ?) then quantity else -quantity end) as qty', [
                ProductType::MODE_RECEIVE, ProductType::MODE_BUY,
            ])
            ->whereNotNull('product_id')
            ->groupBy('product_id')
            ->get();
    }

    /**
     * اثرِ ریالیِ خرید و فروشِ داشبورد روی صندوق:
     *   خرید → پول از صندوق می‌رود   |   فروش → پول به صندوق می‌آید
     *
     * پولِ دستگاهِ پوز تا نیمه‌شبِ همان روز روی صندوق نمی‌نشیند، پس آن ردیف‌ها
     * فعلاً کنار گذاشته می‌شوند (کالایشان قبلاً جابه‌جا شده است).
     */
    private static function cashMovement(): float
    {
        $sum = self::dashboardQuery()
            ->whereIn('mode', [ProductType::MODE_BUY, ProductType::MODE_SELL])
            ->where(function ($q) {
                $q->whereNull('pos_device_id')
                    ->orWhereNull('pos_settles_at')
                    ->orWhere('pos_settles_at', '<=', now());
            })
            ->selectRaw('sum(case when mode = ? then amount else -amount end) as total', [ProductType::MODE_SELL])
            ->value('total');

        return (float) $sum;
    }

    /**
     * ردیف‌های قطعیِ داشبورد.
     *
     * سرمایه‌گذاری روی موجودیِ مغازه اثر ندارد:
     *   «سرمایه‌گذاری»        → اثرِ ریالی، فقط روی حسابِ مخاطب
     *   «سرمایه‌گذاری-معامله» → معامله‌ی متناظر، فقط برای ثبت در فهرستِ معاملات
     */
    private static function dashboardQuery()
    {
        return DB::table('transactions')
            ->where('status', 'paid')
            ->where(fn ($q) => $q->whereNull('scope')->orWhere('scope', '!=', 'market'))
            ->where(fn ($q) => $q->whereNull('payment_kind')->orWhereNotIn('payment_kind', [
                InvestmentService::PAYMENT_KIND,
                InvestmentOpService::MIRROR,
            ]));
    }

    /**
     * «پرداخت طلایی» به کارگاه یا آزمایشگاه: طلا از مغازه بیرون می‌رود،
     * پس از موجودیِ همان نوع کم می‌شود.
     */
    private static function partnerGoldPayments(string $table)
    {
        return DB::table($table)
            ->selectRaw('product_id, -sum(gold_weight) as qty')
            ->whereNotNull('product_id')
            ->groupBy('product_id')
            ->get();
    }

    private static function adjustments()
    {
        return DB::table('inventory_adjustments')
            ->selectRaw('product_id, sum(delta) as qty')
            ->whereNotNull('product_id')
            ->groupBy('product_id')
            ->get();
    }

    /** @return array<int, string> */
    private static function cashBaseTypes(): array
    {
        $types = [];
        foreach (array_keys(ProductType::BASE_TYPES) as $baseType) {
            if (ProductType::isCash($baseType)) {
                $types[] = $baseType;
            }
        }

        return $types ?: self::CASH_BASE_TYPES;
    }
}
