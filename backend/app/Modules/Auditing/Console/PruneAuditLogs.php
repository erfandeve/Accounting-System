<?php

namespace App\Modules\Auditing\Console;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * پاک‌سازیِ دوره‌ایِ گزارشِ فعالیت‌ها.
 *
 * مدتِ نگهداری از AUDIT_RETENTION_DAYS خوانده می‌شود (پیش‌فرض ۳۶۵ روز).
 * مستقیم روی کوئری کار می‌کند تا از قلابِ «حذف ممنوع» مدل رد شود — این تنها
 * راهِ مجازِ حذف است و از طریقِ API در دسترس نیست.
 */
class PruneAuditLogs extends Command
{
    protected $signature = 'audit:prune {--days= : مدتِ نگهداری به روز}';

    protected $description = 'حذفِ گزارش‌های فعالیتِ قدیمی‌تر از مدتِ نگهداری';

    public function handle(): int
    {
        $days = (int) ($this->option('days') ?: config('goldshop.auditing.retention_days', 365));
        if ($days < 30) {
            $this->error('مدتِ نگهداری نباید کمتر از ۳۰ روز باشد.');

            return self::FAILURE;
        }

        $cutoff = now()->subDays($days);
        $total = 0;
        // تکه‌تکه حذف می‌شود تا روی جدولِ بزرگ قفلِ طولانی نسازد
        do {
            $n = DB::table('audit_logs')->where('created_at', '<', $cutoff)->limit(2000)->delete();
            $total += $n;
        } while ($n > 0);

        $this->info("پاک شد: {$total} سطر (قدیمی‌تر از {$days} روز)");

        return self::SUCCESS;
    }
}
