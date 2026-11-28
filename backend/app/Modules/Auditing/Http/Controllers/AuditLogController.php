<?php

namespace App\Modules\Auditing\Http\Controllers;

use App\Modules\Auditing\Support\Auditor;
use App\Http\Controllers\Controller;
use App\Modules\Auditing\Models\AuditLog;
use Illuminate\Http\Request;

/**
 * خواندنِ گزارشِ فعالیت‌ها — فقط سوپرادمین.
 * نوشتن/ویرایش/حذف از طریقِ API ممکن نیست؛ لاگ فقط افزودنی است.
 */
class AuditLogController extends Controller
{
    public function index(Request $r)
    {
        $data = $r->validate([
            'user_id' => ['nullable', 'integer'],
            'action' => ['nullable', 'string', 'max:40'],
            'entity_type' => ['nullable', 'string', 'max:60'],
            'entity_id' => ['nullable', 'string', 'max:64'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'q' => ['nullable', 'string', 'max:120'],
            'per_page' => ['nullable', 'integer', 'min:10', 'max:200'],
        ]);

        $q = AuditLog::query()->orderByDesc('id');

        if (! empty($data['user_id'])) {
            $q->where('user_id', $data['user_id']);
        }
        if (! empty($data['action'])) {
            $q->where('action', $data['action']);
        }
        if (! empty($data['entity_type'])) {
            $q->where('entity_type', $data['entity_type']);
        }
        if (! empty($data['entity_id'])) {
            $q->where('entity_id', (string) $data['entity_id']);
        }
        if (! empty($data['from'])) {
            $q->where('created_at', '>=', $data['from']);
        }
        if (! empty($data['to'])) {
            $q->where('created_at', '<=', $data['to'].' 23:59:59');
        }
        if (! empty($data['q'])) {
            $needle = '%'.$data['q'].'%';
            $q->where(function ($w) use ($needle) {
                $w->where('summary', 'like', $needle)
                    ->orWhere('user_name', 'like', $needle)
                    ->orWhere('context', 'like', $needle);
            });
        }

        return $q->paginate($data['per_page'] ?? 50);
    }

    /** گزینه‌های فیلتر: کاربران و کنش‌هایی که واقعاً در لاگ هست. */
    public function filters()
    {
        return response()->json([
            'users' => AuditLog::query()
                ->selectRaw('user_id, MAX(user_name) as user_name')
                ->whereNotNull('user_id')->groupBy('user_id')->get(),
            'actions' => AuditLog::query()->distinct()->orderBy('action')->pluck('action'),
            'entities' => AuditLog::query()->whereNotNull('entity_type')
                ->distinct()->orderBy('entity_type')->pluck('entity_type'),
            'labels' => Auditor::LABELS,
        ]);
    }
}
