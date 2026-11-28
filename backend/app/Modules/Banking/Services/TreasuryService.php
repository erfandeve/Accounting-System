<?php

namespace App\Modules\Banking\Services;

use App\Modules\Banking\Models\BankAccount;
use App\Modules\Banking\Models\PosDevice;
use App\Modules\Laboratory\Services\LabLedger;
use App\Modules\Shared\Support\BoxTotals;
use App\Modules\Shared\Support\DerivedCache;
use App\Modules\Shared\Support\PaymentMethod;
use App\Modules\Shared\Support\ProductType;
use App\Modules\Trading\Services\MarketCashLedger;
use App\Modules\Workshops\Services\WorkshopLedger;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * خزانه: پولِ ما کجاست — صندوقِ نقد، هر حسابِ بانکی و هر دستگاهِ پوز.
 *
 * هر ماژولی که پول جابه‌جا می‌کند سهمِ خودش را به‌صورت BoxTotals اعلام می‌کند و
 * اینجا فقط جمع می‌شود؛ افزودنِ یک منبعِ جدیدِ پول یعنی یک ledger تازه، نه
 * دست‌بردن در دلِ این کلاس.
 *
 * جایی که داده ستونی است، جمع در SQL انجام می‌شود. جاهایی که خطوطِ پرداخت داخلِ
 * یک ستونِ JSON نشسته‌اند (تسویه و پرداختنیِ جاری) منطق در PHP می‌ماند — ولی
 * ردیف‌ها دسته‌دسته خوانده می‌شوند، پس حافظه با تعدادِ فیش‌ها رشد نمی‌کند.
 */
class TreasuryService
{
    /** چند ردیف در هر دورِ خواندنِ ستون‌های JSON */
    private const CHUNK = 500;

    /**
     * موجودیِ هر صندوق: صندوقِ نقد + هر حسابِ بانکی.
     * دریافت (ورودی) اضافه می‌کند و پرداخت (خروجی) کم.
     *
     * @return array<int, array{id: string, title: string, kind: string, balance: float}>
     */
    public static function boxes(): array
    {
        return DerivedCache::remember('boxes', self::calculateBoxes(...));
    }

    /** @return array<int, array{id: string, title: string, kind: string, balance: float}> */
    private static function calculateBoxes(): array
    {
        $totals = (new BoxTotals)
            ->merge(self::settlementScan()['boxes'])
            ->merge(MarketCashLedger::boxTotals())
            ->merge(WorkshopLedger::boxTotals())
            ->merge(LabLedger::boxTotals())
            ->merge(self::currentPaymentTotals());

        $boxes = [[
            'id' => BoxTotals::CASH,
            'title' => 'صندوق نقد',
            'kind' => 'cash',
            'balance' => $totals->get(BoxTotals::CASH),
        ]];

        foreach (BankAccount::all() as $account) {
            $boxes[] = [
                'id' => (string) $account->id,
                'title' => $account->title,
                'kind' => 'account',
                'balance' => $totals->get($account->id),
            ];
        }

        return $boxes;
    }

    /**
     * موجودیِ هر دستگاهِ پوز: جمعِ مبالغی که از راهِ آن دستگاه جابه‌جا شده‌اند.
     *
     * @return array<int, array{id: string, title: string, balance: float}>
     */
    public static function posBalances(): array
    {
        return DerivedCache::remember('pos-balances', self::calculatePosBalances(...));
    }

