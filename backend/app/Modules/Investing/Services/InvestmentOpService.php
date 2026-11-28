<?php

namespace App\Modules\Investing\Services;

use App\Modules\Catalog\Models\Product;
use App\Modules\Contacts\Models\Contact;
use App\Modules\Investing\Models\Investment;
use App\Modules\Investing\Models\InvestmentLog;
use App\Modules\Investing\Models\InvestmentOp;
use App\Modules\Investing\Support\IncomeRound;
use App\Modules\Shared\Support\ProductType;
use App\Modules\Stock\Models\InventoryAdjustment;
use App\Modules\Trading\Models\Transaction;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;


/**
 * چرخه‌ی عملیاتِ سرمایه‌گذاری — دقیقاً مثلِ ریزمعامله:
 *
 *   ثبت  → فقط یک ریزمعامله‌ی «پیش‌نویس» روی حسابِ مشتری می‌نشیند (اثرِ ریالی).
 *           هنوز سرمایه‌ای ساخته نمی‌شود و موجودی هم دست نمی‌خورد.
 *   پرداخت (تسویه‌ی همان ریزمعامله) → «مادی می‌شود»: سرمایه ساخته/به‌روز می‌شود،
 *           موجودی جابه‌جا و رویداد در بایگانی ثبت می‌شود.
 *   بازگشت به پیش‌نویس → همه‌ی آن اثرات دقیقاً برمی‌گردد.
 */
class InvestmentOpService
{
    private const CASH = 'cash';
    /** نوعِ ویژه‌ی «معامله‌ی متناظرِ سرمایه‌گذاری» — فقط ثبت، بدونِ اثر روی موجودی */
    public const MIRROR = 'سرمایه‌گذاری-معامله';

    /**
     * «ثبتِ سرمایه‌گذاریِ پیشین» — سرمایه‌ای که از قبل نزدِ ما بوده و حالا فقط
     * در سامانه ثبتش می‌کنیم.
     *
     * پولش را مشتری قبلاً داده و معامله‌اش هم قبلاً انجام شده، پس امروز نه
     * چیزی روی حسابِ او می‌نشیند و نه خرید و فروشی ثبت می‌شود. در نتیجه
     * مرحله‌ی پیش‌نویس/پرداخت ندارد و همان لحظه‌ی ثبت قطعی می‌شود.
     */
    public static function isLegacyAdd(InvestmentOp $op): bool
    {
        return $op->op === 'add' && ! empty($op->params['isLegacy']);
    }

    /**
     * عملیاتِ «پیشین» — افزودن، برداشت یا برداشتِ درآمدی که پیش از این سامانه
     * انجام شده و حالا فقط ثبت می‌شود.
     *
     * پولش قبلاً رد و بدل شده، پس نه روی حسابِ مشتری چیزی می‌نشیند، نه معامله‌ی
     * متناظری ثبت می‌شود و نه روشِ پرداختی لازم است؛ همان لحظه‌ی ثبت قطعی است.
     * فقط خودِ سرمایه (مقدار یا درآمد) عوض می‌شود.
     */
    public static function isLegacy(InvestmentOp $op): bool
    {
        return in_array($op->op, ['add', 'withdraw', 'income'], true) && ! empty($op->params['isLegacy']);
    }

    /**
     * چیزی که به مشتری پرداخت شده «کالا» است یا «پول»؟ اگر کالا باشد شناسه‌اش
     * برمی‌گردد و اگر پول باشد null.
     *
     * پولِ نقد دو شکل دارد: مقدارِ ویژه‌ی cash، و محصولِ ریالیِ فهرستِ کالاها که
     * کاربر می‌تواند از همان فهرست انتخابش کند. هر دو یک معنا دارند و باید روی
     * حسابِ مشتری بنشینند؛ اگر محصولِ ریالی «کالا» حساب شود، برداشتِ نقدی هیچ
     * اثری روی حساب نمی‌گذارد و فاکتور صفر می‌شود — یعنی پولی که به مشتری
     * داده‌ایم هیچ‌جا ثبت نمی‌ماند.
     */
    public static function paidGoodsId(array $params): ?int
    {
        $raw = $params['paidProduct'] ?? null;
        if (empty($raw) || $raw === self::CASH) {
            return null;
        }

        $product = Product::find($raw);

        return ($product && ! ProductType::isCash($product->base_type)) ? (int) $product->id : null;
    }

    /**
     * اثرِ ریالیِ عملیات روی حسابِ مشتری — در همان لحظه‌ی ثبت (پیش‌نویس) ساخته می‌شود.
     *   افزودن به سرمایه (نقدی) → پول از مشتری می‌گیریم  → حساب +
     *   برداشت / برداشتِ درآمد (نقدی) → پول به مشتری می‌دهیم → حساب −
     * تبدیل و دریافتِ کالا اثرِ ریالی ندارند و null برمی‌گردانند.
     */
    public static function draftAccountEffect(InvestmentOp $op): ?Transaction
    {
        $p = $op->params ?? [];
        $mode = null;
        $amount = 0.0;
        $label = '';

        if ($op->op === 'add') {
            // سرمایه‌ی پیشین: پولش قبلاً داده شده، پس چیزی به حسابِ مشتری اضافه نمی‌شود
            if (self::isLegacyAdd($op)) {
                return null;
            }
            $isCash = empty($p['receivedType']) || $p['receivedType'] === self::CASH;
            if (! $isCash) {
                return null;
            }
            $amount = (float) ($p['receivedRial'] ?? 0);
            if ($amount <= 0) {
                $amount = (float) ($p['receivedQuantity'] ?? 0);
            }
            $mode = ProductType::MODE_SELL;
            $label = 'سرمایه‌گذاری (ریالی)';
        } elseif ($op->op === 'withdraw' || ($op->op === 'income' && ($p['incomeOp'] ?? 'deposit') === 'withdraw')) {
            // برداشتِ پیشین: پولش همان وقت داده شده؛ امروز چیزی از حساب کم نمی‌شود
            if (self::isLegacy($op)) {
                return null;
            }
            if (self::paidGoodsId($p)) {
                return null; // با کالا پرداخت می‌شود، نه پول
            }
            $amount = (float) ($p['paidQuantity'] ?? 0);
            $mode = ProductType::MODE_BUY;
            $label = $op->op === 'withdraw' ? 'برداشت سرمایه (ریالی)' : 'برداشت درآمد (ریالی)';
        }

        if (! $mode || $amount <= 0) {
            return null;
        }

        return Transaction::create([
            'contact_id' => $op->contact_id,
            'scope' => 'dashboard',
            'mode' => $mode,
            'product_id' => null,
            'base_type' => 'cash',
            'product_name' => $label,
            'payment_kind' => 'سرمایه‌گذاری',
            'investment_id' => $op->investment_id,
            // بدونِ شناسه‌ی فاکتور، این خط در فاکتور دیده نمی‌شد: جمعِ فاکتور صفر
            // درمی‌آمد، پنجره‌ی تسویه چیزی برای تقسیم نداشت و روشِ پرداختی که
            // کاربر انتخاب کرده بود (مثلاً پرداختنی جاری) بی‌صدا دور ریخته می‌شد —
            // ولی خطْ «تسویه‌شده» علامت می‌خورد. یعنی پول از حساب کم می‌شد بی‌آنکه
            // جایی ثبت شود.
            'invoice_group' => $op->invoice_group,
            'invoice_name' => $op->invoice_name,
            'invoice_note' => $op->invoice_note,
            'values' => [],
            'amount' => $amount,
            'quantity' => 0,
            'settled_amount' => 0,
            // تاریخِ خودِ عملیات، نه امروز — این خط قلمِ همان فاکتور است
            'date' => self::opDate($op),
            'status' => 'draft',
        ]);
    }


    /**
     * ثبتِ «معامله‌ی متناظرِ» یک عملیاتِ سرمایه‌گذاری — فقط برای اینکه در فهرستِ
     * معاملاتِ مشتری دیده شود. عمداً:
     *   amount = 0  → روی «حساب» اثر ندارد (اثرِ ریالی جداگانه ثبت شده)
     *   payment_kind = MIRROR → از محاسبه‌ی موجودیِ مغازه کنار گذاشته می‌شود
     */
    private static function mirrorTrade(int $contactId, ?int $productId, string $mode, float $qty, ?string $invoiceGroup, ?string $invoiceName, float $rial = 0, ?string $date = null): ?int
    {
        if (! $productId || $qty <= 0) {
            return null;
        }
        $product = Product::find($productId);
        // سمتِ ریالی معامله‌ی کالا نیست؛ اثرش همان خطِ ریالیِ روی حساب است. اگر
        // اینجا هم ثبت می‌شد، فاکتور یک «خرید/فروشِ ریالی» تکراری نشان می‌داد.
        if (! $product || ProductType::isCash($product->base_type)) {
            return null;
        }

        return Transaction::create([
            'contact_id' => $contactId,
            'scope' => 'dashboard',
            'invoice_group' => $invoiceGroup,
            'invoice_name' => $invoiceName,
            'mode' => $mode,
            'product_id' => $product?->id,
            'base_type' => $product?->base_type,
            'product_name' => $product?->name ?? '',
            'payment_kind' => self::MIRROR,
            // amount صفر می‌ماند تا روی حسابِ مشتری اثر نگذارد؛ displayAmount فقط برای نمایش است
            'values' => ['quantity' => $qty, 'mirror' => true, 'displayAmount' => $rial],
            'amount' => 0,
            'quantity' => $qty,
            'settled_amount' => 0,
            // تاریخِ خودِ عملیات، نه امروز (قلمِ همان فاکتور است)
            'date' => $date,
            'status' => 'draft',   // همراهِ خودِ فاکتور پرداخت‌شده می‌شود
        ])->id;
    }

