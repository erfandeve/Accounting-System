<?php

namespace App\Modules\Auditing\Concerns;

use App\Modules\Auditing\Support\Auditor;

/**
 * هر مدلی که این تریت را داشته باشد، ساخت/ویرایش/حذفش خودکار در گزارشِ
 * فعالیت‌ها ثبت می‌شود — فرقی ندارد از کدام کنترلر یا سرویس انجام شده باشد.
 *
 * در ویرایش فقط فیلدهای واقعاً تغییرکرده ذخیره می‌شوند، نه کلِ رکورد.
 */
trait Auditable
{
    public static function bootAuditable(): void
    {
        static::created(function ($model) {
            Auditor::model($model, 'created', null, $model->getAttributes());
        });

        static::updated(function ($model) {
            $changes = $model->getChanges();
            unset($changes['updated_at']);
            if (! $changes) {
                return;   // چیزی واقعاً عوض نشده
            }
            $before = [];
            foreach (array_keys($changes) as $k) {
                $before[$k] = $model->getOriginal($k);
            }
            Auditor::model($model, 'updated', $before, $changes);
        });

        static::deleted(function ($model) {
            Auditor::model($model, 'deleted', $model->getOriginal(), null);
        });
    }
}
