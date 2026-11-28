<?php

namespace App\Modules\Investing\Services;

use App\Modules\Auditing\Support\Auditor;
use App\Modules\Catalog\Models\Product;
use App\Modules\Contacts\Models\Contact;
use App\Modules\Investing\Models\Investment;
use App\Modules\Investing\Models\InvestmentLog;
use App\Modules\Shared\Support\ProductType;
use App\Modules\Stock\Services\InventoryService;
use App\Modules\Trading\Services\TransactionService;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * قواعدِ سرمایه‌گذاری: ثبت، افزودن، تبدیل، برداشت و عملیاتِ درآمد.
 *
 * دو اثرِ بیرونی دارد و هر دو از درِ رسمیِ ماژولِ صاحبش رد می‌شوند:
 *   • اثرِ ریالی روی حسابِ مخاطب → TransactionService::cashLine()
 *   • تعدیلِ موجودی هنگامِ تبدیل → InventoryService::adjust()
 * پس این ماژول هیچ جدولی جز جدول‌های خودش را نمی‌شناسد.
 *
 * هر عملیاتی که مقدار را می‌خواند و بعد می‌نویسد، ردیفِ سرمایه‌گذاری را داخلِ
 * تراکنش قفل می‌کند؛ وگرنه دو برداشتِ هم‌زمان هر دو از همان ماندهٔ قدیمی کم می‌کنند.
 */
class InvestmentService
{
    /** خط‌های ریالیِ سرمایه‌گذاری با این برچسب در ریزمعاملات ثبت می‌شوند */
    public const PAYMENT_KIND = 'سرمایه‌گذاری';

    /**
     * انباشتِ سودِ همه‌ی سرمایه‌گذاری‌های فعال تا لحظه‌ی جاری.
     *
     * accrue خودش ماه‌های سپری‌شده را جبران می‌کند و اگر ماهِ کاملی نگذشته باشد
     * چیزی عوض نمی‌کند؛ پس اجرای مکرر بی‌ضرر است. نوشتنِ last_accrual کارِ
     * سیستمی است و نباید گزارشِ فعالیت‌ها را پر کند.
     *
     * این کار روی مسیرِ خواندن انجام نمی‌شود — کامندِ investments:accrue با
     * زمان‌بند صدایش می‌زند. ردیف‌ها دسته‌دسته خوانده می‌شوند تا با زیادشدنِ
     * سرمایه‌گذاری‌ها حافظه بالا نرود.
     *
     * @return array{count: int, added: float} چند مورد و چه‌قدر سود افزوده شد
     */
    public static function accrueAll(): array
    {
        $count = 0;
        $added = 0.0;

        Auditor::without(function () use (&$count, &$added) {
            Investment::where('status', 'active')->chunkById(200, function ($chunk) use (&$count, &$added) {
                foreach ($chunk as $inv) {
                    $gain = InvestmentIncome::accrue($inv);
                    if ($gain > 0) {
                        $count++;
                        $added += $gain;
                    }
                }
            });
        });

        return ['count' => $count, 'added' => $added];
    }