    /**
     * معامله‌های متناظرِ یک عملیات — همان لحظه‌ی ثبت (پیش‌نویس) ساخته می‌شوند تا
     * هم در «پیش‌نویس‌ها» و هم بعد از پرداخت در فاکتور دیده شوند.
     *   افزودن  → فروشِ کالای سرمایه‌گذاری‌شده (+ خریدِ کالای دریافتی اگر کالا بود)
     *   تبدیل   → خریدِ کالای قدیمی + فروشِ کالای جدید
     *   برداشت  → فروشِ کالایی که به مشتری داده شد
     */
    public static function draftMirrors(InvestmentOp $op): array
    {
        $p = $op->params ?? [];
        $c = $op->contact_id;
        $g = $op->invoice_group;
        $n = $op->invoice_name;
        $ids = [];
        $at = self::opDate($op);
        $put = function (?int $pid, string $mode, float $qty, float $rial = 0) use (&$ids, $c, $g, $n, $at) {
            $id = self::mirrorTrade($c, $pid, $mode, $qty, $g, $n, $rial, $at);
            if ($id) {
                $ids[] = $id;
            }
        };

        // عملیاتِ پیشین یک ثبتِ گذشته‌نگر است؛ خرید و فروشی امروز اتفاق
        // نیفتاده که در فهرستِ معاملاتِ مشتری بنشیند.
        if (self::isLegacy($op)) {
            return $ids;
        }

        if ($op->op === 'add') {
            $isCash = empty($p['receivedType']) || $p['receivedType'] === self::CASH;
            $capitalId = isset($p['capitalProduct']) ? (int) $p['capitalProduct'] : null;
            $rial = (float) ($p['receivedRial'] ?? 0);
            if ($rial <= 0 && $isCash) {
                $rial = (float) ($p['receivedQuantity'] ?? 0);
            }

            // اگر همان کالایی که گرفته‌ایم را سرمایه می‌کنیم (طلای مستعمل گرفته‌ایم و
            // طلای مستعمل سرمایه می‌شود)، معامله‌ای اتفاق نیفتاده — نه خریدی نه فروشی.
            // پس هیچ معامله‌ی متناظری ثبت نمی‌شود.
            $sameProduct = ! $isCash && $capitalId !== null && (int) $p['receivedType'] === $capitalId;
            if ($sameProduct) {
                return $ids;
            }

            // کالا به کالا: خریدِ کالای دریافتی و فروشِ کالای سرمایه، هر دو به همان ارزشِ ریالی.
            // (فقط ثبت می‌شوند؛ روی موجودیِ مغازه اثری ندارند.)
            $put($capitalId, ProductType::MODE_SELL, (float) ($p['amount'] ?? 0), $rial);
            if (! $isCash) {
                $put((int) $p['receivedType'], ProductType::MODE_BUY, (float) ($p['receivedQuantity'] ?? 0), $rial);
            }
        } elseif ($op->op === 'convert') {
            $rial = (float) ($p['rial'] ?? 0);
            $inv = Investment::find($op->investment_id);
            if ($inv) {
                $oldAmount = (float) $inv->amount;
                // فقط همان مقداری که تبدیل شده خرید می‌شود، نه کلِ سرمایه
                $fromAmount = (isset($p['fromAmount']) && $p['fromAmount'] !== null && $p['fromAmount'] !== '')
                    ? min((float) $p['fromAmount'], $oldAmount)
                    : $oldAmount;
                $put($inv->product_id, ProductType::MODE_BUY, $fromAmount, $rial ?: (float) $inv->received_rial);
            }
            $put(isset($p['productId']) ? (int) $p['productId'] : null, ProductType::MODE_SELL, (float) ($p['amount'] ?? 0), $rial);
        } elseif ($op->op === 'withdraw' || ($op->op === 'income' && ($p['incomeOp'] ?? 'deposit') === 'withdraw')) {
            // برداشت = ما آن کالا را از مشتری «می‌خریم» و بابتش پول می‌دهیم.
            // درآمد هم همین‌طور است: درآمدِ کالایی (گرم، عدد) را از او می‌خریم و
            // پولش را می‌دهیم — وگرنه فقط خطِ ریالی ثبت می‌شد و معلوم نبود بابتِ چه.
            $rial = (float) ($p['rial'] ?? 0);
            $inv = Investment::find($op->investment_id);
            if ($inv) {
                $qty = $op->op === 'withdraw'
                    ? (float) ($p['quantity'] ?? 0)
                    : (float) ($p['amount'] ?? 0);
                $put($inv->product_id, ProductType::MODE_BUY, $qty, $rial);
            }
            // اگر به‌جای پول با کالا پرداخت شد، آن کالا «فروش» ثبت می‌شود. پرداختِ
            // نقدی معامله‌ی متناظر ندارد؛ اثرش همان خطِ ریالیِ روی حساب است، وگرنه
            // دو معامله‌ی روبه‌روی هم ثبت می‌شد و جمعِ فاکتور صفر می‌ماند.
            $paid = self::paidGoodsId($p);
            if ($paid) {
                $put($paid, ProductType::MODE_SELL, (float) ($p['paidQuantity'] ?? 0), $rial);
            }
        } elseif ($op->op === 'income' && self::depositTarget($op, $p)) {
            /*
             | تبدیلِ درآمد به سرمایه‌ی محصولِ دیگر هم یک معامله است، دقیقاً مثلِ
             | «تبدیل»: درآمدِ کالاییِ این سرمایه را از مشتری می‌خریم و به‌جایش
             | کالای تازه‌ای می‌فروشیم که سرمایه‌ی جدیدش می‌شود. بی این دو خط،
             | تبدیل هیچ فاکتوری نداشت و در فهرستِ معاملاتِ مشتری دیده نمی‌شد.
             */
            $into = self::depositTarget($op, $p);
            $rial = (float) ($into['rial'] ?? 0);
            $inv = Investment::find($op->investment_id);
            if ($inv) {
                $put($inv->product_id, ProductType::MODE_BUY, (float) ($p['amount'] ?? 0), $rial);
            }
            $put((int) $into['product']->id, ProductType::MODE_SELL, (float) $into['amount'], $rial);
        }

        return $ids;
    }

    /**
     * مادی‌شدن پس از پرداخت: ساخت/به‌روزرسانیِ سرمایه + موجودی + بایگانی.
     *
     * ردیف قفل می‌شود و وضعیتش *داخلِ* قفل دوباره خوانده می‌شود: پنل بعد از هر
     * نوشتن چند درخواست هم‌زمان می‌فرستد و اگر دو تا از آن‌ها با هم به اینجا
     * برسند، بدونِ قفل هر دو یک سرمایه می‌ساختند — یعنی دو سرمایه‌ی تکراری که
     * reversalِ یکی‌شان بازنویسی می‌شد و دیگر با حذفِ فاکتور هم پاک نمی‌شد.
     */
    public static function materialize(InvestmentOp $op): void
    {
        DB::transaction(function () use ($op) {
            $locked = InvestmentOp::whereKey($op->getKey())->lockForUpdate()->first();
            if (! $locked || $locked->reversal) {
                return; // قبلاً مادی شده (یا همین الان توسط درخواستِ دیگری)
            }
            // سرمایه‌ی هدف ممکن است با برگشتِ فاکتورِ سازنده‌اش حذف و دوباره با
            // شناسه‌ی تازه ساخته شده باشد؛ اول پیوند درست می‌شود
            if (! self::bindTarget($locked)) {
                // هدفی در کار نیست: پیش‌نویس می‌ماند تا دیده شود، نه اینکه بی‌صدا
                // «پرداخت‌شده» علامت بخورد و اثرش گم شود
                return;
            }
            $locked->update(['reversal' => self::apply($locked), 'paid_at' => now()]);
            // سرمایه‌ای که همین حالا ساخته شد، جای سرمایه‌ی حذف‌شده را می‌گیرد
            self::rebindDependents($locked);
            self::syncMirrors($locked, 'paid');
            // و عملیاتی که با برگشتِ همین فاکتور معلق شده بودند، دوباره اعمال می‌شوند
            self::resumeSuspended($locked);
            // نمونه‌ی فراخوان هم تازه شود تا کدِ بعدی وضعیتِ قدیمی را نبیند
            $op->setRawAttributes($locked->fresh()->getAttributes(), true);
        });
    }

    /**
     * آیا سرمایه‌ی هدفِ این عملیات پیدا می‌شود؟
     *
     * «افزودن به سرمایه» هدفی لازم ندارد (خودش می‌سازد). بقیه اگر سرمایه‌شان
     * حذف شده باشد، از روی عملیاتی که آن را ساخته بود دوباره پیدایش می‌کنند —
     * و اگر آن عملیات هنوز پرداخت نشده، اول همان قطعی می‌شود.
     */
    private static function bindTarget(InvestmentOp $op): bool
    {
        if ($op->op === 'add' || ! $op->investment_id) {
            return true;
        }
        if (Investment::whereKey($op->investment_id)->exists()) {
            return true;
        }

        // عملیاتی که این سرمایه را ساخته بود و با برگشت حذفش کرد
        $maker = InvestmentOp::where('contact_id', $op->contact_id)
            ->where('prior_investment_id', $op->investment_id)
            ->first();
        if (! $maker) {
            return false;
        }
        if (! $maker->reversal) {
            // هنوز پرداخت نشده؛ اول آن، بعد این. (سازنده خودش هدفی ندارد، پس
            // این فراخوانی دوباره به اینجا برنمی‌گردد.)
            self::materialize($maker);
            $maker->refresh();
        }
        $fresh = (int) (((array) $maker->reversal)['created_investment_id'] ?? 0);
        if (! $fresh || ! Investment::whereKey($fresh)->exists()) {
            return false;
        }
        $op->update(['investment_id' => $fresh]);

        return true;
    }

    /**
     * آیا «افزودن به سرمایه»ِ دیگری هم در این سرمایه ادغام شده است؟
     *
     * اگر آری، سرمایه مالِ چند فاکتور است و شرایطش (درصد، تاریخ) را نمی‌شود با
     * ویرایشِ یکی از آن‌ها عوض کرد؛ آن فاکتور باید سرمایه‌ی خودش را بگیرد.
     */
    private static function sharedWithAnotherAdd(InvestmentOp $op, int $investmentId): bool
    {
        return InvestmentOp::where('contact_id', $op->contact_id)
            ->where('id', '!=', $op->id)
            ->whereIn('op', ['add', 'convert'])
            ->whereNotNull('reversal')
            ->get()
            ->contains(function (InvestmentOp $other) use ($investmentId) {
                $r = (array) $other->reversal;

                return (int) ($r['created_investment_id'] ?? 0) === $investmentId
                    || (int) ($r['target_investment_id'] ?? 0) === $investmentId;
            });
    }

    /** عملیات‌هایی که به سرمایه‌ی حذف‌شده‌ی این فاکتور اشاره داشتند، به سرمایه‌ی تازه وصل می‌شوند */
    private static function rebindDependents(InvestmentOp $op): void
    {
        $rev = (array) $op->reversal;
        $old = (int) $op->prior_investment_id;
        $new = (int) ($rev['created_investment_id'] ?? $rev['target_investment_id'] ?? 0);
        if (! $old || ! $new) {
            return;
        }
        InvestmentOp::where('contact_id', $op->contact_id)
            ->where('investment_id', $old)
            ->update(['investment_id' => $new]);
        $op->update(['prior_investment_id' => null]);
    }

    /** معامله‌های متناظر همیشه هم‌وضعیتِ خودِ عملیات می‌مانند */
    private static function syncMirrors(InvestmentOp $op, string $status): void
    {
        $ids = array_filter((array) $op->mirror_tx_ids);
        if (! $ids) {
            return;
        }
        Transaction::whereIn('id', $ids)->update([
            'status' => $status,
            'paid_at' => $status === 'paid' ? now() : null,
        ]);
    }

    /**
     * بازگشت به پیش‌نویس: برگشتِ اثراتِ مادی‌شده (سرمایه/موجودی/بایگانی).
     * مثلِ materialize قفل می‌شود تا دو برگشتِ هم‌زمان اثر را دوبار برنگردانند.
     */
    public static function dematerialize(InvestmentOp $op): void
    {
        DB::transaction(function () use ($op) {
            $locked = InvestmentOp::whereKey($op->getKey())->lockForUpdate()->first();
            if (! $locked || ! $locked->reversal) {
                return;
            }
            $rev = (array) $locked->reversal;
            // سرمایه‌ای که این فاکتور به آن چسبیده بود — چه خودش ساخته باشدش چه
            // در آن ادغام شده باشد. با اعمالِ دوباره باید به همان برگردد، چه
            // حذف شده باشد (و تازه ساخته شود) چه مانده باشد.
            $attached = (int) ($rev['created_investment_id'] ?? $rev['target_investment_id'] ?? 0);
            self::reverse($locked);
            $locked->update([
                'reversal' => null,
                'paid_at' => null,
                'prior_investment_id' => $attached ?: null,
            ]);
            self::syncMirrors($locked, 'draft');
            $op->setRawAttributes($locked->fresh()->getAttributes(), true);
        });
    }

