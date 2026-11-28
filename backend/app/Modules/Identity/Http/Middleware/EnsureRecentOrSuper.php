<?php

namespace App\Modules\Identity\Http\Middleware;

use Carbon\Carbon;
use Closure;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * ویرایش و برگشتِ کارهای گذشته فقط تا یک روز، مگر برای سوپرادمین.
 *
 * پرسنل باید بتواند اشتباهِ همان روزش را درست کند، ولی دست‌بردن در فاکتورِ هفته‌ی
 * پیش یعنی حسابی که قبلاً بسته شده دوباره باز شود. سوپرادمین محدودیتی ندارد.
 *
 * مبنا تاریخِ ثبتِ خودِ رکورد است، نه تاریخی که کاربر در فرم نوشته: سندی که برای
 * دو ماهِ پیش ثبت می‌شود هم تا یک روز پس از ثبتش قابلِ اصلاح است.
 */
class EnsureRecentOrSuper
{
    /** چند ساعت پس از ثبت، پرسنل هنوز می‌تواند دست بزند */
    private const HOURS = 24;

    public function handle(Request $request, Closure $next, ?string $param = null): Response
    {
        $user = $request->user();
        if ($user && $user->role === 'super') {
            return $next($request);
        }

        $createdAt = $this->createdAt($request, $param);
        if ($createdAt && $createdAt->diffInHours(Carbon::now()) >= self::HOURS) {
            return response()->json([
                'message' => 'این مورد بیش از یک روز پیش ثبت شده و فقط سوپرادمین می‌تواند تغییرش بدهد.',
            ], 403);
        }

        return $next($request);
    }

    /**
     * تاریخِ ثبتِ رکوردی که مسیر رویش کار می‌کند.
     * اگر پیدا نشد (مسیری بدونِ مدل)، محدودیتی اعمال نمی‌شود.
     */
    private function createdAt(Request $request, ?string $param): ?Carbon
    {
        $candidates = $param ? [$request->route($param)] : array_values($request->route()?->parameters() ?? []);

        foreach ($candidates as $value) {
            if ($value instanceof Model && $value->created_at) {
                return Carbon::parse($value->created_at);
            }
        }

        return null;
    }
}
