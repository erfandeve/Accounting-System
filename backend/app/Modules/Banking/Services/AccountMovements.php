<?php

namespace App\Modules\Banking\Services;

use App\Modules\Banking\Models\PosDevice;
use App\Modules\Shared\Support\BoxTotals;
use App\Modules\Shared\Support\PaymentMethod;
use App\Modules\Shared\Support\ProductType;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * گردشِ یک حسابِ بانکی یا یک دستگاهِ پوز — خط به خط.
 *
 * خزانه (TreasuryService) فقط جمعِ هر حساب را می‌داند؛ اینجا همان پنج منبع با
 * همان قاعده‌ها خوانده می‌شوند ولی ردیف‌ها نگه داشته می‌شوند تا معلوم باشد
 * هر پول از کجا آمده و به کجا رفته. جمعِ این خطوط باید دقیقاً همان موجودیِ
 * حساب در خزانه باشد؛ اگر قاعده‌ای در خزانه عوض شد، اینجا هم باید عوض شود.
 *
 *   ۱) تسویه‌ها (خطوطِ ریز پرداخت و تسویه‌ی تک‌روشی با پوز)
 *   ۲) معاملاتِ ریالیِ قطعیِ بازار
 *   ۳) کارگاه: بیعانه، تسویه‌ی نهایی، پرداختی به کارگاه
 *   ۴) پرداختِ بدهیِ کارگاه و آزمایشگاه
 *   ۵) پرداختِ پرداختنی‌های جاری
 *
 * فقط خواندنی است و به هیچ عددی دست نمی‌زند.
 */
class AccountMovements
{
    /** حداکثرِ خطی که برگردانده می‌شود (جمع همیشه روی همه حساب می‌شود) */
    private const LIMIT = 300;

    /**
     * @return array{balance: float, count: int, lines: array<int, array{date: string|null, title: string, amount: float, source: string}>}
     */
    public static function forAccount(int $accountId): array
    {
        // پوزهایی که پولشان روی همین حساب می‌نشیند
        $posIds = PosDevice::where('bank_account_id', $accountId)->pluck('id')->all();

        $lines = array_merge(
            self::settlementLines(fn (array $line, object $s) => self::lineAccount($line, $s) === $accountId,
                self::accountFilter($accountId, $posIds), $accountId, $posIds),
            self::marketLines($accountId),
            self::workshopLines($accountId),
            self::debtPaymentLines('workshop_payments', 'workshop_names', 'workshop_name_id', 'کارگاه', $accountId),
            self::debtPaymentLines('lab_payments', 'lab_names', 'lab_name_id', 'آزمایشگاه', $accountId),
            self::currentPaymentLines($accountId),
        );

        return self::summarize($lines);
    }

    /**
     * گردشِ صندوقِ نقد — همان قاعده‌هایی که خزانه برای صندوق دارد:
     * خطِ «کش» در تسویه‌ها، معامله‌ی ریالیِ کش، و هر پرداختی که حسابِ بانکی ندارد.
     *
     * @return array{balance: float, count: int, lines: array<int, array<string, mixed>>}
     */
    public static function forCash(): array
    {
        $lines = array_merge(
            self::cashSettlementLines(),
            self::marketLines(null),
            self::workshopLines(null),
            self::debtPaymentLines('workshop_payments', 'workshop_names', 'workshop_name_id', 'کارگاه', null),
            self::debtPaymentLines('lab_payments', 'lab_names', 'lab_name_id', 'آزمایشگاه', null),
            self::currentPaymentLines(null),
        );

        return self::summarize($lines);
    }

    /** صندوقِ نقد یا یکی از حساب‌های بانکی — همان شناسه‌ای که خزانه برمی‌گرداند. */
    public static function forBox(int|string $box): array
    {
        return ($box === BoxTotals::CASH || $box === '') ? self::forCash() : self::forAccount((int) $box);
    }