    /**
     * ریزمعامله‌های حسابی که سرمایه‌گذاری‌های یک فاکتور ساخته‌اند.
     *
     * اثرِ ریالیِ یک عملیاتِ سرمایه‌گذاری خودش invoice_group ندارد و فقط از راهِ
     * account_tx_id پیدا می‌شود؛ این متد آن نگاشت را برای ماژول‌های دیگر باز می‌کند
     * تا مجبور نباشند جدولِ investment_ops را مستقیم بخوانند.
     *
     * @return array<int, int>
     */
    public static function accountTxIdsForInvoice(string $invoiceGroup): array
    {
        return InvestmentOp::where('invoice_group', $invoiceGroup)
            ->whereNotNull('account_tx_id')
            ->pluck('account_tx_id')
            ->all();
    }

    /**
     * قطعی‌کردنِ عملیات‌های یک فاکتور که ریزمعامله‌ی حساب ندارند.
     *
     * چرخه‌ی پرداختِ یک عملیات معمولاً روی ریزمعامله‌ی حسابش سوار است و با
     * تسویه‌ی آن قطعی می‌شود. ولی سرمایه‌ی پیشین چنین ریزمعامله‌ای ندارد؛ اگر
     * بعد از «بازگشت به پیش‌نویس» دوباره فاکتورش پرداخت شود، باید همراهِ بقیه
     * قطعی شود — وگرنه تنها قلمِ جامانده در پیش‌نویس‌ها باقی می‌ماند.
     */
    public static function materializeUnpayableInGroup(string $invoiceGroup): void
    {
        // به ترتیبِ ثبت: سرمایه اول ساخته شود، بعد عملیاتِ روی آن.
        //
        // چند دور تکرار می‌شود چون ممکن است یک عملیات در دورِ اول هدفی نداشته
        // باشد (سرمایه‌اش هنوز ساخته نشده) و در دورِ بعد پیدایش کند. تا وقتی
        // پیشرفتی هست ادامه می‌دهد و بعد می‌ایستد — تا یک عملیاتِ واقعاً بی‌هدف
        // حلقه نسازد.
        for ($round = 0; $round < 3; $round++) {
            $ops = InvestmentOp::where('invoice_group', $invoiceGroup)
                ->whereNull('account_tx_id')
                ->whereNull('paid_at')
                ->orderBy('id')
                ->get();
            if ($ops->isEmpty()) {
                return;
            }
            foreach ($ops as $op) {
                self::materialize($op);
            }
            $left = InvestmentOp::where('invoice_group', $invoiceGroup)
                ->whereNull('account_tx_id')->whereNull('paid_at')->count();
            if ($left === $ops->count()) {
                return;   // هیچ‌کدام جلو نرفت؛ تکرار فایده‌ای ندارد
            }
        }
    }

    /**
     * عملیاتی از یک فاکتور که ریزمعامله‌ی حسابش پرداخت شده ولی خودش هنوز اعمال
     * نشده — مثلاً چون موقعِ اعمال، سرمایه‌ی هدفش هنوز ساخته نشده بود.
     *
     * بدونِ این، چنین عملیاتی بی‌صدا پیش‌نویس می‌ماند تا کاربر دوباره دستی
     * ثبتش کند.
     */
    public static function retryUnappliedInGroup(string $invoiceGroup): void
    {
        $ops = InvestmentOp::where('invoice_group', $invoiceGroup)
            ->whereNotNull('account_tx_id')
            ->whereNull('reversal')
            ->orderBy('id')
            ->get();

        foreach ($ops as $op) {
            self::reconcile($op);
        }
    }

    /** پس از تسویه/برگشتِ یک ریزمعامله: عملیاتِ سرمایه‌گذاریِ متصل هم همگام شود */
    public static function syncForTransaction(Transaction $t): void
    {
        $op = InvestmentOp::where('account_tx_id', $t->id)->first();
        if (! $op) {
            return;
        }
        if ($t->status === 'paid') {
            self::materialize($op);
        } else {
            self::dematerialize($op);
        }
    }

    /**
     * همگام‌سازیِ یک عملیات با وضعیتِ ریزمعامله‌ی حسابش — خودترمیم:
     * اگر پرداخت شده ولی مادی نشده، مادی می‌شود؛ اگر پیش‌نویس است ولی مادی شده
     * (دیتای ساخته‌شده با منطقِ قدیمی)، اثراتش برمی‌گردد تا در «سرمایه‌گذاری‌های
     * جاری» نماند مگر بعد از پرداخت.
     */
    /**
     * فقط عملیاتی که با ریزمعامله‌ی حسابش ناهم‌خوان است همگام می‌شود.
     *
     * خودترمیم قبلاً روی تک‌تکِ عملیات‌ها اجرا می‌شد — یعنی هر بار که فهرست
     * خوانده می‌شد، به تعدادِ عملیات‌ها تراکنش و قفلِ ردیف باز می‌شد. روی سرور،
     * این قفل‌ها با نوشتن‌های هم‌زمانِ کاربر تلاقی می‌کردند. ناهم‌خوانی با یک
     * کوئری پیدا می‌شود و تقریباً همیشه خالی است، پس خواندنِ فهرست دیگر چیزی
     * نمی‌نویسد.
     *
     * @return array<int, int> شناسه‌ی عملیات‌هایی که همگام شدند
     */
    public static function reconcileMismatched(?int $contactId = null): array
    {
        $q = InvestmentOp::query()
            ->whereNull('investment_ops.suspended_by_op_id')
            ->whereNotNull('investment_ops.account_tx_id')
            ->join('transactions', 'transactions.id', '=', 'investment_ops.account_tx_id')
            ->where(function ($w) {
                $w->where(fn ($x) => $x->where('transactions.status', 'paid')->whereNull('investment_ops.reversal'))
                    ->orWhere(fn ($x) => $x->where('transactions.status', '!=', 'paid')->whereNotNull('investment_ops.reversal'));
            })
            ->orderBy('investment_ops.id')
            ->select('investment_ops.*');

        if ($contactId) {
            $q->where('investment_ops.contact_id', $contactId);
        }

        $ids = [];
        foreach ($q->get() as $op) {
            self::reconcile($op);
            $ids[] = (int) $op->id;
        }

        return $ids;
    }

    public static function reconcile(InvestmentOp $op): void
    {
        // عملیاتی که ریزمعامله‌ی حساب ندارد (سرمایه‌ی پیشین، یا عملیاتِ بی‌اثرِ
        // ریالی) چرخه‌ی خودش را با paid_at نگه می‌دارد و چیزی برای همگام‌شدن
        // ندارد. اگر اینجا مادی‌اش می‌کردیم، «بازگشت به پیش‌نویس» با اولین
        // خواندنِ فهرست بی‌صدا خنثی می‌شد.
        if (! $op->account_tx_id) {
            return;
        }

        /*
         | تصمیم و اجرا باید زیرِ یک قفل باشند.
         |
         | این متد از «خواندنِ فهرست» هم صدا زده می‌شود، و فهرست‌ها موازی با
         | نوشتن‌ها می‌آیند. قبلاً وضعیتِ ریزمعامله پیش از گرفتنِ قفل خوانده
         | می‌شد: درخواستِ «بازگشت به پیش‌نویس» وسطِ کار بود، این یکی ریزمعامله
         | را هنوز «پرداخت‌شده» می‌دید، سرِ قفل منتظر می‌ماند، و بعد از کامل‌شدنِ
         | برگشت دوباره مادی‌اش می‌کرد — یعنی برگشت بی‌اثر می‌شد و سرمایه سرِ
         | جایش می‌ماند؛ ثبتِ بعدی هم یک سرمایه‌ی دوم می‌ساخت.
         |
         | روی سرورِ واقعی (چند کارگرِ هم‌زمان) این مرتب پیش می‌آمد و روی سرورِ
         | محلی هیچ‌وقت، چون سرورِ توکارِ php درخواست‌ها را یکی‌یکی جواب می‌دهد.
         */
        DB::transaction(function () use ($op) {
            $locked = InvestmentOp::whereKey($op->getKey())->lockForUpdate()->first();
            if (! $locked || ! $locked->account_tx_id) {
                return;
            }
            // معلق است و منتظرِ فاکتورِ دیگری؛ خودترمیم نباید دوباره اعمالش کند
            if ($locked->suspended_by_op_id !== null) {
                return;
            }
            // ریزمعامله‌ی حساب پیدا نشد (حذف‌شده): حدس نمی‌زنیم. خودترمیمِ قدیمی
            // اینجا دوباره مادی می‌کرد و اگر همان لحظه فاکتور هم پرداخت می‌شد، یک
            // سرمایه‌ی تکراری می‌ساخت. وضعیتش را withStatus از paid_at می‌خواند.
            $tx = Transaction::find($locked->account_tx_id);
            if (! $tx) {
                return;
            }
            if ($tx->status === 'paid') {
                self::materialize($locked);
            } else {
                self::dematerialize($locked);
            }
            $op->setRawAttributes($locked->fresh()->getAttributes(), true);
        });
    }

    /** حذفِ کاملِ عملیات: اثراتِ مادی + ریزمعامله‌ی حساب */
    public static function purge(InvestmentOp $op): void
    {
        self::dematerialize($op);
        $ids = array_filter(array_merge([$op->account_tx_id], (array) $op->mirror_tx_ids));
        if ($ids) {
            Transaction::whereIn('id', $ids)->delete();
        }
    }

    /** خلاصه‌ی نمایشیِ عملیات (برای فهرست‌ها) */
    public static function label(string $op, array $p, ?int $investmentId): string
    {
        return self::describe($op, $p, $investmentId);
    }


