<?php

namespace App\Modules\Auditing\Support;

use App\Modules\Auditing\Models\AuditLog;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;
use Throwable;

/**
 * ثبتِ گزارشِ فعالیت.
 *
 * دو راه دارد:
 *   ۱) خودکار — تریتِ Auditable روی مدل‌ها (ساخت/ویرایش/حذف)
 *   ۲) دستی  — Auditor::record() برای کارهایی که یک «رویداد» هستند نه یک رکورد
 *              (ورود، خروج، پرداختِ فاکتور، بازگشت به پیش‌نویس و…)
 *
 * هیچ‌وقت شکست نمی‌خورد: اگر ثبتِ لاگ به هر دلیلی خطا بدهد، عملیاتِ اصلی
 * نباید متوقف شود.
 */
class Auditor
{
    /** کلیدهایی که هرگز نباید در لاگ بنشینند. */
    private const SECRET_KEYS = [
        'password', 'password_confirmation', 'current_password', 'new_password',
        'token', 'access_token', 'refresh_token', 'api_key', 'apikey',
        'secret', 'remember_token', 'authorization',
    ];

    /** فیلدهایی که ارزشِ لاگ ندارند و فقط شلوغی می‌کنند. */
    private const NOISE_KEYS = ['created_at', 'updated_at'];

    /** طولِ بیشینه‌ی یک مقدارِ متنی در لاگ (عکسِ base64 و متن‌های بلند کوتاه می‌شوند). */
    private const MAX_VALUE_LEN = 300;

    private static bool $enabled = true;

    /** خاموش‌کردنِ موقت (مثلاً هنگامِ seed یا مهاجرتِ داده). */
    public static function without(callable $fn): mixed
    {
        $prev = self::$enabled;
        self::$enabled = false;
        try {
            return $fn();
        } finally {
            self::$enabled = $prev;
        }
    }

    public static function enabled(): bool
    {
        return self::$enabled;
    }

    /**
     * ثبتِ یک رویداد.
     *
     * @param  array<string,mixed>|null  $before
     * @param  array<string,mixed>|null  $after
     * @param  array<string,mixed>  $context
     */
    public static function record(
        string $action,
        ?string $entityType = null,
        int|string|null $entityId = null,
        ?string $summary = null,
        ?array $before = null,
        ?array $after = null,
        array $context = [],
    ): void {
        if (! self::$enabled) {
            return;
        }

        try {
            $user = Auth::user();
            $req = request();

            AuditLog::create([
                'user_id' => $user?->id,
                'user_name' => $user?->name ?? $user?->username,
                'user_role' => $user?->role,
                'action' => $action,
                'entity_type' => $entityType,
                'entity_id' => $entityId !== null ? (string) $entityId : null,
                'summary' => $summary ? Str::limit($summary, 250, '…') : null,
                'before' => $before ? self::clean($before) : null,
                'after' => $after ? self::clean($after) : null,
                'context' => $context ? self::clean($context) : null,
                'ip' => $req?->ip(),
                'user_agent' => $req ? Str::limit((string) $req->userAgent(), 250, '') : null,
                'method' => $req?->method(),
                'route' => $req ? Str::limit($req->path(), 150, '') : null,
            ]);
        } catch (Throwable $e) {
            // لاگ نباید هیچ‌وقت جلوی کارِ اصلی را بگیرد
            report($e);
        }
    }

    /** ثبتِ ساخت/ویرایش/حذفِ یک مدل با تفاوت‌گیری. */
    public static function model(Model $model, string $action, ?array $before = null, ?array $after = null): void
    {
        self::record(
            action: $action,
            entityType: class_basename($model),
            entityId: $model->getKey(),
            summary: self::describe($model, $action),
            before: $before,
            after: $after,
            context: self::contextOf($model),
        );
    }

