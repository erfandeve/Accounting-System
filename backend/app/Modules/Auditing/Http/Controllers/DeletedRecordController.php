<?php

namespace App\Modules\Auditing\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Auditing\Models\AuditLog;
use App\Modules\Contacts\Models\Contact;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * بایگانیِ رکوردهای حذف‌شده — مخاطبین و سرمایه‌گذاری‌ها.
 *
 * جدولِ جداگانه‌ای لازم نیست: گزارشِ فعالیت از لحظه‌ی حذف، عکسِ کاملِ همان ردیف
 * را نگه می‌دارد (before). پس اینجا فقط همان عکس‌ها خوانده و خوانا می‌شوند.
 * کاملاً خواندنی است و چیزی را برنمی‌گرداند.
 */
class DeletedRecordController extends Controller
{
    public function index(Request $r)
    {
        $data = $r->validate([
            'type' => ['required', Rule::in(['contacts', 'investments'])],
            'q' => ['nullable', 'string', 'max:120'],
            'per_page' => ['nullable', 'integer', 'min:10', 'max:200'],
        ]);

        $entity = $data['type'] === 'contacts' ? 'Contact' : 'Investment';

        $rows = AuditLog::query()
            ->where('action', 'deleted')
            ->where('entity_type', $entity)
            ->orderByDesc('id')
            ->limit((int) ($data['per_page'] ?? 100))
            ->get(['id', 'entity_id', 'summary', 'before', 'user_name', 'created_at']);

        $contacts = Contact::pluck('name', 'id');

        $out = $rows->map(function (AuditLog $log) use ($data, $contacts) {
            $before = self::snapshot($log->before);

            return $data['type'] === 'contacts'
                ? [
                    'id' => $log->id,
                    'recordId' => $log->entity_id,
                    'name' => $before['name'] ?? '—',
                    'phone' => $before['phone'] ?? null,
                    'nationalId' => $before['national_id'] ?? null,
                    'scope' => $before['scope'] ?? null,
                    'isStaff' => (bool) ($before['is_staff'] ?? false),
                    'deletedBy' => $log->user_name,
                    'deletedAt' => $log->created_at,
                ]
                : [
                    'id' => $log->id,
                    'recordId' => $log->entity_id,
                    'productName' => $before['product_name'] ?? '—',
                    'baseType' => $before['base_type'] ?? null,
                    'amount' => (float) ($before['amount'] ?? 0),
                    'income' => (float) ($before['income'] ?? 0),
                    'receivedRial' => (float) ($before['received_rial'] ?? 0),
                    'monthlyRate' => (float) ($before['monthly_rate'] ?? 0),
                    'isLegacy' => (bool) ($before['is_legacy'] ?? false),
                    'isForward' => (bool) ($before['is_forward'] ?? false),
                    'startDate' => $before['start_date'] ?? null,
                    // نامِ سرمایه‌گذار، اگر خودش هنوز حذف نشده باشد
                    'investor' => $contacts[(int) ($before['contact_id'] ?? 0)] ?? null,
                    'contactId' => $before['contact_id'] ?? null,
                    'deletedBy' => $log->user_name,
                    'deletedAt' => $log->created_at,
                ];
        });

        // جست‌وجوی ساده روی چیزی که کاربر می‌بیند
        if (! empty($data['q'])) {
            $needle = trim($data['q']);
            $out = $out->filter(fn (array $row) => str_contains(
                mb_strtolower(implode(' ', array_map(fn ($v) => is_scalar($v) ? (string) $v : '', $row))),
                mb_strtolower($needle),
            ));
        }

        return $out->values();
    }

    /** عکسِ ذخیره‌شده‌ی ردیف — چه آرایه باشد چه رشته‌ی JSON */
    private static function snapshot(mixed $before): array
    {
        if (is_array($before)) {
            return $before;
        }

        return json_decode((string) $before, true) ?: [];
    }
}