    /** @return array<int, array{id: string, title: string, balance: float}> */
    private static function calculatePosBalances(): array
    {
        $devices = PosDevice::all();
        if ($devices->isEmpty()) {
            return [];
        }

        $totals = (new BoxTotals)->merge(self::settlementScan()['pos'])
            ->merge(WorkshopLedger::posTotals());

        // معاملاتِ متصل به پوز (در معامله‌ی ریالی، مبلغ در quantity است نه amount)
        $trades = DB::table('transactions')
            ->selectRaw(
                'pos_device_id,
                 sum(case when mode in (?, ?) then 1 else -1 end
                     * case when base_type in (?) then quantity else amount end) as total',
                [ProductType::MODE_RECEIVE, ProductType::MODE_SELL, 'cash'],
            )
            ->whereNotNull('pos_device_id')
            ->groupBy('pos_device_id')
            ->get();
        foreach ($trades as $row) {
            $totals->add($row->pos_device_id, (float) $row->total);
        }

        return $devices->map(fn (PosDevice $d) => [
            'id' => (string) $d->id,
            'title' => $d->title,
            'balance' => $totals->get($d->id),
        ])->values()->all();
    }

    /**
     * گردشِ هر حسابِ بانکی از یک تاریخ به بعد:
     *   ورودی = فروش/دریافتِ متصل به حساب + بیعانه و مبلغِ نهاییِ کارگاه
     *   خروجی = خرید/پرداختِ متصل به حساب
     *
     * @return array<int, array{id: int, title: string, in: float, out: float, net: float}>
     */
    public static function accountFlows(Carbon $since): array
    {
        $rows = [];
        foreach (BankAccount::all() as $account) {
            $rows[$account->id] = ['id' => $account->id, 'title' => $account->title, 'in' => 0.0, 'out' => 0.0];
        }
        if (! $rows) {
            return [];
        }

        foreach (MarketCashLedger::accountFlowsSince($since) as $flow) {
            if (isset($rows[$flow['account']])) {
                $rows[$flow['account']]['in'] += $flow['in'];
                $rows[$flow['account']]['out'] += $flow['out'];
            }
        }

        foreach (WorkshopLedger::inflowsSince($since) as $flow) {
            if (isset($rows[$flow['account']])) {
                $rows[$flow['account']]['in'] += $flow['in'];
            }
        }

        return array_values(array_map(function (array $r) {
            $r['net'] = $r['in'] - $r['out'];

            return $r;
        }, $rows));
    }

    /**
     * یک بار خواندنِ ریز پرداخت‌ها، دو خروجی: سهمشان از صندوق‌ها و سهمشان از
     * دستگاه‌های پوز.
     *
     * پیش از این هر کدام جدول را جدا می‌خواندند؛ با ۱۱۰ هزار ردیف یعنی دو اسکنِ
     * کامل به‌ازای هر بازسازیِ کش. خطوطِ چندروشی داخلِ ستونِ JSON‌اند و نمی‌شود
     * در SQL جمعشان زد، پس ردیف‌ها دسته‌دسته خوانده می‌شوند — ولی فقط یک بار.
     *
     * @return array{boxes: BoxTotals, pos: BoxTotals}
     */
    private static function settlementScan(): array
    {
        // نتیجه در همین درخواست نگه داشته می‌شود تا boxes و posBalances که
        // پشت‌سرِ هم صدا زده می‌شوند، دوباره جدول را نخوانند. کلیدش شماره‌ی نسخه‌ی
        // کش است، پس اگر وسطِ همین درخواست چیزی نوشته شود، دوباره خوانده می‌شود.
        static $scan = [];
        $version = DerivedCache::version();
        if (isset($scan[$version])) {
            return $scan[$version];
        }

        $boxes = new BoxTotals;
        $pos = new BoxTotals;

        self::eachSettlement(function (object $s) use ($boxes, $pos) {
            $sign = self::sign($s);
            $allocations = self::allocations($s);

            // ── سهمِ دستگاه‌های پوز ──
            if ($s->pos_device_id) {
                // تسویه‌ی تک‌روشی با پوز
                $pos->add($s->pos_device_id, $sign * (float) $s->amount);
            } else {
                // خطوطِ «پوز» داخلِ ریز پرداختِ چندروشی
                foreach ($allocations as $line) {
                    if (! empty($line['posDeviceId'])) {
                        $pos->add($line['posDeviceId'], $sign * (float) ($line['amount'] ?? 0));
                    }
                }
            }

            // ── سهمِ صندوق‌ها ──
            $lines = isset($allocations[0]['method']) ? $allocations : [];
            if ($lines) {
                foreach ($lines as $line) {
                    self::addLine($boxes, $line, $sign);
                }

                return;
            }

            if (($s->method ?? '') === PaymentMethod::CASH) {
                $boxes->add(BoxTotals::CASH, $sign * (float) $s->amount);
            } elseif ($s->pos_device_id) {
                $account = self::posAccount($s->pos_device_id);
                if ($account) {
                    $boxes->add($account, $sign * (float) $s->amount);
                }
            }
        });

        return $scan[$version] = ['boxes' => $boxes, 'pos' => $pos];
    }