    /**
     * پاک‌سازیِ داده پیش از ذخیره: حذفِ اسرار، کوتاه‌کردنِ مقادیرِ بلند
     * (مثلِ عکسِ base64) و انداختنِ فیلدهای بی‌ارزش.
     */
    public static function clean(array $data, int $depth = 0): array
    {
        $out = [];
        foreach ($data as $key => $value) {
            $lower = Str::lower((string) $key);

            if (in_array($lower, self::NOISE_KEYS, true)) {
                continue;
            }
            // اسرار هرگز ذخیره نمی‌شوند
            $isSecret = false;
            foreach (self::SECRET_KEYS as $secret) {
                if (str_contains($lower, $secret)) {
                    $isSecret = true;
                    break;
                }
            }
            if ($isSecret) {
                $out[$key] = '[محرمانه]';
                continue;
            }

            if (is_array($value)) {
                $out[$key] = $depth < 3 ? self::clean($value, $depth + 1) : '[…]';
                continue;
            }
            if (is_string($value)) {
                // عکس‌ها به‌صورت data URL می‌آیند؛ فقط نشانه‌شان می‌ماند
                if (str_starts_with($value, 'data:')) {
                    $out[$key] = '[تصویر]';
                    continue;
                }
                // ستون‌های json خام رشته‌اند؛ باز می‌شوند تا کلیدهای داخلشان
                // (مثلِ عکس یا رمز) هم پاک‌سازی شوند.
                $trimmed = ltrim($value);
                if ($depth < 3 && ($trimmed !== '' && ($trimmed[0] === '{' || $trimmed[0] === '['))) {
                    $decoded = json_decode($value, true);
                    if (is_array($decoded)) {
                        $out[$key] = self::clean($decoded, $depth + 1);
                        continue;
                    }
                }
                $out[$key] = mb_strlen($value) > self::MAX_VALUE_LEN
                    ? mb_substr($value, 0, self::MAX_VALUE_LEN).'…'
                    : $value;
                continue;
            }
            $out[$key] = $value;
        }

        return $out;
    }

    /** شرحِ خوانا برای فهرستِ گزارش‌ها. */
    private static function describe(Model $model, string $action): string
    {
        $verb = match ($action) {
            'created' => 'ثبت',
            'updated' => 'ویرایش',
            'deleted' => 'حذف',
            default => $action,
        };
        $type = self::LABELS[class_basename($model)] ?? class_basename($model);
        $name = self::nameOf($model);

        return trim("{$verb} {$type}".($name ? ": {$name}" : ''));
    }

    /** نامِ فارسیِ هر جدول برای نمایش. */
    public const LABELS = [
        'Transaction' => 'ریزمعامله',
        'Contact' => 'مخاطب',
        'Product' => 'محصول',
        'ProductCategory' => 'دسته‌ی محصول',
        'Settlement' => 'تسویه',
        'CurrentPayment' => 'پرداختنی جاری',
        'Investment' => 'سرمایه‌گذاری',
        'InvestmentOp' => 'عملیات سرمایه‌گذاری',
        'InvestmentLog' => 'ریز تراکنش سرمایه‌گذاری',
        'Workshop' => 'کارگاه',
        'WorkshopName' => 'نام کارگاه',
        'WorkshopPayment' => 'پرداخت به کارگاه',
        'Lab' => 'آزمایشگاه',
        'LabName' => 'نام آزمایشگاه',
        'LabPayment' => 'پرداخت به آزمایشگاه',
        'BankAccount' => 'حساب بانکی',
        'PosDevice' => 'دستگاه پوز',
        'Expense' => 'هزینه',
        'User' => 'کاربر',
        'InventoryDeposit' => 'سپرده‌ی موجودی',
        'InventoryAdjustment' => 'تعدیل موجودی',
        'ArchivedTransaction' => 'بایگانی ریزمعامله',
        'ArchivedJob' => 'بایگانی کارگاه/آزمایشگاه',
    ];

    /** بهترین «نام» برای یک رکورد. */
    private static function nameOf(Model $m): string
    {
        foreach (['name', 'title', 'product_name', 'customer_name', 'contact_name', 'username'] as $f) {
            if (! empty($m->{$f})) {
                return (string) $m->{$f};
            }
        }

        return '';
    }

    /** اطلاعاتِ کمکی برای جست‌وجو (مخاطب، فاکتور، مبلغ). */
    private static function contextOf(Model $m): array
    {
        $ctx = [];
        foreach (['contact_id', 'invoice_group', 'invoice_name', 'scope', 'status', 'amount', 'quantity'] as $f) {
            if ($m->getAttribute($f) !== null) {
                $ctx[$f] = $m->getAttribute($f);
            }
        }

        return $ctx;
    }
}