    private static function apply(InvestmentOp $op): array
    {
        $rev = [
            'created_investment_id' => null,
            'target_investment_id' => null,
            'before' => null,
            'tx_ids' => [],
            'log_ids' => [],
            'adj_ids' => [],
            'merged' => false,
        ];
        $p = $op->params ?? [];
        $contactId = $op->contact_id;
        $contact = Contact::find($contactId);

        if ($op->op === 'add') {
            $isCash = empty($p['receivedType']) || $p['receivedType'] === self::CASH;
            $capitalProductId = $p['capitalProduct'] ?? null;
            $product = Product::find($capitalProductId);
            $amount = (float) ($p['amount'] ?? 0);
            $receivedQuantity = (float) ($p['receivedQuantity'] ?? 0);
            $isForward = (bool) ($p['isForward'] ?? false);
            $isLegacy = (bool) ($p['isLegacy'] ?? false);
            // درصدِ خالی = «خودکار»: سود از روی مدت و نوعِ سرمایه حساب می‌شود
            // (ریالی: ۰ / ۲٫۵ / ۳٫۵ ؛ کالایی: ۰ / ۱). صفرِ صریح یعنی بدونِ سود.
            $autoRate = ! $isForward && ! self::filled($p['monthlyRate'] ?? null);
            $monthlyRate = ($isForward || $autoRate) ? 0 : (float) $p['monthlyRate'];
            $months = $isForward ? (int) ($p['months'] ?? 0) : 0;   // معمولی مدت ندارد
            $receivedRial = (float) ($p['receivedRial'] ?? 0);
            if ($receivedRial <= 0 && $isCash) {
                $receivedRial = $receivedQuantity;
            }

            // ادغامِ خودکار با سرمایه‌ی مشابهِ قبلی (هم‌نوع، هم‌سلف، هم‌درصد).
            //
            // «پیشین» بودن فقط یک نام است و شرایطِ سرمایه را عوض نمی‌کند؛ پس
            // سرمایه‌ی پیشین هم مثلِ بقیه با سرمایه‌ی مشابهش یکی می‌شود — در هر
            // دو جهت: پیشینِ تازه روی عادیِ موجود، و عادیِ تازه روی پیشینِ موجود.
            /*
             | ویرایشِ همین فاکتور: باید به همان سرمایه‌ای برگردد که قبلاً ساخته
             | بود، نه اینکه سرمایه‌ی تازه‌ای بسازد.
             |
             | ویرایش یعنی «برگشت و اعمالِ دوباره». اگر عملیاتِ دیگری (مثلاً
             | محاسبه‌ی درآمد) به آن سرمایه چسبیده باشد، سرمایه با برگشت پاک
             | نمی‌شود و می‌ماند؛ آن‌وقت اعمالِ دوباره — چون مثلاً درصدش عوض شده —
             | میزبانِ هم‌درصدی پیدا نمی‌کرد و یک سرمایه‌ی دوم می‌ساخت. نتیجه دو
             | سرمایه به‌جای یکی، و عملیات‌ها تقسیم‌شده بینشان.
             |
             | پس اگر این عملیات تنها صاحبِ آن سرمایه باشد، همان را برمی‌داریم و
             | شرایطِ تازه (درصد و تاریخ) را رویش می‌نشانیم.
             */
            $target = null;
            if ($op->prior_investment_id) {
                $prior = Investment::find($op->prior_investment_id);
                if ($prior && ! self::sharedWithAnotherAdd($op, $prior->id)) {
                    $target = $prior;
                    $prior->forceFill([
                        'monthly_rate' => $monthlyRate,
                        'auto_rate' => $autoRate,
                        'is_legacy' => $isLegacy,
                        'months' => $months,
                    ])->save();
                }
            }
            if (! $target && $capitalProductId) {
                // سرمایه‌ای که دیرتر از این بخش شروع شده نمی‌تواند میزبانش باشد:
                // ماه‌های سودِ آن هنوز شروع نشده بوده و بخشِ تازه سودِ ماه‌های
                // پیش از آن را از دست می‌داد. چنین بخشی سرمایه‌ی خودش را می‌گیرد.
                $since = ! empty($p['startDate']) ? Carbon::parse($p['startDate']) : now();
                $target = Investment::where('contact_id', $contactId)
                    ->where('status', 'active')
                    ->where('product_id', $capitalProductId)
                    ->where('is_forward', $isForward)
                    ->where('start_date', '<=', $since)
                    // سرمایه‌ی خودکار فقط با خودکار یکی می‌شود، نه با درصدِ ثابت
                    ->when(! $isForward, fn ($q) => $q->where('auto_rate', $autoRate)
                        ->when(! $autoRate, fn ($q2) => $q2->where('monthly_rate', $monthlyRate)))
                    ->first();
            }

            if ($target) {
                $rev['merged'] = true;
                $rev['target_investment_id'] = $target->id;
                // برگشت به‌صورتِ «تفاضلی» انجام می‌شود، نه بازگرداندنِ عکسِ قبلی:
                // هر فاکتور فقط سهمِ خودش را پس می‌گیرد و سهمِ فاکتورهای دیگرِ
                // همین سرمایه دست نمی‌خورد. (before فقط برای رکوردهای قدیمی می‌ماند.)
                $priorAdded = ($isLegacy && (float) ($p['priorIncome'] ?? 0) > 0) ? (float) $p['priorIncome'] : 0.0;
                $rev['before'] = [
                    'amount' => (float) $target->amount,
                    'received_rial' => (float) $target->received_rial,
                    'prior_income' => $target->prior_income,
                ];
                $rev['delta'] = [
                    'amount' => $amount,
                    'received_rial' => $receivedRial,
                    'prior_income' => $priorAdded,
                    'income' => 0.0,   // سودِ ماه‌های گذشته پایین‌تر اضافه می‌شود
                ];
                $target->amount = (float) $target->amount + $amount;
                $target->received_rial = (float) $target->received_rial + $receivedRial;
                // «درآمد پیشین» برای گزارش‌گیری لازم است؛ با ادغام نباید گم شود
                if ($priorAdded > 0) {
                    $target->prior_income = (float) $target->prior_income + $priorAdded;
                }

                // بخشِ تازه اگر تاریخِ گذشته دارد، سودِ ماه‌های سپری‌شده‌اش را همین
                // حالا می‌گیرد — مثلِ سرمایه‌ی جدا. به‌صورتِ «تفاضل» نگه داشته می‌شود
                // نه عکسِ درآمد، تا برگشت فقط همین را کم کند و سودی که ماهانه بعد
                // از این به سرمایه‌ی مقصد رسیده دست نخورد.
                $months = (! $isForward && ! empty($p['startDate']))
                    ? InvestmentIncome::monthsElapsed(Carbon::parse($p['startDate']))
                    : 0;
                // سودِ ماه‌های سپری‌شده، روی ماه‌های خودِ سرمایه‌ی مقصد و به نسبتِ
                // روزهایی که این بخش واقعاً در آن‌ها بوده
                $parts = InvestmentIncome::incomeForChangeParts(
                    $target, $amount, ! empty($p['startDate']) ? Carbon::parse($p['startDate']) : null);
                $catchUp = $parts['earned'];
                // سهمِ ماهِ باز منفی است (پولی که وسطِ ماه رسیده سودِ روزهای پیش
                // از خودش را نمی‌گیرد)؛ معلق می‌ماند تا سرِ ماه با سودش جمع شود
                if (abs($catchUp) > 1e-9) {
                    // درآمد رند ذخیره می‌شود؛ آنچه در reversal می‌نشیند همان
                    // تغییرِ واقعی است (با سهمِ گِردکردن) تا برگشت دقیق باشد
                    $wasIncome = (float) $target->income;
                    $target->income = IncomeRound::apply($target->base_type, $wasIncome + $catchUp);
                    $rev['delta']['income'] = (float) $target->income - $wasIncome;
                }
                if (abs($parts['pending']) > 1e-9) {
                    $rev['delta']['pending_at'] = self::accrualStamp($target);
                    $target->pending_adjust = (float) $target->pending_adjust + $parts['pending'];
                    $rev['delta']['pending'] = $parts['pending'];
                }
                $target->save();
                $invId = $target->id;
                $rev['log_ids'][] = self::makeLog($contactId, $invId, 'add',
                    "اضافه کردن به سرمایه: {$amount} {$target->product_name}",
                    ['deltaQuantity' => $amount, 'deltaRial' => $receivedRial]
                        + self::logSubject($target->product_name, $target->base_type, $amount, $p['startDate'] ?? null));
                if ($catchUp > 0) {
                    $rev['log_ids'][] = self::accrualLog($contactId, $invId, $target, $catchUp, $months);
                }
            } else {
                $receivedProduct = $isCash ? null : Product::find($p['receivedType']);
                $startDate = ! empty($p['startDate']) ? Carbon::parse($p['startDate']) : now();
                $inv = Investment::create([
                    'contact_id' => $contactId,
                    'product_id' => $product?->id,
                    'base_type' => $product?->base_type,
                    'product_name' => $product?->name ?? '',
                    'amount' => $amount,
                    'received_product_id' => $receivedProduct?->id,
                    'received_product_name' => $isCash ? 'پول نقد' : $receivedProduct?->name,
                    'received_quantity' => $receivedQuantity,
                    'received_rial' => $receivedRial,
                    'monthly_rate' => $monthlyRate,
                    'auto_rate' => $autoRate,
                    'months' => $months,
                    'is_legacy' => $isLegacy,
                    'is_forward' => $isForward,
                    'final_price' => null,
                    'income' => 0,
                    // «درآمد پیشین» فقط برای سرمایه‌ی قدیمی؛ گزارشی است و نه به
                    // درآمدِ جاری اضافه می‌شود و نه سودی روی آن حساب می‌شود.
                    'prior_income' => $isLegacy ? (float) ($p['priorIncome'] ?? 0) : null,
                    'start_date' => $startDate,
                    'last_accrual' => $startDate,
                    'status' => 'active',
                ]);
                $invId = $inv->id;
                $rev['created_investment_id'] = $inv->id;
                $rev['log_ids'][] = self::makeLog($contactId, $invId, 'create',
                    "اضافه کردن به سرمایه: {$inv->amount} {$inv->product_name}",
                    ['received' => $isCash ? 'پول نقد' : $receivedProduct?->name, 'received_quantity' => $receivedQuantity, 'received_rial' => $receivedRial]
                        + self::logSubject($inv->product_name, $inv->base_type, $amount, $startDate->toISOString()));

                // سرمایه‌ای با تاریخِ گذشته — مثلاً پیشینی که چهار ماه پیش داده شده —
                // سودِ همان ماه‌های سپری‌شده را همین حالا می‌گیرد، نه در اجرای بعدیِ
                // زمان‌بند. از این به بعد مثلِ بقیه ماه‌به‌ماه. (برگشت، کلِ این
                // سرمایه را حذف می‌کند، پس این سود هم با آن می‌رود.)
                $months = InvestmentIncome::monthsElapsed($startDate);
                $caught = InvestmentIncome::accrue($inv);
                // سهمِ همین فاکتور از سرمایه — اگر بعداً فاکتورِ دیگری به همین
                // سرمایه اضافه شود، برگشتِ این فاکتور فقط همین مقدار را کم می‌کند
                // و سرمایه را پاک نمی‌کند.
                $rev['seed'] = [
                    'amount' => $amount,
                    'received_rial' => $receivedRial,
                    'prior_income' => $isLegacy ? (float) ($p['priorIncome'] ?? 0) : 0.0,
                    'income' => $caught,
                ];
                // ردیفِ بایگانی را خودِ accrue می‌نویسد؛ اینجا دوباره نمی‌نویسیم.
                // (با برگشت، کلِ سرمایه و ردیف‌هایش حذف می‌شوند.)
            }

            return $rev;
        }

        // عملیاتِ روی یک سرمایه‌ی موجود
        $inv = Investment::find($op->investment_id);
        if (! $inv) {
            return $rev;
        }
        $rev['target_investment_id'] = $inv->id;

        if ($op->op === 'convert') {
            // سودِ ماه‌هایی که تا امروز کامل شده با همان شرایطِ قبلی (مقدار و درصدِ
            // قبلی) حساب می‌شود؛ از این به بعد شرایطِ تازه. این سود مالِ مشتری است و
            // با برگشتِ تبدیل هم برنمی‌گردد — زمان‌بند هم همین را می‌داد.
            InvestmentIncome::accrue($inv);
            $inv->refresh();

            $oldProduct = Product::find($inv->product_id);
            $newProduct = Product::find($p['productId']);
            $oldAmount = (float) $inv->amount;
            // fromAmount = چه‌قدر از سرمایه‌ی قبلی تبدیل می‌شود؛ اگر نیامد، همه‌ی آن.
            $fromAmount = (isset($p['fromAmount']) && $p['fromAmount'] !== null && $p['fromAmount'] !== '')
                ? min((float) $p['fromAmount'], $oldAmount)
                : $oldAmount;
            $newAmount = (float) ($p['amount'] ?? 0);
            // سهمِ ریالیِ بخشِ تبدیل‌شده از سرمایه‌ی قبلی
            $oldRialShare = $oldAmount > 0
                ? (float) $inv->received_rial * ($fromAmount / $oldAmount)
                : (float) $inv->received_rial;
            $rial = (isset($p['rial']) && $p['rial'] !== null && $p['rial'] !== '') ? (float) $p['rial'] : $oldRialShare;
            $partial = $fromAmount < $oldAmount - 1e-9;

            // هر محصول درصدِ سودِ خودش را دارد؛ سرمایه‌ی تبدیل‌شده با درصدِ تازه
            // ماه‌به‌ماه سود می‌گیرد. اگر درصد نیامد (عملیاتِ قدیمی)، همان قبلی.
            // سلف درصد ندارد و سلف می‌ماند.
            $oldRate = (float) $inv->monthly_rate;
            $oldAuto = (bool) $inv->auto_rate;
            // درصدِ نیامده (عملیاتِ قدیمی) یعنی همان شرایطِ قبلی؛ خالیِ صریح یعنی خودکار
            $rateGiven = array_key_exists('monthlyRate', $p);
            $newAuto = $inv->is_forward ? false : ($rateGiven ? ! self::filled($p['monthlyRate']) : $oldAuto);
            $newRate = ($inv->is_forward || $newAuto)
                ? 0.0
                : ($rateGiven ? max(0, (float) $p['monthlyRate']) : $oldRate);

            $rev['before'] = [
                'product_id' => $inv->product_id, 'base_type' => $inv->base_type, 'product_name' => $inv->product_name,
                'amount' => $oldAmount, 'received_rial' => (float) $inv->received_rial,
                'monthly_rate' => $oldRate,
                'auto_rate' => $oldAuto,
                // تبدیلِ کامل هم ردیفِ قبلی را نگه می‌دارد؛ اگر بسته شد، همین باز می‌کندش
                'status' => $inv->status,
                'closed_at' => optional($inv->closed_at)->format('Y-m-d H:i:s'),
                'partial' => $partial,
            ];
            $rev['log_ids'][] = self::makeLog($contactId, $inv->id, 'convert',
                "تبدیل: {$fromAmount} {$oldProduct?->name} به {$newAmount} {$newProduct?->name}",
                ['from' => $oldProduct?->name, 'fromAmount' => $fromAmount, 'to' => $newProduct?->name, 'toAmount' => $newAmount,
                    'fromBaseType' => $oldProduct?->base_type, 'toBaseType' => $newProduct?->base_type,
                    'fromRate' => $oldRate, 'toRate' => $newRate, 'forward' => (bool) $inv->is_forward,
                    'rial' => $rial, 'partial' => $partial, 'date' => $p['date'] ?? now()->toISOString()]);

            /*
             | تبدیل — چه بخشی و چه کامل — همیشه یک سرمایه‌ی تازه می‌سازد و از
             | سرمایه‌ی قبلی کم می‌کند. درآمدِ جمع‌شده تبدیل نمی‌شود و به واحدِ
             | خودش در سرمایه‌ی قبلی می‌ماند: ۱۰ گرم سودِ طلا، سودِ طلاست و نباید
             | به زعفران خوانده شود.
             |
             | پس در تبدیلِ کامل، ردیفِ قبلی با «مقدار ۰ و درآمدِ ۱۰ گرم» سرِ جایش
             | می‌ماند تا مشتری سودش را بگیرد؛ از آن لحظه سودِ ماهانه روی سرمایه‌ی
             | تازه (زعفران) حساب می‌شود. اگر سودی نمانده بود، ردیفِ قبلی بسته
             | می‌شود و از «سرمایه‌گذاری‌های جاری» می‌رود.
             */
            {
                $convertedAt = ! empty($p['date']) ? Carbon::parse($p['date']) : now();
                // سودِ ماه‌هایی که این بخش دیگر در سرمایه‌ی قبلی نبوده، برمی‌گردد
                $shiftParts = InvestmentIncome::incomeForChangeParts($inv, -$fromAmount, $convertedAt);
                if (abs($shiftParts['earned']) > 1e-9) {
                    $wasIncome = (float) $inv->income;
                    $inv->income = IncomeRound::apply($inv->base_type, $wasIncome + $shiftParts['earned']);
                    $rev['income_delta'] = (float) $inv->income - $wasIncome;
                    $rev['log_ids'][] = self::adjustLog($contactId, $inv, $rev['income_delta'],
                        'مقداری که با تبدیل از این سرمایه رفت', $convertedAt);
                }
                if (abs($shiftParts['pending']) > 1e-9) {
                    $rev['pending_accrual'] = self::accrualStamp($inv);
                    $inv->pending_adjust = (float) $inv->pending_adjust + $shiftParts['pending'];
                    $rev['pending_delta'] = $shiftParts['pending'];
                }
                $inv->update([
                    'amount' => $oldAmount - $fromAmount,
                    'received_rial' => (float) $inv->received_rial - $oldRialShare,
                ]);
                $fresh = Investment::create([
                    'contact_id' => $contactId,
                    'product_id' => $newProduct->id,
                    'base_type' => $newProduct->base_type,
                    'product_name' => $newProduct->name,
                    'amount' => $newAmount,
                    'received_product_id' => $oldProduct?->id,
                    'received_product_name' => $oldProduct?->name,
                    'received_quantity' => $fromAmount,
                    'received_rial' => $rial,
                    'monthly_rate' => $newRate,
                    'auto_rate' => $newAuto,
                    'months' => (int) $inv->months,
                    'is_legacy' => (bool) $inv->is_legacy,
                    'is_forward' => (bool) $inv->is_forward,
                    'final_price' => null,
                    'income' => 0,
                    // ساعتِ سودِ سرمایه‌ی تازه از تاریخِ خودِ تبدیل شروع می‌شود، نه از لحظه‌ی ثبت
                    'start_date' => $convertedAt,
                    'last_accrual' => $convertedAt,
                    'status' => 'active',
                ]);
                $rev['created_investment_id'] = $fresh->id;
                // تبدیلی که تاریخش گذشته است، سودِ ماه‌های سپری‌شده‌اش را همین
                // حالا می‌گیرد — مثلِ سرمایه‌ی پیشین. (با برگشت، کلِ این سرمایه
                // حذف می‌شود و سودش هم با آن می‌رود.)
                InvestmentIncome::accrue($fresh);

                // ردیفِ قبلی اگر نه مقداری مانده و نه سودی، بسته می‌شود — ردیفِ
                // صفرِ بی‌فایده در «جاری» نماند. با برگشت، before بازش می‌کند.
                self::closeIfSpent($inv->fresh(), $rev);

                return $rev;
            }
        }

        if ($op->op === 'withdraw') {
            $rev['before'] = ['amount' => (float) $inv->amount, 'status' => $inv->status, 'closed_at' => optional($inv->closed_at)->format('Y-m-d H:i:s')];
            $w = (float) ($p['quantity'] ?? 0);

            // سودِ ماه‌هایی که این مقدار دیگر در آن‌ها نبوده باید برگردد — از تاریخِ
            // خودِ برداشت، نه از امروز. (before شاملِ درآمد نیست، پس برگشتِ فاکتور
            // این را از راهِ income_delta پس می‌گیرد و سودِ بعدی را دست نمی‌زند.)
            $shiftParts = InvestmentIncome::incomeForChangeParts(
                $inv, -$w, ! empty($p['date']) ? Carbon::parse($p['date']) : null);
            if (abs($shiftParts['earned']) > 1e-9) {
                $wasIncome = (float) $inv->income;
                $inv->income = IncomeRound::apply($inv->base_type, $wasIncome + $shiftParts['earned']);
                $rev['income_delta'] = (float) $inv->income - $wasIncome;
                $rev['log_ids'][] = self::adjustLog($contactId, $inv, $rev['income_delta'],
                    'مبلغِ برداشت‌شده از سرمایه', ! empty($p['date']) ? Carbon::parse($p['date']) : null);
            }
            if (abs($shiftParts['pending']) > 1e-9) {
                $rev['pending_accrual'] = self::accrualStamp($inv);
                $inv->pending_adjust = (float) $inv->pending_adjust + $shiftParts['pending'];
                $rev['pending_delta'] = $shiftParts['pending'];
            }

            $legacy = self::isLegacy($op);
            $paidProductId = $legacy ? null : self::paidGoodsId($p);
            $paidProduct = $paidProductId ? Product::find($paidProductId) : null;
            $meta = [
                'quantity' => $w, 'rial' => (float) ($p['rial'] ?? 0), 'product' => $inv->product_name,
                // برداشتِ پیشین روشِ پرداخت ندارد؛ پولش بیرون از سامانه داده شده
                'paidProduct' => $legacy ? null : ($paidProduct?->name ?? 'پول نقد'),
                'paidQuantity' => $legacy ? 0 : (float) ($p['paidQuantity'] ?? 0),
                'paidBaseType' => $legacy ? null : ($paidProduct?->base_type ?? 'cash'),
                'legacy' => $legacy,
                'date' => $p['date'] ?? now()->toISOString(),
            ] + self::logSubject($inv->product_name, $inv->base_type, $w, $p['date'] ?? null);
            if ($w >= (float) $inv->amount) {
                $inv->update(['status' => 'closed', 'closed_at' => now()]);
                $rev['log_ids'][] = self::makeLog($contactId, $inv->id, 'withdraw-all',
                    "برداشت: کل سرمایه ({$rev['before']['amount']} {$inv->product_name}) — سرمایه بسته شد", $meta);
            } else {
                $inv->amount = (float) $inv->amount - $w;
                $inv->save();
                $rev['log_ids'][] = self::makeLog($contactId, $inv->id, 'withdraw',
                    "برداشت: {$w} {$inv->product_name}", $meta);
            }

            // برداشت: کالا از سرمایه‌ی خودِ مشتری کم شد (بالا). موجودیِ مغازه دست نمی‌خورد؛
            // فقط اگر با کالایی به مشتری پرداخت شده باشد، آن به‌عنوان «فروش» ثبت می‌شود.
            $paidQuantity = (float) ($p['paidQuantity'] ?? 0);
            return $rev;
        }

        if ($op->op === 'income') {
            $v = (float) ($p['amount'] ?? 0);
            $iop = $p['incomeOp'] ?? 'deposit';
            if ($iop === 'deposit' || $iop === 'add') {
                $rev['before'] = [
                    'income' => (float) $inv->income, 'amount' => (float) $inv->amount,
                    'monthly_rate' => (float) $inv->monthly_rate, 'auto_rate' => (bool) $inv->auto_rate,
                ];
                // پولی که وسطِ ماه به سپرده می‌آید، سودِ روزهای پیش از خودش را
                // نمی‌گیرد؛ و اگر تاریخش گذشته باشد، سودِ همان ماه‌ها را می‌گیرد.
                // با درصدِ قبلی حساب می‌شود، چون آن ماه‌ها با همان گذشته‌اند.
                $shiftParts = InvestmentIncome::incomeForChangeParts(
                    $inv, $v, ! empty($p['date']) ? Carbon::parse($p['date']) : null);

                // بیشتر از درآمدِ موجود هم می‌شود برداشت/به‌سپرده‌کرد؛ درآمد منفی
                // می‌شود و سودِ ماه‌های بعد همان منفی را جبران می‌کند. کفِ صفر
                // باعث می‌شد این بدهی گم شود و مشتری دوباره طلبکار در بیاید.
                /*
                 | تبدیل همراهِ «افزودن به سپرده».
                 |
                 | مشتری ۱۰۰ گرم درآمدِ طلا دارد و می‌خواهد به سرمایه‌ی سکه‌اش
                 | اضافه شود. درآمد از همین سرمایه کم می‌شود، ولی به مقدارِ خودش
                 | اضافه نمی‌شود؛ به سرمایه‌ی آن محصولِ دیگر می‌رود. سرمایه‌ی آن
                 | محصول اگر نباشد، ساخته می‌شود.
                 */
                $into = self::depositTarget($op, $p);

                /*
                 | درآمدِ باقی‌مانده هم روی همان پله‌ی رند می‌نشیند.
                 |
                 | عددِ رندشده خودش عددِ درست است؛ خرده‌ای که از گِردکردن
                 | می‌ماند نه بدهیِ مشتری است و نه طلبش. پس «همه» که زده شد،
                 | چیزی جا نمی‌ماند و حسابِ قبلی دوباره باز نمی‌شود.
                 | (برگشت از روی rev['before'] انجام می‌شود، پس دقیق می‌ماند.)
                 */
                $inv->income = IncomeRound::apply(
                    $inv->base_type, (float) $inv->income - $v + $shiftParts['earned']);
                if (! $into) {
                    $inv->amount = (float) $inv->amount + $v;
                }
                if (abs($shiftParts['earned']) > 1e-9) {
                    $rev['log_ids'][] = self::adjustLog($contactId, $inv, $shiftParts['earned'],
                        'پولِ تازه‌ی سپرده', ! empty($p['date']) ? Carbon::parse($p['date']) : null);
                }
                // سهمِ ماهِ باز معلق می‌ماند تا سرِ ماه با سودش جمع شود
                if (abs($shiftParts['pending']) > 1e-9) {
                    $rev['pending_accrual'] = self::accrualStamp($inv);
                    $inv->pending_adjust = (float) $inv->pending_adjust + $shiftParts['pending'];
                    $rev['pending_delta'] = $shiftParts['pending'];
                }

                // درصدِ تازه برای سرمایه‌ی بزرگ‌شده. خالی‌گذاشتن یعنی «همان شرایطِ
                // قبلیِ همین سرمایه بماند» — نه خودکار؛ پولی که به سپرده می‌رود
                // طبیعتاً با همان درصدی ادامه می‌دهد که خودِ سرمایه داشت.
                if (self::filled($p['monthlyRate'] ?? null) && ! $inv->is_forward) {
                    $inv->auto_rate = false;
                    $inv->monthly_rate = max(0, (float) $p['monthlyRate']);
                }
                $inv->save();
                $rev['log_ids'][] = self::makeLog($contactId, $inv->id, 'income-add',
                    $into
                        ? "محاسبه درآمد: {$v} تبدیل و به سرمایه‌ی «{$into['product']->name}» اضافه شد"
                        : "محاسبه درآمد: {$v} به سپرده اضافه شد",
                    ['amount' => $v, 'date' => $p['date'] ?? now()->toISOString()]
                        + ($into ? ['intoProduct' => $into['product']->name, 'intoAmount' => $into['amount']] : [])
                        + self::logSubject($inv->product_name, $inv->base_type, $v, $p['date'] ?? null));

                // و حالا نشستنِ مقدارِ تبدیل‌شده روی سرمایه‌ی مقصد
                if ($into) {
                    self::depositInto($op, $p, $into, $rev);
                }
            } else {
                $rev['before'] = ['income' => (float) $inv->income];
                $legacy = self::isLegacy($op);
                // پرداختیِ «پیشین» بیرون از سیستم داده شده، پس معامله‌ای نمی‌سازد؛
                // ولی اینکه چه چیزی داده شده در سابقه می‌ماند، وگرنه گم می‌شد.
                $paidProductId = self::paidGoodsId($p);
                $paidProduct = $paidProductId ? Product::find($paidProductId) : null;
                // باقی‌مانده هم روی پله‌ی رند می‌نشیند — خرده‌ی گِردکردن نه بدهی است نه طلب
                $inv->income = IncomeRound::apply($inv->base_type, (float) $inv->income - $v);
                $inv->save();
                $paidQuantity = (float) ($p['paidQuantity'] ?? 0);
                $rev['log_ids'][] = self::makeLog($contactId, $inv->id, 'income-withdraw',
                    "محاسبه درآمد: برداشت {$v}",
                    ['amount' => $v, 'rial' => (float) ($p['rial'] ?? 0),
                        'paidProduct' => $paidProduct?->name ?? 'پول نقد',
                        'paidQuantity' => $paidQuantity, 'paidBaseType' => $paidProduct?->base_type ?? 'cash',
                        'legacy' => $legacy,
                        'date' => $p['date'] ?? now()->toISOString()]
                        + self::logSubject($inv->product_name, $inv->base_type, $v, $p['date'] ?? null));
                // اگر با کالا پرداخت شد، آن کالا از انبار خارج می‌شود (بخشِ ریالی جداگانه روی حساب است)
            }

            return $rev;
        }

        return $rev;
    }