    /**
     * ثبتِ سرمایه‌گذاریِ جدید.
     *
     * @return Investment|string  رشته یعنی خطای قاعده‌ی کسب‌وکار (پیامِ فارسی)
     */
    public static function create(array $data): Investment|string
    {
        $isForward = (bool) ($data['is_forward'] ?? false);
        $months = $isForward ? (int) ($data['months'] ?? 0) : 0;   // سرمایه‌گذاریِ معمولی مدت ندارد
        if ($isForward && $months < 1) {
            return 'برای سرمایه‌گذاری سلف، تعداد ماه الزامی است.';
        }

        $product = Product::find($data['product_id']);
        $isCash = empty($data['received_product_id']);
        $receivedProduct = $isCash ? null : Product::find($data['received_product_id']);
        // نقد: ارزشِ ریالی = خودِ مقدارِ دریافتی | غیرنقد: ارزشِ ریالیِ واردشده
        $receivedRial = $isCash ? (float) $data['received_quantity'] : (float) ($data['received_rial'] ?? 0);
        $startDate = ! empty($data['start_date']) ? Carbon::parse($data['start_date']) : now();

        return DB::transaction(function () use ($data, $product, $receivedProduct, $isCash, $receivedRial, $startDate, $isForward, $months) {
            $inv = Investment::create([
                'contact_id' => $data['contact_id'],
                'product_id' => $product->id,
                'base_type' => $product->base_type,
                'product_name' => $product->name,
                'amount' => $data['amount'],
                'received_product_id' => $receivedProduct?->id,
                'received_product_name' => $isCash ? 'پول نقد' : $receivedProduct?->name,
                'received_quantity' => $data['received_quantity'],
                'received_rial' => $receivedRial,
                // درصدِ خالی = «خودکار» (بر اساسِ مدت و نوعِ سرمایه)
                'monthly_rate' => $isForward ? 0 : (float) ($data['monthly_rate'] ?? 0),
                'auto_rate' => ! $isForward && ! isset($data['monthly_rate']),
                'months' => $months,
                'is_legacy' => $data['is_legacy'] ?? false,
                'is_forward' => $isForward,
                'final_price' => null,
                'income' => 0,
                // «درآمد پیشین» فقط برای سرمایه‌گذاریِ قدیمی معنا دارد و فقط
                // گزارشی است: به income اضافه نمی‌شود و سود روی آن حساب نمی‌شود.
                'prior_income' => ($data['is_legacy'] ?? false) ? (float) ($data['prior_income'] ?? 0) : null,
                'start_date' => $startDate,
                'last_accrual' => $startDate,
                'status' => 'active',
            ]);

            self::log($inv, 'create',
                "ثبت سرمایه‌گذاری برای «".self::contactName($inv)."»: {$inv->amount} {$inv->product_name}", [
                    'received' => $inv->received_product_name,
                    'received_quantity' => (float) $inv->received_quantity,
                    'received_rial' => (float) $inv->received_rial,
                ]);

            // پولِ نقدی که از مشتری گرفته‌ایم، طلبِ ما از او می‌شود
            if ($isCash) {
                self::cashEffect($inv, ProductType::MODE_SELL, (float) $data['received_quantity'], 'سرمایه‌گذاری (ریالی)');
            }

            return $inv;
        });
    }

    /** افزودن به سرمایه‌ی موجود — هم مقداری، هم ریالی. */
    public static function addAmount(Investment $investment, array $data): Investment
    {
        $dq = (float) $data['delta_quantity'];
        $dr = (float) ($data['delta_rial'] ?? 0);

        return DB::transaction(function () use ($investment, $data, $dq, $dr) {
            $inv = self::lock($investment);
            $inv->amount = (float) $inv->amount + $dq;
            $inv->received_rial = (float) $inv->received_rial + $dr;
            $inv->save();

            self::log($inv, 'add',
                "به سرمایه‌ی «".self::contactName($inv)."» {$dq} {$inv->product_name} افزوده شد",
                ['deltaQuantity' => $dq, 'deltaRial' => $dr]);

            // اگر پولِ نقد اضافه شده، به حسابِ مشتری هم می‌نشیند (طلبِ ما)
            if (! empty($data['received_cash'])) {
                self::cashEffect($inv, ProductType::MODE_SELL, $dr, 'اضافه به سرمایه (ریالی)');
            }

            return $inv;
        });
    }

    /** تبدیلِ سرمایه به نوعِ دیگر: نوع/مقدار/ارزشِ ریالیِ جدید. */
    public static function convert(Investment $investment, array $data): Investment
    {
        return DB::transaction(function () use ($investment, $data) {
            $inv = self::lock($investment);
            $oldProduct = Product::find($inv->product_id);
            $newProduct = Product::find($data['product_id']);
            $oldAmount = (float) $inv->amount;
            $newAmount = (float) $data['amount'];

            // آنچه از سرمایه بیرون آمده به موجودی برمی‌گردد و آنچه شده از آن کم می‌شود
            InventoryService::adjust($inv->product_id, $oldAmount, 'convert-out');
            InventoryService::adjust($data['product_id'], -$newAmount, 'convert-in');

            self::log($inv, 'convert',
                "سرمایه‌ی «".self::contactName($inv)."» از {$oldAmount} {$oldProduct?->name} به {$newAmount} {$newProduct?->name} تبدیل شد", [
                    'from' => $oldProduct?->name, 'fromAmount' => $oldAmount,
                    'to' => $newProduct?->name, 'toAmount' => $newAmount,
                    'rial' => (float) ($data['rial'] ?? $inv->received_rial),
                    'date' => $data['date'] ?? now()->toISOString(),
                ]);

            $inv->update([
                'product_id' => $newProduct->id,
                'base_type' => $newProduct->base_type,
                'product_name' => $newProduct->name,
                'amount' => $newAmount,
                'received_rial' => (float) ($data['rial'] ?? $inv->received_rial),
            ]);

            return $inv->refresh();
        });
    }

