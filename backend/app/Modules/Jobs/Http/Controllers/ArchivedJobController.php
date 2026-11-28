<?php

namespace App\Modules\Jobs\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Jobs\Models\ArchivedJob;
use App\Modules\Shared\Http\ListQuery;
use Illuminate\Http\Request;

/** بایگانی حذف‌شده‌های کارگاه و آزمایشگاه */
class ArchivedJobController extends Controller
{
    public function index(Request $r)
    {
        $q = ArchivedJob::query();
        if ($r->filled('kind')) {
            $q->where('kind', $r->query('kind'));
        }

        $q->orderByDesc('deleted_at');

        // ?page=… → فقط همان صفحه خوانده می‌شود
        if ($paged = ListQuery::paged($q, $r)) {
            return response()->json($paged);
        }

        return ListQuery::apply($q, $r, 'deleted_at')->get();
    }

    public function destroy(ArchivedJob $archived_job)
    {
        $archived_job->delete();

        return response()->noContent();
    }
}