    // ─────────────────────────── برگشت (reverse) ───────────────────────────

    private static function reverse(InvestmentOp $op): void
    {
        $rev = $op->reversal ?? [];

        // ریزمعامله‌ی اثرِ حساب جداگانه مدیریت می‌شود و اینجا حذف نمی‌شود
        // (در reversalهای قدیمی داخلِ tx_ids بود؛ استثنا می‌شود تا لینک نشکند)
        $txIds = array_diff($rev['tx_ids'] ?? [], [$op->account_tx_id]);
        if (! empty($txIds)) {
            Transaction::whereIn('id', $txIds)->delete();
        }
        if (! empty($rev['log_ids'])) {
            InvestmentLog::whereIn('id', $rev['log_ids'])->delete();
        }
        if (! empty($rev['adj_ids'])) {
            InventoryAdjustment::whereIn('id', $rev['adj_ids'])->delete();
        }

        // سرمایه‌ی تازه‌ساخته‌شده (اضافه‌ی جدید):
        //   اگر فاکتورِ دیگری هم روی همین سرمایه نشسته باشد (مثلاً بعداً ۵ گرم به
        //   همان ۱۰ گرم اضافه شده)، سرمایه حذف نمی‌شود — فقط سهمِ همین فاکتور کم
        //   می‌شود. وگرنه کلِ سرمایه برمی‌گردد.
        if (! empty($rev['created_investment_id'])) {
            $cid = (int) $rev['created_investment_id'];
            if (self::otherOpsTouching($op, $cid)) {
                self::applyDelta($cid, $rev['seed'] ?? null, -1);
                // اگر آن فاکتورِ دیگر هم بعداً برگردد و چیزی نماند، ردیفِ صفر
                // نباید بماند — وگرنه سرمایه‌ای می‌ماند که هیچ‌جا حذف نمی‌شود
                self::dropIfEmpty($op, $cid);
            } else {
                Transaction::where('investment_id', $cid)->delete();
                InvestmentLog::where('investment_id', $cid)->delete();
                Investment::where('id', $cid)->delete();
            }
        }

        // ادغام (افزودن به سرمایه‌ی موجود) → فقط سهمِ همین فاکتور کم می‌شود
        if (! empty($rev['merged']) && ! empty($rev['delta']) && ! empty($rev['target_investment_id'])) {
            self::applyDelta((int) $rev['target_investment_id'], $rev['delta'], -1);
            self::dropIfEmpty($op, (int) $rev['target_investment_id']);

            return;
        }

        // سرمایه‌ی تغییرکرده → به عکسِ قبلی برمی‌گردد
        if (! empty($rev['target_investment_id']) && ! empty($rev['before'])) {
            $inv = Investment::find($rev['target_investment_id']);
            if ($inv) {
                $before = $rev['before'];
                foreach (['start_date', 'last_accrual', 'closed_at'] as $k) {
                    if (array_key_exists($k, $before)) {
                        $before[$k] = self::restoreDate($before[$k]);
                    }
                }
                unset($before['partial']);   // نشانه‌ی داخلی است، ستون نیست
                $inv->update($before);
            }
        }

        // سودی که خودِ این عملیات جابه‌جا کرده بود — فقط همان مقدار کم می‌شود، تا
        // سودی که بعدش ماهانه رسیده دست نخورد.
        //
        // پیش از نسبتِ تبدیل اعمال می‌شود: در تبدیلِ کامل، این مقدار هم‌واحدِ
        // بعد از تبدیل ذخیره شده، پس اول باید کم شود و بعد واحد برگردد.
        if (! empty($rev['income_delta']) && ! empty($rev['target_investment_id'])) {
            $inv = Investment::find($rev['target_investment_id']);
            if ($inv) {
                $inv->income = (float) $inv->income - (float) $rev['income_delta'];
                $inv->save();
            }
        }

        /*
         | تبدیلِ درآمد به سرمایه‌ی محصولِ دیگر: سهمی که روی آن سرمایه نشست
         | برمی‌گردد. اگر خودِ آن سرمایه با همین عملیات ساخته شده بود و چیزی
         | در آن نماند، برداشته می‌شود.
         */
        if (! empty($rev['into']['investment_id'])) {
            $into = $rev['into'];
            $target = Investment::find($into['investment_id']);
            if ($target) {
                $target->amount = (float) $target->amount - (float) $into['amount'];
                $target->received_rial = (float) $target->received_rial - (float) ($into['rial'] ?? 0);
                if (abs((float) ($into['income'] ?? 0)) > 1e-9) {
                    $target->income = (float) $target->income - (float) $into['income'];
                }
                $target->save();
                if (! empty($rev['into_pending_delta'])) {
                    self::shiftPending($target, -(float) $rev['into_pending_delta'], $rev['into_pending_accrual'] ?? null);
                }
                // سرمایه‌ای که همین تبدیل ساخته بود و دیگر چیزی در آن نیست
                if (! empty($into['created'])) {
                    $target->refresh();
                    if (abs((float) $target->amount) < 1e-9 && abs((float) $target->income) < 1e-9) {
                        InvestmentLog::where('investment_id', $target->id)->delete();
                        $target->delete();
                    }
                }
            }
        }

        // و سهمِ «تعدیلِ معلق»ی که همین عملیات گذاشته بود
        if (! empty($rev['pending_delta']) && ! empty($rev['target_investment_id'])) {
            $inv = Investment::find($rev['target_investment_id']);
            if ($inv) {
                self::shiftPending($inv, -(float) $rev['pending_delta'], $rev['pending_accrual'] ?? null);
            }
        }

        // درآمدی که با تبدیل به واحدِ تازه رفته بود به واحدِ قبلی برمی‌گردد. نسبت
        // اعمال می‌شود نه عکسِ قبلی، تا سودی که بعد از تبدیل رسیده گم نشود.
        if (! empty($rev['income_ratio']) && ! empty($rev['target_investment_id'])) {
            $inv = Investment::find($rev['target_investment_id']);
            if ($inv) {
                $inv->income = (float) $inv->income / (float) $rev['income_ratio'];
                $inv->save();
            }
        }
    }