    /**
     * برداشت از سرمایه. برداشتِ بیشتر یا برابرِ کلِ سرمایه، آن را می‌بندد.
     * $byUser فقط برای ثبت در ریزتراکنش‌هاست.
     */
    public static function withdraw(Investment $investment, array $data, ?string $byUser = null): Investment
    {
        return DB::transaction(function () use ($investment, $data, $byUser) {
            $inv = self::lock($investment);
            $w = (float) $data['quantity'];
            $paidProduct = self::paidGoods($data['paid_product_id'] ?? null);

            $meta = [
                'quantity' => $w,
                'rial' => (float) ($data['rial'] ?? 0),
                'product' => $inv->product_name,
                'paidProduct' => $paidProduct?->name ?? 'پول نقد',
                'paidQuantity' => (float) ($data['paid_quantity'] ?? 0),
                'date' => $data['date'] ?? now()->toISOString(),
                'by' => $byUser,
            ];

            if ($w >= (float) $inv->amount) {
                $inv->update(['status' => 'closed', 'closed_at' => now()]);
                self::log($inv, 'withdraw-all',
                    "کل سرمایه‌ی «".self::contactName($inv)."» ({$inv->amount} {$inv->product_name}) برداشت و بسته شد", $meta);
            } else {
                $inv->amount = (float) $inv->amount - $w;
                $inv->save();
                self::log($inv, 'withdraw',
                    "از سرمایه‌ی «".self::contactName($inv)."» {$w} {$inv->product_name} برداشت شد", $meta);
            }

            // پولِ نقدی که به مشتری می‌دهیم، بدهیِ ما می‌شود
            if (! $paidProduct) {
                self::cashEffect($inv, ProductType::MODE_BUY, (float) ($data['paid_quantity'] ?? 0), 'برداشت سرمایه (ریالی)');
            }

            return $inv;
        });
    }

    /** عملیاتِ درآمد: افزودنِ درآمد به سپرده، یا برداشتِ آن. */
    public static function setIncome(Investment $investment, array $data, ?string $byUser = null): Investment
    {
        return DB::transaction(function () use ($investment, $data, $byUser) {
            $inv = self::lock($investment);
            $v = (float) $data['amount'];

            if ($data['op'] === 'deposit' || $data['op'] === 'add') {
                // درآمد به اصلِ سرمایه اضافه می‌شود. بیشتر از درآمدِ موجود هم
                // مجاز است: درآمد منفی می‌شود و سودِ ماه‌های بعد جبرانش می‌کند.
                $inv->income = (float) $inv->income - $v;
                $inv->amount = (float) $inv->amount + $v;
                $inv->save();
                self::log($inv, 'income-add',
                    "درآمد «".self::contactName($inv)."» ({$v}) به سپرده اضافه شد",
                    ['amount' => $v, 'date' => $data['date'] ?? now()->toISOString()]);

                return $inv;
            }

            $paidProduct = self::paidGoods($data['paid_product_id'] ?? null);
            $inv->income = (float) $inv->income - $v;
            $inv->save();
            self::log($inv, 'income-withdraw',
                "برداشت درآمد «".self::contactName($inv)."» به میزان {$v}", [
                    'amount' => $v,
                    'rial' => (float) ($data['rial'] ?? 0),
                    'paidProduct' => $paidProduct?->name ?? 'پول نقد',
                    'paidQuantity' => (float) ($data['paid_quantity'] ?? 0),
                    'date' => $data['date'] ?? now()->toISOString(),
                    'by' => $byUser,
                ]);

            // برداشتِ نقدیِ درآمد → حسابِ مشتری بدهکار می‌شود. مقدارِ کم‌شده در
            // values می‌ماند تا هنگامِ حذفِ آن ریزمعامله دقیقاً همان به درآمد برگردد.
            if (! $paidProduct) {
                self::cashEffect($inv, ProductType::MODE_BUY, (float) ($data['paid_quantity'] ?? 0),
                    'برداشت درآمد (ریالی)', ['incomeWithdrawn' => $v]);
            }

            return $inv;
        });
    }

