<?php

namespace App\Modules\Media\Console;

use App\Modules\Media\Services\AttachmentService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Throwable;

/**
 * انتقالِ عکس‌های قدیمیِ base64 از داخلِ ردیف‌ها به فضای ذخیره‌سازی.
 *
 * هر رشته‌ای که با data:image شروع شود — در هر عمقی از JSON — به فایل تبدیل و
 * با نشانیِ دائمی‌اش جایگزین می‌شود. چون خروجی هم یک رشته است، هیچ کدِ نمایشی
 * لازم نیست عوض شود.
 *
 * دوباره اجرا کردنش بی‌ضرر است: ردیفی که دیگر data:image ندارد رد می‌شود، و
 * عکسِ تکراری هم به‌خاطر چک‌سام فایلِ تازه نمی‌سازد.
 */
class ImportInlineImages extends Command
{
    protected $signature = 'attachments:import-inline
        {--dry-run : فقط گزارش بده، چیزی را عوض نکن}
        {--chunk=50 : چند ردیف در هر دور}';

    protected $description = 'انتقالِ عکس‌های base64 از داخلِ دیتابیس به فضای ذخیره‌سازی';

    /**
     * ستون‌هایی که ممکن است عکس داشته باشند.
     * ['جدول' => ['ستون' => 'json'|'string', ...]]
     */
    private const TARGETS = [
        'settlements' => ['allocations' => 'json'],
        'current_payments' => ['payments' => 'json'],
        'transactions' => ['values' => 'json'],
        'archived_transactions' => ['values' => 'json'],
        'investment_ops' => ['params' => 'json'],
        'investment_logs' => ['meta' => 'json'],
        'workshops' => ['image' => 'string'],
        'archived_jobs' => ['payload' => 'json'],
        'labs' => ['image' => 'string'],
    ];

    private int $images = 0;

    private int $bytesFreed = 0;

    private int $failures = 0;

    /** ردیفی که همین حالا رویش کار می‌کنیم — فقط برای پیامِ خطا */
    private string $where = '';

    /** @var array<int, string> ردیف‌هایی که عکسشان خوانده نشد */
    private array $skipped = [];

    public function handle(): int
    {
        $dry = (bool) $this->option('dry-run');
        $chunk = max(1, (int) $this->option('chunk'));

        if ($dry) {
            $this->warn('حالتِ آزمایشی — هیچ چیزی نوشته نمی‌شود.');
        }

        foreach (self::TARGETS as $table => $columns) {
            if (! DB::getSchemaBuilder()->hasTable($table)) {
                continue;
            }
            foreach ($columns as $column => $kind) {
                if (! DB::getSchemaBuilder()->hasColumn($table, $column)) {
                    continue;
                }
                $this->sweep($table, $column, $kind, $chunk, $dry);
            }
        }

        $this->newLine();
        $this->info(sprintf(
            '%s عکس منتقل شد و حدود %s مگابایت از ردیف‌های دیتابیس آزاد شد.',
            number_format($this->images),
            number_format($this->bytesFreed / 1048576, 1),
        ));
        if ($this->failures > 0) {
            $this->newLine();
            $this->warn("{$this->failures} مورد خوانده نشد و دست‌نخورده باقی ماند (معمولاً داده‌ی آزمایشی یا SVG):");
            foreach (array_unique($this->skipped) as $where) {
                $this->line('  • '.$where);
            }
        }

        return self::SUCCESS;
    }

    /** یک ستون را دوره می‌کند و عکس‌های درونش را بیرون می‌برد. */
    private function sweep(string $table, string $column, string $kind, int $chunk, bool $dry): void
    {
        $query = DB::table($table)->select('id', $column)
            ->where($column, 'like', '%data:image%')
            ->orderBy('id');

        $total = (clone $query)->count();
        if ($total === 0) {
            return;
        }

        $this->line("▸ {$table}.{$column} — {$total} ردیف");
        $bar = $this->output->createProgressBar($total);

        // با ابتدای جدول شروع می‌کنیم و هر بار از آخرین شناسه جلو می‌رویم؛
        // چون ردیف‌ها را همین‌جا عوض می‌کنیم، صفحه‌بندی با offset جا می‌انداخت.
        $lastId = 0;
        while (true) {
            $rows = (clone $query)->where('id', '>', $lastId)->limit($chunk)->get();
            if ($rows->isEmpty()) {
                break;
            }

            foreach ($rows as $row) {
                $lastId = $row->id;
                $this->convertRow($table, $column, $kind, $row, $dry);
                $bar->advance();
            }
        }

        $bar->finish();
        $this->newLine();
    }

    private function convertRow(string $table, string $column, string $kind, object $row, bool $dry): void
    {
        $this->where = "{$table}#{$row->id}";

        $raw = $row->{$column};
        if (! is_string($raw) || ! str_contains($raw, 'data:image')) {
            return;
        }

        $before = strlen($raw);

        if ($kind === 'string') {
            $url = $this->toUrl($raw, $dry);
            $new = $url ?? $raw;
        } else {
            $decoded = json_decode($raw, true);
            if (! is_array($decoded)) {
                return;
            }
            $new = json_encode($this->walk($decoded, $dry), JSON_UNESCAPED_UNICODE);
        }

        if ($new === $raw) {
            return;
        }

        $this->bytesFreed += $before - strlen((string) $new);

        if (! $dry) {
            DB::table($table)->where('id', $row->id)->update([$column => $new]);
        }
    }

    /** هر رشته‌ی data:image را در هر عمقی پیدا و جایگزین می‌کند. */
    private function walk(array $node, bool $dry): array
    {
        foreach ($node as $key => $value) {
            if (is_array($value)) {
                $node[$key] = $this->walk($value, $dry);
            } elseif (is_string($value) && str_starts_with($value, 'data:image')) {
                $node[$key] = $this->toUrl($value, $dry) ?? $value;
            }
        }

        return $node;
    }

    /** یک data URL → فایل + نشانیِ دائمی. در حالتِ آزمایشی فقط می‌شمارد. */
    private function toUrl(string $dataUrl, bool $dry): ?string
    {
        if ($dry) {
            $this->images++;

            return 'https://…/api/attachments/dry-run';
        }

        try {
            $attachment = AttachmentService::storeDataUrl($dataUrl);
            if (! $attachment) {
                $this->failures++;
                $this->skipped[] = $this->where;

                return null;
            }
            $this->images++;

            return $attachment->url();
        } catch (Throwable $e) {
            $this->failures++;
            $this->skipped[] = $this->where.' — '.$e->getMessage();

            return null;
        }
    }
}