    // ─────────────────────────── کمکی‌ها ───────────────────────────

    /**
     * سرمایه‌هایی که خودِ این عملیات پدیدشان آورده — ریشه‌ی وابستگی از اینجاست.
     *
     * «تبدیل» سرمایه‌ی تازه می‌سازد، «محاسبه‌ی درآمد» هم وقتی درآمد را به سپرده
     * می‌برد و سرمایه‌ای از آن محصول نباشد. اگر عملیات چیزی نساخته باشد و فقط
     * روی یک سرمایه‌ی موجود نشسته باشد، همان سرمایه ریشه است.
     *
     * @return array<int, int>
     */
    private static function ownedInvestments(InvestmentOp $op): array
    {
        $rev = (array) $op->reversal;
        $ids = [];

        if (! empty($rev['created_investment_id'])) {
            $ids[] = (int) $rev['created_investment_id'];
        } elseif (! empty($rev['target_investment_id'])) {
            $ids[] = (int) $rev['target_investment_id'];
        }

        // سرمایه‌ای که درآمد به آن رفته، فقط اگر همین عملیات ساخته باشدش
        if (! empty($rev['into']['investment_id']) && ! empty($rev['into']['created'])) {
            $ids[] = (int) $rev['into']['investment_id'];
        }

        return array_values(array_unique(array_filter($ids)));
    }