    /**
     * ویرایشِ مشخصاتِ سرمایه‌گذاری.
     *
     * اگر چیزی عوض شود که سودِ ماهانه از رویش حساب می‌شود — تاریخِ شروع،
     * مقدار، درصد — سودِ ماه‌های گذشته هم از نو حساب می‌شود. پیش از این فقط
     * ستون‌ها عوض می‌شدند و درآمد همان می‌ماند که بود: تاریخِ شروع را دو ماه
     * عقب می‌بردی و یک ریال هم به درآمد اضافه نمی‌شد.
     *
     * فقط سهمِ «سودِ ماهانه» دور ریخته می‌شود (accrued_income). برداشتِ درآمد،
     * افزودن به سپرده و تعدیل‌های روزشمار دست‌نخورده می‌مانند.
     */
    public static function update(Investment $investment, array $data): Investment
    {
        return DB::transaction(function () use ($investment, $data) {
            $inv = self::lock($investment);

            if (isset($data['product_id'])) {
                $p = Product::find($data['product_id']);
                $data['base_type'] = $p->base_type;
                $data['product_name'] = $p->name;
            }

            $before = [
                'start_date' => (string) $inv->start_date,
                'amount' => (float) $inv->amount,
                'monthly_rate' => (float) $inv->monthly_rate,
                'auto_rate' => (bool) $inv->auto_rate,
                'months' => (int) $inv->months,
                'is_forward' => (bool) $inv->is_forward,
                'income' => (float) $inv->income,
            ];

            $inv->update($data);
            $inv->refresh();

            if (self::termsChanged($before, $inv)) {
                self::rebuildAccrual($inv, $before['income']);
            }

            return $inv->refresh();
        });
    }

    /** آیا چیزی عوض شد که سودِ ماهانه از رویش حساب می‌شود؟ */
    private static function termsChanged(array $before, Investment $inv): bool
    {
        return (string) $inv->start_date !== $before['start_date']
            || abs((float) $inv->amount - $before['amount']) > 1e-9
            || abs((float) $inv->monthly_rate - $before['monthly_rate']) > 1e-9
            || (bool) $inv->auto_rate !== $before['auto_rate']
            || (int) $inv->months !== $before['months']
            || (bool) $inv->is_forward !== $before['is_forward'];
    }

    /**
     * سودِ ماهانه از نو: آنچه تا حالا انباشته شده پس گرفته می‌شود و با شرایطِ
     * تازه دوباره از تاریخِ شروع حساب می‌شود.
     */
    private static function rebuildAccrual(Investment $inv, float $incomeBefore): void
    {
        $accrued = (float) $inv->accrued_income;

        $inv->income = (float) $inv->income - $accrued;
        $inv->accrued_income = 0;
        // تعدیلِ معلقِ ماهِ باز هم مالِ برنامه‌ی قبلی بود
        $inv->pending_adjust = 0;
        $inv->last_accrual = $inv->start_date;
        $inv->save();

        InvestmentIncome::accrue($inv->refresh());
        $inv->refresh();

        $delta = (float) $inv->income - $incomeBefore;
        if (abs($delta) > 1e-9) {
            self::log($inv, 'income-adjust',
                'محاسبه‌ی دوباره‌ی سود پس از ویرایش: '.round($incomeBefore, 4).' → '.round((float) $inv->income, 4),
                [
                    'amount' => $delta,
                    'why' => 'ویرایشِ سرمایه‌گذاری',
                    'before' => $incomeBefore,
                    'after' => (float) $inv->income,
                    'product' => $inv->product_name,
                    'baseType' => $inv->base_type,
                    'date' => now()->toISOString(),
                ]);
        }
    }

