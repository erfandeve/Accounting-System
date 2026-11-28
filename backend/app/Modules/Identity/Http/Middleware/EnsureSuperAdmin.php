<?php

namespace App\Modules\Identity\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * فقط سوپرادمین اجازه دارد (بخش ۳). روی مسیرهای گزارش/هزینه/موجودی/محصول/پرسنل.
 */
class EnsureSuperAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if (! $user || $user->role !== 'super') {
            return response()->json(['message' => 'دسترسی فقط برای سوپرادمین مجاز است.'], 403);
        }

        return $next($request);
    }
}