    /** سرمایه‌هایی که این عملیات به آن‌ها دست زده — برای سنجشِ وابستگی. */
    private static function touchedInvestments(InvestmentOp $op): array
    {
        $rev = (array) $op->reversal;

        return array_values(array_unique(array_filter([
            (int) $op->investment_id,
            (int) ($rev['target_investment_id'] ?? 0),
            (int) ($rev['created_investment_id'] ?? 0),
            (int) ($rev['into']['investment_id'] ?? 0),
        ])));
    }

    /**
     * عملیاتِ بعدی‌ای که روی همین سرمایه نشسته‌اند و اعمال‌شده‌اند.
     *
     * برداشت، محاسبه‌ی درآمد و تبدیل، همه به سرمایه‌ای که «افزودن» ساخته وصل‌اند.
     * «افزودن»های دیگر مستقل‌اند (هر فاکتور سهمِ خودش را دارد) و اینجا نمی‌آیند.
     *
     * وابستگی زنجیره‌ای است، نه یک‌طبقه: اگر «تبدیل» از همین سرمایه، سرمایه‌ی
     * تازه‌ای ساخته باشد و بعد روی آن سرمایه‌ی تازه برداشت یا محاسبه‌ی درآمد یا
     * تبدیلِ دیگری ثبت شده باشد، آن‌ها هم وابسته‌اند — چون با رفتنِ ریشه، آن
     * سرمایه‌ی میانی هم می‌رود. پس مجموعه‌ی سرمایه‌ها همین‌جا، در حینِ گشتن،
     * بزرگ می‌شود.
     *
     * @return \Illuminate\Support\Collection<int, InvestmentOp> به ترتیبِ ثبت
     */
    public static function dependentOps(InvestmentOp $op): \Illuminate\Support\Collection
    {
        $seen = self::ownedInvestments($op);
        if (! $seen) {
            return collect();
        }

        $later = InvestmentOp::where('contact_id', $op->contact_id)
            ->where('id', '>', $op->id)
            ->whereNot('op', 'add')
            ->whereNotNull('reversal')
            ->orderBy('id')
            ->get();

        $deps = collect();
        foreach ($later as $next) {
            if (! array_intersect(self::touchedInvestments($next), $seen)) {
                continue;
            }
            $deps->push($next);
            // هر سرمایه‌ای که این وابسته ساخته، خودش هم ریشه‌ی وابستگی می‌شود
            $seen = array_values(array_unique(array_merge($seen, self::ownedInvestments($next))));
        }

        return $deps->values();
    }

    /**
     * برگشتِ فاکتورِ یک سرمایه‌گذاری، عملیاتِ وابسته‌اش را هم معلق می‌کند.
     *
     * عکسی که هر عملیات برای برگشتِ خودش نگه داشته، فقط وقتی درست است که
     * عملیاتِ بعدیِ همان سرمایه پیش از آن برگشته باشند. پس به‌جای اینکه کاربر
     * را مجبور کنیم خودش از آخر به اول برگرداند، همین‌جا انجام می‌شود:
     *
     *   اثرِ هر وابسته برمی‌گردد (سرمایه/درآمد/بایگانی) و در «پیش‌نویس‌ها»
     *   معلق می‌ماند. پولِ فاکتورِ خودش دست نمی‌خورد — آن فاکتور سرِ جایش
     *   پرداخت‌شده است و ربطی به بودن یا نبودنِ این سرمایه ندارد.
     *
     * با ثبتِ دوباره‌ی همین عملیات (حتی با مقدارِ تازه)، وابسته‌ها به ترتیبِ
     * خودشان روی سرمایه‌ی تازه اعمال می‌شوند.
     *
     * @return array<int, string> برچسبِ عملیات‌هایی که معلق شدند
     */
    public static function suspendDependents(InvestmentOp $op): array
    {
        $deps = self::dependentOps($op);
        if ($deps->isEmpty()) {
            return [];
        }

        $labels = [];
        // از آخر به اول: عکسِ هر کدام وقتی درست است که بعدی‌ها برگشته باشند
        foreach ($deps->reverse() as $dep) {
            self::dematerialize($dep);
            $dep->forceFill(['suspended_by_op_id' => $op->id])->save();
            $labels[] = (string) $dep->label;
        }

        return array_reverse($labels);
    }

    /**
     * عملیاتی که منتظرِ ثبتِ دوباره‌ی این یکی بوده‌اند، دوباره اعمال می‌شوند.
     * به ترتیبِ ثبتِ خودشان، تا برداشتِ بعد از افزودن بیاید نه برعکس.
     */
    private static function resumeSuspended(InvestmentOp $op): void
    {
        $waiting = InvestmentOp::where('suspended_by_op_id', $op->id)->orderBy('id')->get();
        foreach ($waiting as $dep) {
            $dep->forceFill(['suspended_by_op_id' => null])->save();
            self::materialize($dep->fresh());
        }
    }

    /** آیا این عملیات منتظرِ ثبتِ دوباره‌ی فاکتورِ دیگری است؟ */
    public static function isSuspended(InvestmentOp $op): bool
    {
        return $op->suspended_by_op_id !== null;
    }

    /**
     * آیا فاکتورِ دیگری هم روی این سرمایه نشسته است؟
     *
     * هر فاکتور مستقل است: اگر ۱۰ گرمِ فاکتورِ اول و ۵ گرمِ فاکتورِ دوم در یک
     * سرمایه ادغام شده باشند، برگشتِ فاکتورِ اول نباید ۵ گرمِ دوم را هم ببرد.
     */
    private static function otherOpsTouching(InvestmentOp $op, int $investmentId): bool
    {
        return InvestmentOp::where('contact_id', $op->contact_id)
            ->where('id', '!=', $op->id)
            ->whereNotNull('reversal')
            ->get()
            ->contains(function (InvestmentOp $other) use ($investmentId) {
                $r = (array) $other->reversal;

                return (int) ($r['created_investment_id'] ?? 0) === $investmentId
                    || (int) ($r['target_investment_id'] ?? 0) === $investmentId;
            });
    }

    /**
     * کم/زیادکردنِ سهمِ یک فاکتور از سرمایه ($sign = -1 یعنی برگشت).
     * مقدار، ارزشِ ریالی، درآمدِ پیشین و سودِ ماه‌های گذشته‌اش با هم جابه‌جا می‌شوند.
     */
    private static function applyDelta(int $investmentId, ?array $delta, int $sign): void
    {
        if (! $delta) {
            return;
        }
        $inv = Investment::find($investmentId);
        if (! $inv) {
            return;
        }
        $inv->amount = (float) $inv->amount + $sign * (float) ($delta['amount'] ?? 0);
        $inv->received_rial = (float) $inv->received_rial + $sign * (float) ($delta['received_rial'] ?? 0);
        if ((float) ($delta['income'] ?? 0) !== 0.0) {
            $inv->income = (float) $inv->income + $sign * (float) ($delta['income'] ?? 0);
        }
        if ((float) ($delta['pending'] ?? 0) !== 0.0) {
            self::shiftPending($inv, $sign * (float) ($delta['pending'] ?? 0), $delta['pending_at'] ?? null);
        }
        if ((float) ($delta['prior_income'] ?? 0) !== 0.0) {
            $inv->prior_income = (float) $inv->prior_income + $sign * (float) ($delta['prior_income'] ?? 0);
        }
        $inv->save();
    }

    /**
     * جابه‌جاکردنِ «تعدیلِ معلق».
     *
     * اگر ماه هنوز بسته نشده، سهم همان‌جا در pending_adjust است و از همان کم
     * می‌شود. اگر بسته شده، accrue آن را بلعیده و روی درآمد نشسته، پس باید از
     * درآمد کم شود — وگرنه برگشتِ یک عملیاتِ ماهِ گذشته، درآمد را بالا نگه
     * می‌داشت و تعدیلِ معلق را منفی می‌کرد.
     */
    private static function shiftPending(Investment $inv, float $delta, ?string $accrualAt): void
    {
        if (abs($delta) < 1e-9) {
            return;
        }
        /*
         | معلق است یا بلعیده شده؟ accrue تنها جایی است که تعدیلِ معلق را روی
         | درآمد می‌نشاند، و همان‌جا last_accrual را هم جلو می‌برد. پس اگر
         | last_accrual همان لحظه‌ی ثبتِ عملیات باشد، سهم هنوز معلق است؛ اگر
         | جلو رفته باشد، سرِ ماه با سودش جمع شده و باید از درآمد کم شود.
         */
        $swallowed = $accrualAt === null || self::accrualStamp($inv) !== $accrualAt;
        if ($swallowed) {
            $inv->income = (float) $inv->income + $delta;
        } else {
            $inv->pending_adjust = (float) $inv->pending_adjust + $delta;
        }
        $inv->save();
    }

    /**
     * سرمایه‌ای که نه مقداری در آن مانده و نه سودی، بسته می‌شود.
     *
     * بعد از تبدیلِ کامل، ردیفِ قبلی با «مقدار ۰ و سودِ ۱۰ گرم» سرِ جایش می‌ماند
     * تا مشتری سودش را بگیرد. ولی اگر سودی هم نمانده، ردیفِ صفر فایده‌ای ندارد
     * و از «سرمایه‌گذاری‌های جاری» می‌رود. حذف نمی‌شود تا برگشتِ تبدیل بتواند
     * همان ردیف را با همان شناسه برگرداند.
     */
    private static function closeIfSpent(Investment $inv, array &$rev): void
    {
        $empty = abs((float) $inv->amount) < 1e-9
            && abs((float) $inv->income) < 1e-9
            && abs((float) $inv->pending_adjust) < 1e-9;
        if (! $empty || $inv->status !== 'active') {
            return;
        }
        $inv->update(['status' => 'closed', 'closed_at' => now()]);
    }

    /** مهرِ زمانیِ آخرین انباشت — برای تشخیصِ «معلق یا بلعیده‌شده» */
    private static function accrualStamp(Investment $inv): ?string
    {
        return $inv->last_accrual ? Carbon::parse($inv->last_accrual)->format('Y-m-d H:i:s') : null;
    }

    /**
     * سرمایه‌ای که دیگر هیچ فاکتوری پشتش نیست و چیزی هم در آن نمانده، می‌رود —
     * وگرنه یک ردیفِ صفر در «سرمایه‌گذاری‌های جاری» باقی می‌ماند.
     */
    private static function dropIfEmpty(InvestmentOp $op, int $investmentId): void
    {
        if (self::otherOpsTouching($op, $investmentId)) {
            return;
        }
        $inv = Investment::find($investmentId);
        if ($inv && abs((float) $inv->amount) < 1e-9 && abs((float) $inv->income) < 1e-9
            && abs((float) $inv->pending_adjust) < 1e-9) {
            Transaction::where('investment_id', $inv->id)->delete();
            InvestmentLog::where('investment_id', $inv->id)->delete();
            $inv->delete();
        }
    }