    /** حذفِ سرمایه‌گذاری همراه با خط‌های ریالیِ ساخته‌شده‌اش. */
    public static function destroy(Investment $investment): void
    {
        DB::transaction(function () use ($investment) {
            TransactionService::purgeForInvestment($investment->id);
            self::log($investment, 'delete', "سرمایه‌گذاری «".self::contactName($investment)."» حذف شد");
            $investment->delete();
        });
    }

    /**
     * تجمیعِ سرمایه‌گذاری‌های فعال بر اساسِ مخاطب — شاملِ پیشین‌ها.
     *
     * legacy_count و normal_count برای جداکردنِ پیشین از عادی در فهرست‌اند، و
     * prior_income جمعِ «درآمد پیشین»ِ همان مخاطب است. چون از روی خودِ ردیف‌ها
     * حساب می‌شود، با حذفِ سرمایه‌گذاریِ پیشین خودبه‌خود از فهرست هم می‌رود.
     *
     * @return array<int, array<string, mixed>>
     */
    public static function investors(): array
    {
        $byContact = [];
        foreach (Investment::where('status', 'active')->get() as $inv) {
            $id = $inv->contact_id;
            $byContact[$id] ??= [
                'contact_id' => $id,
                'total_capital' => 0.0,
                'total_income' => 0.0,
                'prior_income' => 0.0,
                'count' => 0,
                'legacy_count' => 0,
                'normal_count' => 0,
            ];
            $byContact[$id]['total_capital'] += (float) $inv->received_rial;
            $byContact[$id]['total_income'] += (float) $inv->income;
            $byContact[$id]['count']++;

            if ($inv->is_legacy) {
                $byContact[$id]['legacy_count']++;
                // فقط گزارشی — عمداً به total_income اضافه نمی‌شود
                $byContact[$id]['prior_income'] += (float) $inv->prior_income;
            } else {
                $byContact[$id]['normal_count']++;
            }
        }

        $contacts = Contact::whereIn('id', array_keys($byContact))->get()->keyBy('id');

        return array_values(array_map(function (array $s) use ($contacts) {
            $s['contact'] = $contacts->get($s['contact_id']);

            return $s;
        }, $byContact));
    }

    /**
     * کالایی که به مشتری داده شده — یا null اگر پول داده‌ایم.
     *
     * محصولِ «ریالی» در فهرستِ کالاها هست و کاربر می‌تواند انتخابش کند؛ آن هم
     * یعنی پولِ نقد. اگر کالا حسابش کنیم، خطِ ریالیِ روی حساب ساخته نمی‌شود و
     * پولی که به مشتری داده‌ایم هیچ‌جا ثبت نمی‌ماند.
     */
    private static function paidGoods(mixed $productId): ?Product
    {
        $product = $productId ? Product::find($productId) : null;

        return ($product && ! ProductType::isCash($product->base_type)) ? $product : null;
    }

    /** ردیفِ سرمایه‌گذاری با قفلِ نوشتن — همیشه داخلِ تراکنش. */
    private static function lock(Investment $investment): Investment
    {
        return Investment::whereKey($investment->getKey())->lockForUpdate()->first() ?? $investment;
    }

    private static function contactName(Investment $inv): string
    {
        return (string) Contact::find($inv->contact_id)?->name;
    }

    private static function log(Investment $inv, string $type, string $text, ?array $meta = null): void
    {
        InvestmentLog::create([
            'contact_id' => $inv->contact_id,
            'investment_id' => $inv->id,
            'type' => $type,
            'text' => $text,
            'meta' => $meta,
        ]);
    }

    /** اثرِ ریالی روی حسابِ مخاطب — از درِ رسمیِ ماژولِ ریزمعاملات. */
    private static function cashEffect(Investment $inv, string $mode, float $amount, string $label, array $values = []): void
    {
        TransactionService::cashLine(
            contactId: $inv->contact_id,
            mode: $mode,
            amount: $amount,
            label: $label,
            paymentKind: self::PAYMENT_KIND,
            investmentId: $inv->id,
            values: $values,
        );
    }
}
