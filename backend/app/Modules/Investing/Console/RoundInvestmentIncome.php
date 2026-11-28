<?php

namespace App\Modules\Investing\Console;

use App\Modules\Investing\Models\Investment;
use App\Modules\Investing\Models\InvestmentLog;
use App\Modules\Investing\Support\IncomeRound;
use App\Modules\Shared\Support\ProductType;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * رند کردنِ درآمدهای ثبت‌شده — یک‌بار، برای ردیف‌های قدیمی.
 *
 * از این به بعد خودِ انباشتِ ماهانه درآمد را رند ذخیره می‌کند؛ این کامند برای
 * سرمایه‌گذاری‌هایی است که پیش از آن ثبت شده‌اند و رقمِ خرده‌دار دارند — همان‌ها
 * که در پنل عددِ گردشده دیده می‌شد ولی در دیتابیس خرده داشت.
 *
 *   php artisan investments:round-income          → فقط گزارش می‌دهد
 *   php artisan investments:round-income --apply  → واقعاً ذخیره می‌کند
 *
 * درآمدِ منفی دست نمی‌خورد و هر تغییر یک ردیفِ بایگانی می‌گذارد تا معلوم باشد
 * چه‌قدر و چرا جابه‌جا شده.
 */
class RoundInvestmentIncome extends Command
{
    protected $signature = 'investments:round-income {--apply : واقعاً ذخیره کن}';

    protected $description = 'درآمدِ سرمایه‌گذاری‌های قدیمی را رند می‌کند (ریالی تا پنج رقمِ آخر، کالایی تا سه رقمِ اعشار)';

    public function handle(): int
    {
        $apply = (bool) $this->option('apply');
        $rows = Investment::query()->orderBy('id')->get();

        $changed = 0;
        $sumCash = 0.0;
        $sumGoods = 0.0;

        foreach ($rows as $inv) {
            $before = (float) $inv->income;
            $after = IncomeRound::apply($inv->base_type, $before);
            $delta = $after - $before;
            if (abs($delta) < 1e-9) {
                continue;
            }

            $changed++;
            if (ProductType::isCash($inv->base_type)) {
                $sumCash += $delta;
            } else {
                $sumGoods += $delta;
            }

            if (! $apply) {
                continue;
            }

            DB::transaction(function () use ($inv, $before, $after, $delta) {
                $inv->income = $after;
                $inv->save();

                InvestmentLog::create([
                    'contact_id' => $inv->contact_id,
                    'investment_id' => $inv->id,
                    'type' => 'income-adjust',
                    'text' => 'رند شدنِ درآمد: '.round($before, 4).' → '.round($after, 4),
                    'meta' => [
                        'amount' => $delta,
                        'why' => 'رند کردنِ درآمد',
                        'before' => $before,
                        'after' => $after,
                        'product' => $inv->product_name,
                        'baseType' => $inv->base_type,
                        'date' => now()->toISOString(),
                    ],
                ]);
            });
        }

        $this->info(($apply ? 'انجام شد' : 'اجرای خشک').": {$changed} سرمایه‌گذاری از {$rows->count()} ردیف");
        $this->info('  افزایشِ ریالی: '.number_format($sumCash).' ریال');
        $this->info('  افزایشِ کالایی: '.round($sumGoods, 4));
        if (! $apply) {
            $this->warn('  برای ذخیره‌ی واقعی: php artisan investments:round-income --apply');
        }

        return self::SUCCESS;
    }
}