    /**
     * تاریخی که در «before» نگه داشته شده، با همان ساعتِ محلی برمی‌گردد.
     *
     * پیش از این به‌صورت ISOی UTC ذخیره می‌شد و برگرداندنش ساعتِ ستون را سه
     * ساعت‌ونیم عقب می‌برد. با هر «بازگشت به پیش‌نویس و پرداختِ دوباره» باز هم
     * عقب‌تر می‌رفت، مرزِ ماه‌ها جابه‌جا می‌شد و سود هر بار کمی فرق می‌کرد.
     * این تابع هم ISOی قدیمی و هم شکلِ تازه را به یک ساعت برمی‌گرداند.
     */
    /**
     * تاریخِ خودِ عملیات — «افزودن» در startDate نگهش می‌دارد و بقیه در date.
     *
     * ریزمعامله‌هایی که این عملیات می‌سازد (خطِ ریالیِ حساب و معامله‌های
     * متناظر) همین تاریخ را می‌گیرند، نه تاریخِ امروز؛ وگرنه یک فاکتورِ
     * گذشته، اقلامی با تاریخِ امروز نشان می‌داد.
     */
    public static function opDate(InvestmentOp $op): ?string
    {
        $p = (array) ($op->params ?? []);
        $raw = $op->op === 'add' ? ($p['startDate'] ?? null) : ($p['date'] ?? null);

        return ! empty($raw) ? Carbon::parse($raw)->toDateTimeString() : null;
    }

    private static function restoreDate(mixed $v): ?string
    {
        if (empty($v)) {
            return null;
        }

        return Carbon::parse($v)->setTimezone(config('app.timezone'))->format('Y-m-d H:i:s');
    }

    /** آیا این فیلد واقعاً پر شده؟ (خالی و null یعنی «خودکار») */
    private static function filled(mixed $v): bool
    {
        return $v !== null && $v !== '' && is_numeric($v);
    }

    /** رویدادِ «سودِ ماه‌های گذشته» در ریزتراکنش‌های سرمایه‌گذاری */
    /**
     * مقصدِ تبدیلِ درآمد — وقتی درآمد به سرمایه‌ی محصولِ دیگری می‌رود.
     *
     * بی intoProduct یعنی تبدیلی نیست و درآمد به سپرده‌ی خودِ همین سرمایه
     * اضافه می‌شود (رفتارِ قبلی، دست‌نخورده).
     *
     * @return array{product: Product, amount: float, rial: float}|null
     */
    private static function depositTarget(InvestmentOp $op, array $p): ?array
    {
        if (! self::filled($p['intoProduct'] ?? null)) {
            return null;
        }
        $product = Product::find($p['intoProduct']);
        $amount = (float) ($p['intoAmount'] ?? 0);
        if (! $product || $amount <= 0) {
            return null;
        }

        return ['product' => $product, 'amount' => $amount, 'rial' => (float) ($p['intoRial'] ?? 0)];
    }

    /**
     * مقدارِ تبدیل‌شده روی سرمایه‌ی محصولِ مقصد می‌نشیند.
     *
     * اگر سرمایه‌ای از همان محصول با همان شرایط باشد، به آن اضافه می‌شود؛
     * وگرنه یکی ساخته می‌شود. ساعتِ سودش از تاریخِ خودِ همین تبدیل است.
     */
    private static function depositInto(InvestmentOp $op, array $p, array $into, array &$rev): void
    {
        $product = $into['product'];
        $amount = $into['amount'];
        $at = ! empty($p['date']) ? Carbon::parse($p['date']) : now();
        $rate = self::filled($p['monthlyRate'] ?? null) ? max(0, (float) $p['monthlyRate']) : null;

        $target = Investment::where('contact_id', $op->contact_id)
            ->where('product_id', $product->id)
            ->where('status', 'active')
            ->where('is_forward', false)
            ->when($rate !== null, fn ($q) => $q->where('monthly_rate', $rate))
            ->orderBy('id')
            ->first();

        if ($target) {
            $parts = InvestmentIncome::incomeForChangeParts($target, $amount, $at);
            $target->amount = (float) $target->amount + $amount;
            $target->received_rial = (float) $target->received_rial + $into['rial'];
            // درآمد رند ذخیره می‌شود؛ در reversal همان تغییرِ واقعی می‌نشیند
            $wasIncome = (float) $target->income;
            if (abs($parts['earned']) > 1e-9) {
                $target->income = IncomeRound::apply($target->base_type, $wasIncome + $parts['earned']);
            }
            if (abs($parts['pending']) > 1e-9) {
                $rev['into_pending_accrual'] = self::accrualStamp($target);
                $target->pending_adjust = (float) $target->pending_adjust + $parts['pending'];
                $rev['into_pending_delta'] = $parts['pending'];
            }
            $target->save();
            $rev['into'] = ['investment_id' => $target->id, 'amount' => $amount,
                'rial' => $into['rial'], 'income' => (float) $target->income - $wasIncome, 'created' => false];
        } else {
            $fresh = Investment::create([
                'contact_id' => $op->contact_id,
                'product_id' => $product->id,
                'base_type' => $product->base_type,
                'product_name' => $product->name,
                'amount' => $amount,
                'received_product_id' => null,
                'received_product_name' => 'درآمدِ تبدیل‌شده',
                'received_quantity' => $amount,
                'received_rial' => $into['rial'],
                'monthly_rate' => $rate ?? 0,
                'auto_rate' => $rate === null,
                'months' => 0,
                'is_legacy' => (bool) ($op->params['isLegacy'] ?? false),
                'is_forward' => false,
                'final_price' => null,
                'income' => 0,
                'start_date' => $at,
                'last_accrual' => $at,
                'status' => 'active',
            ]);
            $rev['into'] = ['investment_id' => $fresh->id, 'amount' => $amount,
                'rial' => $into['rial'], 'income' => 0.0, 'created' => true];
            InvestmentIncome::accrue($fresh);
        }

        $rev['log_ids'][] = self::makeLog($op->contact_id, $rev['into']['investment_id'], 'add',
            "افزودن به سرمایه از درآمد: {$amount} {$product->name}",
            ['deltaQuantity' => $amount, 'deltaRial' => $into['rial'], 'fromIncome' => true]
                + self::logSubject($product->name, $product->base_type, $amount, $p['date'] ?? null));
    }

    /**
     * ردیفِ بایگانیِ «تعدیلِ روزها» — سهمِ ماه‌های بسته‌شده‌ای که یک تغییرِ سرمایه
     * در آن‌ها بوده یا نبوده. بی این ردیف، جمعِ ریزها با درآمدِ ذخیره‌شده نمی‌خواند
     * و «این درآمد از کجا آمده؟» جوابِ کامل ندارد.
     */
    private static function adjustLog(int $contactId, Investment $inv, float $amount, string $why, ?Carbon $at): int
    {
        return self::makeLog($contactId, $inv->id, 'income-adjust',
            'تعدیلِ روزها بابتِ '.$why.': '.round($amount, 4),
            ['amount' => $amount, 'why' => $why, 'date' => ($at ?? now())->toISOString()]
                + self::logSubject($inv->product_name, $inv->base_type, $amount, null));
    }

    private static function accrualLog(int $contactId, int $invId, Investment $inv, float $amount, int $months): int
    {
        return self::makeLog($contactId, $invId, 'accrual',
            "سود {$months} ماه گذشته به درآمد اضافه شد: {$amount} {$inv->product_name}",
            ['months' => $months] + self::logSubject($inv->product_name, $inv->base_type, $amount, null));
    }

    /**
     * «موضوعِ» یک رویدادِ سرمایه‌گذاری برای نمایش در ریزتراکنش‌ها: چه چیزی و
     * چه‌قدر (به واحدِ خودِ سرمایه، نه ریال)، و در چه تاریخی.
     *
     * تاریخ همان است که کاربر در فرم وارد کرده — مثلاً سرمایه‌ی پیشینی که یک ماه
     * پیش داده شده — نه لحظه‌ی ثبت در سامانه. اگر خالی بود، همین حالا.
     *
     * + روی آرایه کلیدهای موجود را بازنویسی نمی‌کند، پس date که از قبل در meta
     * آمده باشد می‌ماند.
     *
     * @return array{product: string|null, baseType: string|null, amount: float, date: string}
     */
    private static function logSubject(?string $product, ?string $baseType, float $amount, ?string $date): array
    {
        return [
            'product' => $product,
            'baseType' => $baseType,
            'amount' => $amount,
            'date' => ! empty($date) ? Carbon::parse($date)->toISOString() : now()->toISOString(),
        ];
    }

    private static function makeLog(?int $contactId, ?int $investmentId, string $type, string $text, ?array $meta = null): int
    {
        return InvestmentLog::create([
            'contact_id' => $contactId,
            'investment_id' => $investmentId,
            'type' => $type,
            'text' => $text,
            'meta' => $meta,
        ])->id;
    }

    private static function makeAccountEffect(int $contactId, int $investmentId, string $mode, float $amount, string $label, array $values = []): ?int
    {
        if ($amount <= 0) {
            return null;
        }

        return Transaction::create([
            'contact_id' => $contactId,
            'scope' => 'dashboard',
            'mode' => $mode,
            'product_id' => null,
            'base_type' => 'cash',
            'product_name' => $label,
            'payment_kind' => 'سرمایه‌گذاری',
            'investment_id' => $investmentId,
            'values' => $values,
            'amount' => $amount,
            'quantity' => 0,
            'settled_amount' => 0,
            'status' => 'draft',
        ])->id;
    }

    /** خلاصه‌ی نمایشیِ عملیات برای فهرستِ پیش‌نویس/پرداخت‌شده */
    private static function describe(string $op, array $p, ?int $investmentId): string
    {
        if ($op === 'add') {
            $prod = Product::find($p['capitalProduct'] ?? null);
            $amount = self::fmt($p['amount'] ?? 0);

            return "افزودن به سرمایه: {$amount} {$prod?->name}";
        }
        $inv = $investmentId ? Investment::find($investmentId) : null;
        if ($op === 'convert') {
            $newProd = Product::find($p['productId'] ?? null);
            $amt = self::fmt($p['amount'] ?? 0);
            // مقدارِ تبدیل‌شده از سرمایه‌ی قبلی؛ اگر نیامده باشد یعنی همه‌ی آن
            $from = (isset($p['fromAmount']) && $p['fromAmount'] !== null && $p['fromAmount'] !== '')
                ? self::fmt($p['fromAmount'])
                : self::fmt($inv?->amount ?? 0);

            return "تبدیل {$from} {$inv?->product_name} به {$amt} {$newProd?->name}";
        }
        if ($op === 'withdraw') {
            $q = self::fmt($p['quantity'] ?? 0);

            return "برداشت {$q} از سرمایه‌ی «{$inv?->product_name}»";
        }
        if ($op === 'income') {
            $iop = $p['incomeOp'] ?? 'deposit';
            $v = self::fmt($p['amount'] ?? 0);
            if ($iop === 'withdraw') {
                return "برداشت درآمد «{$inv?->product_name}»: {$v}";
            }
            // تبدیلِ درآمد به سرمایه‌ی محصولِ دیگر، تا در فهرستِ فاکتورها پیدا باشد
            if (self::filled($p['intoProduct'] ?? null) && (float) ($p['intoAmount'] ?? 0) > 0) {
                $intoProd = Product::find($p['intoProduct']);
                $intoAmt = self::fmt($p['intoAmount']);

                return "تبدیل درآمد «{$inv?->product_name}»: {$v} به {$intoAmt} {$intoProd?->name}";
            }

            return "افزودن درآمد «{$inv?->product_name}» به سپرده: {$v}";
        }

        return 'عملیات سرمایه‌گذاری';
    }

    private static function fmt($n): string
    {
        $n = (float) $n;

        return rtrim(rtrim(number_format($n, 3, '.', ''), '0'), '.');
    }
}
