<?php

namespace App\Modules\Investing\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Investing\Models\InvestmentLog;
use App\Modules\Shared\Http\ListQuery;
use Illuminate\Http\Request;

/** ریزتراکنش‌های سرمایه‌گذاری — فهرستِ تاریخی و رو به رشد. */
class InvestmentLogController extends Controller
{
    public function index(Request $r)
    {
        $q = InvestmentLog::query()->orderByDesc('id');
        if ($r->filled('contact_id')) {
            $q->where('contact_id', $r->query('contact_id'));
        }
        // «رویدادِ سودِ ماهانه» جزئیاتِ داخلیِ محاسبه است و در کارتِ مخاطب نمی‌آید؛
        // وقتی پنل همین را می‌خواهد، از همان دیتابیس کنار گذاشته می‌شود نه بعدش
        if ($r->filled('exclude_type')) {
            $q->where('type', '!=', $r->query('exclude_type'));
        }

        // ?page=… → فقط همان صفحه خوانده می‌شود
        if ($paged = ListQuery::paged($q, $r)) {
            return response()->json($paged);
        }

        return ListQuery::apply($q, $r)->get();
    }

    public function destroy(InvestmentLog $log)
    {
        $log->delete();

        return response()->noContent();
    }
}
