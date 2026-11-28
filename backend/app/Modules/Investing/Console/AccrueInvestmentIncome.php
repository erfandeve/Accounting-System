<?php

namespace App\Modules\Investing\Console;

use App\Modules\Investing\Services\InvestmentService;
use Illuminate\Console\Command;

/**
 * انباشتِ سودِ سرمایه‌گذاری‌ها.
 *
 * زمان‌بند هر پنج دقیقه اجرایش می‌کند؛ accrue خودش ماه‌های سپری‌شده را جبران
 * می‌کند، پس اجرای مکرر باعث محاسبه‌ی مضاعف نمی‌شود.
 */
class AccrueInvestmentIncome extends Command
{
    protected $signature = 'investments:accrue';

    protected $description = 'انباشت خردخردِ سود سرمایه‌گذاری‌های فعال تا لحظه‌ی جاری';

    public function handle(): int
    {
        ['count' => $count, 'added' => $added] = InvestmentService::accrueAll();

        $this->info("سود {$count} سرمایه‌گذاری به‌روزرسانی شد (مجموع افزوده: ".round($added).').');

        return self::SUCCESS;
    }
}
