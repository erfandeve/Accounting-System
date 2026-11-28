<?php

namespace App\Modules\Shared\Http;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

/**
 * فیلترها و سقفِ مشترکِ فهرست‌های بلند.
 *
 * با ۳۰۰ فیش در روز، فهرست‌های تاریخی سالی صد هزار ردیف می‌شوند و فرستادنِ
 * همه‌شان در یک پاسخ نه برای سرور شدنی است نه برای مرورگر. این کلاس امکانِ
 * محدودکردن را به هر فهرستی می‌دهد، بدونِ اینکه رفتارِ فعلی عوض شود: درخواستی
 * که پارامتری نفرستد، همان چیزی را می‌گیرد که تا امروز می‌گرفت.
 *
 * پارامترها:  ?from=2026-01-01  ?to=…  ?limit=500  ?before_id=1234
 */
class ListQuery
{
    /** سقفِ ایمنی، حتی وقتی کاربر limit نمی‌فرستد */
    public const MAX_LIMIT = 5000;

    /**
     * @param  string  $dateColumn  ستونی که فیلترِ تاریخ روی آن اعمال می‌شود
     */
    public static function apply(Builder $query, Request $request, string $dateColumn = 'created_at'): Builder
    {
        if ($request->filled('from')) {
            $query->where($dateColumn, '>=', $request->date('from'));
        }
        if ($request->filled('to')) {
            $query->where($dateColumn, '<=', $request->date('to'));
        }

        // صفحه‌بندیِ کلیدمحور: سبک‌تر از offset و با نوشتنِ هم‌زمان ردیف جا نمی‌اندازد
        if ($request->filled('before_id')) {
            $query->where($query->getModel()->getKeyName(), '<', (int) $request->query('before_id'));
        }

        return $query->limit(self::limit($request));
    }

    /** سقفِ درخواست‌شده، محدود به بازه‌ی مجاز. */
    public static function limit(Request $request, int $default = self::MAX_LIMIT): int
    {
        $limit = (int) $request->query('limit', $default);

        return max(1, min($limit, self::MAX_LIMIT));
    }

    /** بیشترین اندازه‌ی یک صفحه */
    public const MAX_PER_PAGE = 200;

    /**
     * صفحه‌بندیِ واقعی — فقط همان صفحه از دیتابیس خوانده می‌شود.
     *
     * بدونِ پارامترِ page هیچ اتفاقی نمی‌افتد و null برمی‌گردد، تا فراخوان‌های
     * قدیمی همان آرایه‌ی همیشگی را بگیرند و رفتارِ فعلی عوض نشود.
     *
     * @return array{rows: \Illuminate\Support\Collection, total: int, page: int, per_page: int}|null
     */
    public static function paged(Builder $query, Request $request, int $defaultPerPage = 25): ?array
    {
        if (! $request->filled('page')) {
            return null;
        }

        $perPage = max(1, min((int) $request->query('per_page', $defaultPerPage), self::MAX_PER_PAGE));
        $page = max(1, (int) $request->query('page'));
        // شمارش روی نسخه‌ی جدا، تا خودِ کوئری برای خواندنِ ردیف‌ها دست‌نخورده بماند
        $total = (clone $query)->count();

        return [
            'rows' => $query->forPage($page, $perPage)->get(),
            'total' => $total,
            'page' => $page,
            'per_page' => $perPage,
        ];
    }
}