    /** یک خطِ تسویه → اثرش روی صندوق. «پرداختنی جاری» هنوز پولی جابه‌جا نکرده. */
    private static function addLine(BoxTotals $totals, array $line, int $sign): void
    {
        $method = $line['method'] ?? '';
        $amount = $sign * (float) ($line['amount'] ?? 0);

        if ($method === PaymentMethod::CURRENT) {
            return;
        }
        if ($method === PaymentMethod::CASH) {
            $totals->add(BoxTotals::CASH, $amount);

            return;
        }
        if ($method === PaymentMethod::POS && ! empty($line['posDeviceId'])) {
            $account = self::posAccount($line['posDeviceId']);
            if ($account) {
                $totals->add($account, $amount);
            }

            return;
        }
        if (! empty($line['bankAccountId'])) {
            $totals->add((int) $line['bankAccountId'], $amount);
        }
    }

    /** پرداختِ بدهی‌های جاری از حساب/صندوق (خروجی) — جزئیات داخلِ JSON است. */
    private static function currentPaymentTotals(): BoxTotals
    {
        $totals = new BoxTotals;

        DB::table('current_payments')->select('id', 'payments')
            ->chunkById(self::CHUNK, function ($rows) use ($totals) {
                foreach ($rows as $row) {
                    foreach (self::decode($row->payments) as $pay) {
                        $amount = (float) ($pay['amount'] ?? 0);
                        if ($amount > 0) {
                            $totals->add($pay['accountId'] ?? null, -$amount);
                        }
                    }
                }
            });

        return $totals;
    }

    /**
     * دوره‌کردنِ تسویه‌ها به‌صورت دسته‌ای، فقط با ستون‌های لازم.
     * ستونِ allocations سنگین‌ترین بخش است و بدونِ دسته‌بندی حافظه را پر می‌کرد.
     */
    private static function eachSettlement(callable $handle): void
    {
        $query = DB::table('settlements')
            ->select('id', 'direction', 'method', 'amount', 'allocations', 'pos_device_id')
            ->orderBy('id');

        // chunkById و نه chunk: دومی از OFFSET استفاده می‌کند و برای رسیدن به
        // دسته‌ی n اُم، n×۵۰۰ ردیف را رد می‌کند — با ۱۰۰ هزار ردیف یعنی O(n²).
        $query->chunkById(self::CHUNK, function ($rows) use ($handle) {
            foreach ($rows as $row) {
                $handle($row);
            }
        });
    }

    /** پولی که از یک پوز رد می‌شود، روی حسابِ بانکیِ همان پوز می‌نشیند. */
    private static function posAccount(int|string $posDeviceId): ?int
    {
        // چند دستگاه بیشتر نیست؛ یک بار خوانده و نگه داشته می‌شود تا داخلِ حلقه
        // به‌ازای هر خطِ تسویه یک کوئری نخورد.
        static $accounts = null;
        $accounts ??= PosDevice::pluck('bank_account_id', 'id')->all();

        return $accounts[$posDeviceId] ?? null;
    }

    /** ورودی + ، خروجی − */
    private static function sign(object $s): int
    {
        return $s->direction === 'out' ? -1 : 1;
    }

    private static function allocations(object $s): array
    {
        return self::decode($s->allocations);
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
