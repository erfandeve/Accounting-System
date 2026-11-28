<?php

namespace App\Modules\Trading\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Shared\Http\ListQuery;
use App\Modules\Trading\Models\ArchivedTransaction;
use Illuminate\Http\Request;

/** بایگانیِ ریزمعاملاتِ حذف‌شده. */
class ArchiveController extends Controller
{
    public function index(Request $r)
    {
        $q = ArchivedTransaction::query()->orderByDesc('deleted_at');

        // ?page=… → فقط همان صفحه خوانده می‌شود
        if ($paged = ListQuery::paged($q, $r)) {
            return response()->json($paged);
        }

        return ListQuery::apply($q, $r, 'deleted_at')->get();
    }

    public function destroy(ArchivedTransaction $archive)
    {
        $archive->delete();

        return response()->noContent();
    }
}
