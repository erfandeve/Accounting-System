<?php

namespace App\Modules\Auditing\Models;

use Illuminate\Database\Eloquent\Model;
use RuntimeException;

/**
 * یک سطرِ گزارشِ فعالیت. فقط افزودنی است — ویرایش و حذفش در سطحِ مدل بسته شده
 * تا حتی یک اشتباهِ برنامه‌نویسی هم سابقه را دستکاری نکند.
 */
class AuditLog extends Model
{
    public const UPDATED_AT = null;   // فقط created_at

    protected $fillable = [
        'user_id', 'user_name', 'user_role',
        'action', 'entity_type', 'entity_id', 'summary',
        'before', 'after', 'context',
        'ip', 'user_agent', 'method', 'route',
    ];

    protected $casts = [
        'before' => 'array',
        'after' => 'array',
        'context' => 'array',
        'created_at' => 'datetime',
    ];

    protected static function booted(): void
    {
        static::updating(function () {
            throw new RuntimeException('گزارشِ فعالیت قابلِ ویرایش نیست.');
        });
        static::deleting(function () {
            // حذفِ تکی ممنوع؛ پاک‌سازیِ دوره‌ای با دستورِ audit:prune انجام می‌شود
            // که مستقیم روی کوئری کار می‌کند و از این قلاب رد نمی‌شود.
            throw new RuntimeException('گزارشِ فعالیت قابلِ حذف نیست.');
        });
    }
}
