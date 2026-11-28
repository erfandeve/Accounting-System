<?php

namespace App\Modules\Assistant\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Assistant\Services\AssistantService;
use App\Modules\Auditing\Models\AuditLog;
use Illuminate\Http\Request;

/** گفت‌وگو با دستیار — فقط سوپرادمین، و فقط خواندنی. */
class AssistantController extends Controller
{
    /** آیا دستیار روشن است؟ (فرانت با همین تصمیم می‌گیرد صفحه را نشان بدهد یا راهنما) */
    public function status()
    {
        return response()->json([
            'enabled' => AssistantService::configured(),
            'model' => config('goldshop.assistant.model'),
        ]);
    }

    public function chat(Request $r)
    {
        if (! AssistantService::configured()) {
            return response()->json(['message' => 'کلیدِ دستیار تنظیم نشده است (OPENAI_API_KEY در .env).'], 422);
        }

        $data = $r->validate([
            'messages' => ['required', 'array', 'min:1', 'max:60'],
            'messages.*.role' => ['required', 'in:user,assistant'],
            'messages.*.content' => ['required', 'string', 'max:4000'],
        ]);

        try {
            $out = AssistantService::ask($data['messages']);
        } catch (\Throwable $e) {
            return response()->json(['message' => $e->getMessage()], 502);
        }

        // هر پرسش در گزارشِ فعالیت‌ها می‌ماند: معلوم باشد چه چیزی از داده‌ها پرسیده شده
        $last = end($data['messages']);
        AuditLog::create([
            'user_id' => $r->user()?->id,
            'user_name' => $r->user()?->name,
            'user_role' => $r->user()?->role,
            'action' => 'assistant',
            'entity_type' => 'Assistant',
            'summary' => 'پرسش از دستیار: '.mb_substr((string) ($last['content'] ?? ''), 0, 180),
            'context' => ['tools' => array_column($out['steps'], 'tool'), 'usage' => $out['usage']],
            'ip' => $r->ip(),
            'method' => $r->method(),
            'route' => $r->path(),
        ]);

        return response()->json($out);
    }
}