    /**
     * هر چیزی که با یک روشِ پرداخت (کش، پوز، حساب‌به‌حساب…) جابه‌جا شده — بی‌توجه
     * به اینکه پولش روی کدام صندوق نشسته است. برای گزارشِ «ریزِ هر روشِ پرداخت».
     *
     * برخلافِ گردشِ صندوق، اینجا روش‌هایی مثلِ «پرداختنی جاری» و «مشتری به همکار»
     * هم دیده می‌شوند؛ چون سؤال این است که با این روش چه شده، نه اینکه پولش کجا
     * نشسته است.
     *
     * @return array{balance: float, count: int, lines: array<int, array<string, mixed>>}
     */
    public static function forMethod(string $method): array
    {
        $lines = array_merge(
            self::methodSettlementLines($method),
            self::methodTradeLines($method),
            self::methodWorkshopLines($method),
            self::methodDebtLines('workshop_payments', 'workshop_names', 'workshop_name_id', 'کارگاه', $method),
            self::methodDebtLines('lab_payments', 'lab_names', 'lab_name_id', 'آزمایشگاه', $method),
            self::methodOutflowLines($method),
        );

        return self::summarize($lines);
    }

    /**
     * گردشِ یک دستگاهِ پوز — همان منابعی که «موجودیِ پوز» از آن‌ها جمع می‌شود.
     *
     * @return array{balance: float, count: int, lines: array<int, array<string, mixed>>}
     */
    public static function forPos(int $posId): array
    {
        $lines = self::posSettlementLines($posId);

        $trades = DB::table('transactions')
            ->leftJoin('contacts', 'contacts.id', '=', 'transactions.contact_id')
            ->where('transactions.pos_device_id', $posId)
            ->selectRaw('transactions.mode, transactions.base_type, transactions.amount, transactions.quantity,
                transactions.product_name, coalesce(transactions.date, transactions.created_at) as at, contacts.name as who')
            ->get();
        foreach ($trades as $t) {
            $sign = in_array($t->mode, [ProductType::MODE_RECEIVE, ProductType::MODE_SELL], true) ? 1 : -1;
            $value = $t->base_type === 'cash' ? (float) $t->quantity : (float) $t->amount;
            $lines[] = self::line($t->at, "{$t->mode} {$t->product_name}".self::who($t->who), $sign * $value, 'معامله');
        }

        foreach (['deposit' => 'بیعانه‌ی کارگاه', 'final_amount' => 'تسویه‌ی کارگاه'] as $col => $label) {
            $device = $col === 'deposit' ? 'deposit_pos_device_id' : 'final_pos_device_id';
            $rows = DB::table('workshops')->where($device, $posId)->where($col, '>', 0)
                ->select('customer_name', $col.' as v', 'created_at', 'delivered_at')->get();
            foreach ($rows as $w) {
                $at = $col === 'deposit' ? $w->created_at : ($w->delivered_at ?? $w->created_at);
                $lines[] = self::line($at, "{$label}: {$w->customer_name}", (float) $w->v, 'کارگاه');
            }
        }

        return self::summarize($lines);
    }

    // ─────────────────────────── منابع ───────────────────────────

    /**
     * خطوطِ تسویه — با پیش‌فیلترِ SQL روی JSON تا لازم نباشد همه‌ی تسویه‌ها خوانده شوند.
     *
     * @param  callable(array, object): bool  $matches  آیا این خطِ ریز پرداخت مالِ ماست؟
     */
    private static function settlementLines(callable $matches, callable $filter, int $accountId, array $posIds): array
    {
        $out = [];
        $rows = DB::table('settlements')
            ->leftJoin('contacts', 'contacts.id', '=', 'settlements.contact_id')
            ->where($filter)
            ->select('settlements.id', 'settlements.direction', 'settlements.method', 'settlements.amount',
                'settlements.allocations', 'settlements.pos_device_id', 'settlements.date', 'settlements.created_at',
                'contacts.name as who')
            ->orderBy('settlements.id')
            ->get();

        foreach ($rows as $s) {
            $sign = $s->direction === 'out' ? -1 : 1;
            $at = $s->date ?? $s->created_at;
            $allocations = self::decode($s->allocations);
            $multi = isset($allocations[0]['method']);

            if ($multi) {
                foreach ($allocations as $line) {
                    if (($line['method'] ?? '') === PaymentMethod::CURRENT || ! $matches($line, $s)) {
                        continue;
                    }
                    $title = ($sign > 0 ? 'دریافت' : 'پرداخت')." ({$line['method']})".self::who($s->who, $sign > 0 ? 'از' : 'به');
                    $out[] = self::line($at, $title, $sign * (float) ($line['amount'] ?? 0), 'تسویه', ['kind' => 'settlement', 'id' => (int) $s->id]);
                }

                continue;
            }

            // تسویه‌ی تک‌روشی: فقط پوز به یک حسابِ بانکی می‌رسد (کش به صندوق است)
            if (($s->method ?? '') !== PaymentMethod::CASH && $s->pos_device_id && in_array((int) $s->pos_device_id, $posIds, true)) {
                $title = ($sign > 0 ? 'دریافت' : 'پرداخت').' (پوز)'.self::who($s->who, $sign > 0 ? 'از' : 'به');
                $out[] = self::line($at, $title, $sign * (float) $s->amount, 'تسویه', ['kind' => 'settlement', 'id' => (int) $s->id]);
            }
        }

        return $out;
    }

    /**
     * خطوطِ «کش» در تسویه‌ها — چه تسویه‌ی تک‌روشیِ نقدی، چه خطِ نقدیِ یک تسویه‌ی
     * چندروشی. همان قاعده‌ای که خزانه برای BoxTotals::CASH دارد.
     */
    private static function cashSettlementLines(): array
    {
        $out = [];
        $rows = DB::table('settlements')
            ->leftJoin('contacts', 'contacts.id', '=', 'settlements.contact_id')
            ->where(fn ($q) => $q->where('settlements.method', PaymentMethod::CASH)
                ->orWhereRaw("json_contains(settlements.allocations, json_object('method', ?))", [PaymentMethod::CASH]))
            ->select('settlements.id', 'settlements.direction', 'settlements.method', 'settlements.amount',
                'settlements.allocations', 'settlements.date', 'settlements.created_at', 'contacts.name as who')
            ->orderBy('settlements.id')
            ->get();

        foreach ($rows as $s) {
            $sign = $s->direction === 'out' ? -1 : 1;
            $at = $s->date ?? $s->created_at;
            $title = ($sign > 0 ? 'دریافتِ نقدی' : 'پرداختِ نقدی').self::who($s->who, $sign > 0 ? 'از' : 'به');
            $ref = ['kind' => 'settlement', 'id' => (int) $s->id];
            $allocations = self::decode($s->allocations);

            if (isset($allocations[0]['method'])) {
                foreach ($allocations as $line) {
                    if (($line['method'] ?? '') === PaymentMethod::CASH) {
                        $out[] = self::line($at, $title, $sign * (float) ($line['amount'] ?? 0), 'تسویه', $ref);
                    }
                }

                continue;
            }
            if (($s->method ?? '') === PaymentMethod::CASH) {
                $out[] = self::line($at, $title, $sign * (float) $s->amount, 'تسویه', $ref);
            }
        }

        return $out;
    }

    /** خطوطِ تسویه‌ای که از یک پوزِ مشخص رد شده‌اند (برای گردشِ پوز) */
    private static function posSettlementLines(int $posId): array
    {
        $out = [];
        $rows = DB::table('settlements')
            ->leftJoin('contacts', 'contacts.id', '=', 'settlements.contact_id')
            ->where(fn ($q) => $q->where('settlements.pos_device_id', $posId)
                ->orWhereRaw("json_contains(settlements.allocations, json_object('posDeviceId', ?))", [$posId])
                ->orWhereRaw("json_contains(settlements.allocations, json_object('posDeviceId', ?))", [(string) $posId]))
            ->select('settlements.direction', 'settlements.amount', 'settlements.allocations',
                'settlements.pos_device_id', 'settlements.date', 'settlements.created_at', 'contacts.name as who')
            ->get();

        foreach ($rows as $s) {
            $sign = $s->direction === 'out' ? -1 : 1;
            $at = $s->date ?? $s->created_at;
            $title = ($sign > 0 ? 'دریافت با پوز' : 'برگشت از پوز').self::who($s->who, $sign > 0 ? 'از' : 'به');
            // مثلِ خزانه: تسویه‌ی تک‌روشیِ پوزی کلِ مبلغ است و خطوطش خوانده نمی‌شود
            if ($s->pos_device_id) {
                if ((int) $s->pos_device_id === $posId) {
                    $out[] = self::line($at, $title, $sign * (float) $s->amount, 'تسویه');
                }

                continue;
            }
            foreach (self::decode($s->allocations) as $line) {
                if ((string) ($line['posDeviceId'] ?? '') === (string) $posId) {
                    $out[] = self::line($at, $title, $sign * (float) ($line['amount'] ?? 0), 'تسویه');
                }
            }
        }

        return $out;
    }

    /**
     * معاملاتِ ریالیِ قطعیِ بازار که از این صندوق رد شده‌اند — همان قاعده‌ی
     * MarketCashLedger. حسابِ خالی یعنی صندوقِ نقد، که فقط روشِ «کش» به آن می‌رسد.
     */
    private static function marketLines(?int $accountId): array
    {
        $cashIds = DB::table('products')->where('category', 'cash')->pluck('id')->all();
        if (! $cashIds) {
            return [];
        }

        $rows = DB::table('transactions')
            ->leftJoin('contacts', 'contacts.id', '=', 'transactions.contact_id')
            ->where('transactions.scope', 'market')
            ->where('transactions.status', 'paid')
            ->whereIn('transactions.product_id', $cashIds)
            ->when(
                $accountId,
                fn ($q) => $q->where('transactions.bank_account_id', $accountId)
                    ->where(fn ($w) => $w->whereNull('transactions.payment_kind')
                        ->orWhereNotIn('transactions.payment_kind', [PaymentMethod::CURRENT, PaymentMethod::CASH])),
                fn ($q) => $q->where('transactions.payment_kind', PaymentMethod::CASH),
            )
            ->selectRaw('transactions.mode, transactions.quantity, coalesce(transactions.date, transactions.created_at) as at, contacts.name as who')
            ->get();

        return $rows->map(fn ($t) => self::line(
            $t->at,
            ($t->mode === ProductType::MODE_RECEIVE ? 'دریافتِ ریالی' : 'پرداختِ ریالی').self::who($t->who, $t->mode === ProductType::MODE_RECEIVE ? 'از' : 'به'),
            ($t->mode === ProductType::MODE_RECEIVE ? 1 : -1) * (float) $t->quantity,
            'بازار',
        ))->all();
    }

    /**
     * کارگاه: بیعانه و تسویه‌ی نهایی (ورودی) و پرداختی به کارگاه (خروجی) — همان
     * قاعده‌ی WorkshopLedger. حسابِ خالی یعنی صندوقِ نقد.
     */
    private static function workshopLines(?int $accountId): array
    {
        $out = [];
        $onBox = fn (string $column) => fn ($q) => $accountId ? $q->where($column, $accountId) : $q->whereNull($column);
        foreach (['deposit' => 'بیعانه‌ی کارگاه', 'final_amount' => 'تسویه‌ی کارگاه'] as $col => $label) {
            $prefix = $col === 'deposit' ? 'deposit' : 'final';
            $method = $prefix.'_method';
            $settles = $prefix.'_pos_settles_at';
            $rows = DB::table('workshops')
                ->where($onBox($prefix.'_account_id'))
                ->where($col, '>', 0)
                ->where(fn ($q) => $q->whereNull($method)->orWhereNotIn($method, PaymentMethod::NOT_IN_OUR_BOX))
                ->where(fn ($q) => $q->whereNull($settles)->orWhere($settles, '<=', now()))
                ->select('customer_name', $col.' as v', 'created_at', 'delivered_at')
                ->get();
            foreach ($rows as $w) {
                $at = $col === 'deposit' ? $w->created_at : ($w->delivered_at ?? $w->created_at);
                $out[] = self::line($at, "{$label}: {$w->customer_name}", (float) $w->v, 'کارگاه');
            }
        }

        $paid = DB::table('workshops')->where($onBox('paid_account_id'))->where('paid_amount', '>', 0)
            ->select('workshop_name', 'customer_name', 'paid_amount', 'in_shop_at', 'created_at')->get();
        foreach ($paid as $w) {
            $out[] = self::line($w->in_shop_at ?? $w->created_at, "پرداخت به کارگاه {$w->workshop_name} (کارِ {$w->customer_name})", -(float) $w->paid_amount, 'کارگاه');
        }

        return $out;
    }

    /** پرداختِ بدهی به کارگاه/آزمایشگاه — همان قاعده‌ی WorkshopLedger::debtPayments */
    private static function debtPaymentLines(string $table, string $names, string $fk, string $label, ?int $accountId): array
    {
        $rows = DB::table($table)
            ->leftJoin($names, "{$names}.id", '=', "{$table}.{$fk}")
            ->where(fn ($q) => $accountId
                ? $q->where("{$table}.bank_account_id", $accountId)
                : $q->whereNull("{$table}.bank_account_id"))
            ->where("{$table}.amount", '>', 0)
            ->where(fn ($q) => $q->whereNull("{$table}.method")->orWhereNotIn("{$table}.method", PaymentMethod::NOT_IN_OUR_BOX))
            ->selectRaw("{$table}.amount, coalesce({$table}.date, {$table}.created_at) as at, {$names}.name as who")
            ->get();

        return $rows->map(fn ($p) => self::line($p->at, "پرداختِ بدهیِ {$label} {$p->who}", -(float) $p->amount, $label))->all();
    }

    /**
     * پرداخت‌هایی که برای پرداختنی‌های جاری از این صندوق شده‌اند. حسابِ خالی یعنی
     * صندوقِ نقد — همان قاعده‌ی خزانه که خطِ بی‌حساب را روی صندوق می‌نشاند.
     */
    private static function currentPaymentLines(?int $accountId): array
    {
        $out = [];
        $rows = DB::table('current_payments')
            ->when($accountId, fn ($q) => $q->where(fn ($w) => $w
                ->whereRaw("json_contains(payments, json_object('accountId', ?))", [$accountId])
                ->orWhereRaw("json_contains(payments, json_object('accountId', ?))", [(string) $accountId])))
            ->whereNotNull('payments')
            ->select('contact_name', 'payments', 'updated_at')
            ->get();

        foreach ($rows as $row) {
            foreach (self::decode($row->payments) as $pay) {
                $amount = (float) ($pay['amount'] ?? 0);
                $on = (string) ($pay['accountId'] ?? '');
                if ($amount > 0 && $on === (string) ($accountId ?? '')) {
                    $out[] = self::line($pay['date'] ?? $row->updated_at, "پرداختِ پرداختنیِ جاری: {$row->contact_name}", -$amount, 'پرداختنی جاری');
                }
            }
        }

        return $out;
    }

    // ──────────────────── ریزِ یک روشِ پرداخت ────────────────────

    /** تسویه‌هایی که (تک‌روشی یا در یکی از خطوطشان) با این روش انجام شده‌اند */
    private static function methodSettlementLines(string $method): array
    {
        $out = [];
        $rows = DB::table('settlements')
            ->leftJoin('contacts', 'contacts.id', '=', 'settlements.contact_id')
            ->where(fn ($q) => $q->where('settlements.method', $method)
                ->orWhereRaw("json_contains(settlements.allocations, json_object('method', ?))", [$method]))
            ->select('settlements.id', 'settlements.direction', 'settlements.method', 'settlements.amount',
                'settlements.allocations', 'settlements.date', 'settlements.created_at', 'contacts.name as who')
            ->orderBy('settlements.id')
            ->get();

        foreach ($rows as $s) {
            $sign = $s->direction === 'out' ? -1 : 1;
            $at = $s->date ?? $s->created_at;
            $title = ($sign > 0 ? 'دریافت' : 'پرداخت').self::who($s->who, $sign > 0 ? 'از' : 'به');
            $ref = ['kind' => 'settlement', 'id' => (int) $s->id];
            $allocations = self::decode($s->allocations);

            if (isset($allocations[0]['method'])) {
                foreach ($allocations as $line) {
                    if (($line['method'] ?? '') === $method) {
                        $out[] = self::line($at, $title, $sign * (float) ($line['amount'] ?? 0), 'تسویه', $ref);
                    }
                }

                continue;
            }
            if (($s->method ?? '') === $method) {
                $out[] = self::line($at, $title, $sign * (float) $s->amount, 'تسویه', $ref);
            }
        }

        return $out;
    }

    /** ریزمعاملاتی که روشِ پرداختشان همین بوده (ریالی و غیرریالی) */
    private static function methodTradeLines(string $method): array
    {
        $rows = DB::table('transactions')
            ->leftJoin('contacts', 'contacts.id', '=', 'transactions.contact_id')
            ->where('transactions.payment_kind', $method)
            ->where('transactions.status', 'paid')
            /*
             | ردیفِ آینه‌ی یک تسویه شمرده نمی‌شود.
             |
             | «مشتری به همکار» دو رکورد می‌سازد: خودِ تسویه (سمتِ مشتری) و یک
             | ریزمعامله در معاملاتِ همکار که همان پول را نشان می‌دهد. هر دو
             | شمرده می‌شدند و جمعِ این روش دو برابرِ واقعیت درمی‌آمد — یک
             | «مشتری به همکار»ِ ۱۰ میلیاردی در گزارش ۲۰ میلیارد دیده می‌شد.
             | خودِ تسویه در methodSettlementLines آمده، پس آینه‌اش کنار می‌رود.
             */
            ->whereRaw("json_extract(transactions.`values`, '$.settlementId') is null")
            ->selectRaw('transactions.mode, transactions.base_type, transactions.amount, transactions.quantity,
                transactions.product_name, coalesce(transactions.date, transactions.created_at) as at, contacts.name as who')
            ->get();

        return $rows->map(function ($t) {
            $in = in_array($t->mode, [ProductType::MODE_RECEIVE, ProductType::MODE_SELL], true);
            $value = $t->base_type === 'cash' ? (float) $t->quantity : (float) $t->amount;

            return self::line($t->at, "{$t->mode} {$t->product_name}".self::who($t->who), ($in ? 1 : -1) * $value, 'معامله');
        })->all();
    }

    /** بیعانه و تسویه‌ی نهاییِ کارگاه که با این روش گرفته شده‌اند */
    private static function methodWorkshopLines(string $method): array
    {
        $out = [];
        foreach (['deposit' => 'بیعانه‌ی کارگاه', 'final_amount' => 'تسویه‌ی کارگاه'] as $col => $label) {
            $prefix = $col === 'deposit' ? 'deposit' : 'final';
            $rows = DB::table('workshops')
                ->where($prefix.'_method', $method)
                ->where($col, '>', 0)
                ->select('customer_name', $col.' as v', 'created_at', 'delivered_at')
                ->get();
            foreach ($rows as $w) {
                $at = $col === 'deposit' ? $w->created_at : ($w->delivered_at ?? $w->created_at);
                $out[] = self::line($at, "{$label}: {$w->customer_name}", (float) $w->v, 'کارگاه');
            }
        }

        return $out;
    }

    /** پرداختِ بدهیِ کارگاه/آزمایشگاه با این روش */
    private static function methodDebtLines(string $table, string $names, string $fk, string $label, string $method): array
    {
        $rows = DB::table($table)
            ->leftJoin($names, "{$names}.id", '=', "{$table}.{$fk}")
            ->where("{$table}.method", $method)
            ->where("{$table}.amount", '>', 0)
            ->selectRaw("{$table}.amount, coalesce({$table}.date, {$table}.created_at) as at, {$names}.name as who")
            ->get();

        return $rows->map(fn ($p) => self::line($p->at, "پرداختِ بدهیِ {$label} {$p->who}", -(float) $p->amount, $label))->all();
    }

    /**
     * پولی که از ما بیرون رفته ولی ستونِ «روشِ پرداخت» ندارد: پرداختِ پرداختنیِ
     * جاری و پرداختی به کارگاه. روششان از روی مقصدِ پول فهمیده می‌شود — بی‌حساب
     * یعنی از صندوقِ نقد، و با حساب یعنی حساب‌به‌حساب.
     *
     * بدونِ این‌ها، «ریزِ کش» با موجودیِ صندوقِ نقد نمی‌خواند: پولی که بابتِ
     * تسویه‌ی یک بدهی از صندوق بیرون می‌رود، در صندوق کم می‌شد ولی در فهرستِ
     * «با کش چه شد» دیده نمی‌شد.
     */
    private static function methodOutflowLines(string $method): array
    {
        $byCash = $method === PaymentMethod::CASH;
        if (! $byCash && $method !== PaymentMethod::TRANSFER) {
            return [];
        }

        $out = [];

        $rows = DB::table('current_payments')->whereNotNull('payments')
            ->select('contact_name', 'payments', 'updated_at')->get();
        foreach ($rows as $row) {
            foreach (self::decode($row->payments) as $pay) {
                $amount = (float) ($pay['amount'] ?? 0);
                $onAccount = ! empty($pay['accountId']);
                if ($amount > 0 && $onAccount !== $byCash) {
                    $out[] = self::line($pay['date'] ?? $row->updated_at,
                        "پرداختِ پرداختنیِ جاری: {$row->contact_name}", -$amount, 'پرداختنی جاری');
                }
            }
        }

        $paid = DB::table('workshops')->where('paid_amount', '>', 0)
            ->when($byCash, fn ($q) => $q->whereNull('paid_account_id'), fn ($q) => $q->whereNotNull('paid_account_id'))
            ->select('workshop_name', 'customer_name', 'paid_amount', 'in_shop_at', 'created_at')->get();
        foreach ($paid as $w) {
            $out[] = self::line($w->in_shop_at ?? $w->created_at,
                "پرداخت به کارگاه {$w->workshop_name} (کارِ {$w->customer_name})", -(float) $w->paid_amount, 'کارگاه');
        }

        return $out;
    }

    // ─────────────────────────── کمکی‌ها ───────────────────────────

    /** یک خطِ تسویه روی کدام حسابِ بانکی می‌نشیند؟ (همان addLine خزانه) */
    private static function lineAccount(array $line, object $s): ?int
    {
        $method = $line['method'] ?? '';
        if ($method === PaymentMethod::CASH || $method === PaymentMethod::CURRENT) {
            return null;
        }
        if ($method === PaymentMethod::POS && ! empty($line['posDeviceId'])) {
            static $accounts = null;
            $accounts ??= PosDevice::pluck('bank_account_id', 'id')->all();
            $acc = $accounts[$line['posDeviceId']] ?? null;

            return $acc ? (int) $acc : null;
        }

        return ! empty($line['bankAccountId']) ? (int) $line['bankAccountId'] : null;
    }

    /** پیش‌فیلترِ SQL: فقط تسویه‌هایی که به این حساب یا پوزهایش اشاره دارند */
    private static function accountFilter(int $accountId, array $posIds): callable
    {
        return function ($q) use ($accountId, $posIds) {
            $q->whereRaw("json_contains(settlements.allocations, json_object('bankAccountId', ?))", [$accountId])
                ->orWhereRaw("json_contains(settlements.allocations, json_object('bankAccountId', ?))", [(string) $accountId]);
            foreach ($posIds as $pid) {
                $q->orWhereRaw("json_contains(settlements.allocations, json_object('posDeviceId', ?))", [(int) $pid])
                    ->orWhereRaw("json_contains(settlements.allocations, json_object('posDeviceId', ?))", [(string) $pid]);
            }
            if ($posIds) {
                $q->orWhereIn('settlements.pos_device_id', $posIds);
            }
        };
    }

    /**
     * $ref: اگر این خط از رکوردی می‌آید که پاک‌کردنش مسیرِ خودش را دارد (فعلاً فقط
     * تسویه)، شناسه‌اش همراهِ خط می‌رود تا بشود از همان‌جا حذفش کرد.
     */
    private static function line(mixed $at, string $title, float $amount, string $source, ?array $ref = null): array
    {
        return [
            'date' => $at ? Carbon::parse($at)->toISOString() : null,
            'title' => $title,
            'amount' => $amount,
            'source' => $source,
            'ref' => $ref,
        ];
    }

    private static function who(?string $name, string $prep = 'با'): string
    {
        return $name ? " {$prep} {$name}" : '';
    }

    /** جدیدترین اول؛ جمع روی همه‌ی خطوط، ولی فقط تعدادی از آن‌ها برگردانده می‌شود */
    private static function summarize(array $lines): array
    {
        $lines = array_values(array_filter($lines, fn ($l) => abs($l['amount']) > 1e-6));
        usort($lines, fn ($a, $b) => strcmp((string) $b['date'], (string) $a['date']));

        return [
            'balance' => array_sum(array_column($lines, 'amount')),
            'count' => count($lines),
            'lines' => array_slice($lines, 0, self::LIMIT),
        ];
    }

    private static function decode(mixed $json): array
    {
        if (is_array($json)) {
            return $json;
        }
        $decoded = is_string($json) ? json_decode($json, true) : null;

        return is_array($decoded) ? $decoded : [];
    }
}
