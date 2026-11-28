<?php

namespace App\Modules\Shared\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * فشرده‌سازیِ پاسخ‌های API.
 *
 * پنل بعد از هر نوشتن، فهرست‌هایش را دوباره می‌گیرد؛ روی داده‌ی واقعی این
 * یعنی حدودِ ۳٫۵ مگابایت JSON (سرمایه‌گذاری‌ها، عملیات‌ها، بایگانیِ سرمایه و
 * مخاطبین). nginxِ سرور فقط text/html را فشرده می‌کند — پیکربندی‌اش دستِ ما
 * نیست — پس خودِ برنامه فشرده می‌کند. همان داده با gzip حدودِ یک‌دهم می‌شود و
 * «برگشتِ فاکتور» که منتظرِ همین تازه‌سازی می‌ماند، چند برابر زودتر تمام می‌شود.
 *
 * عمداً محتاط:
 *   • فقط وقتی مرورگر gzip را پذیرفته باشد
 *   • فقط پاسخ‌های معمولی (نه فایل و نه stream — دانلودِ پیوست‌ها دست‌نخورده)
 *   • فقط اگر خودش از قبل کدگذاری نشده باشد
 *   • فقط بالای ۱ کیلوبایت (زیرِ آن، فشرده‌سازی از خودِ داده بزرگ‌تر می‌شود)
 */
class CompressJsonResponse
{
    /** کمتر از این اندازه فشرده نمی‌شود (بایت) */
    private const MIN_BYTES = 1024;

    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        if (! self::compressible($request, $response)) {
            return $response;
        }

        $body = $response->getContent();
        if ($body === false || strlen($body) < self::MIN_BYTES) {
            return $response;
        }

        // سطح ۵: تقریباً به‌اندازه‌ی ۹ کوچک می‌کند و چند برابر کم‌هزینه‌تر است
        $gzip = gzencode($body, 5);
        if ($gzip === false || strlen($gzip) >= strlen($body)) {
            return $response;   // فشرده‌سازی کمکی نکرد
        }

        $response->setContent($gzip);
        $response->headers->set('Content-Encoding', 'gzip');
        $response->headers->set('Content-Length', (string) strlen($gzip));
        $response->headers->set('Vary', 'Accept-Encoding');

        return $response;
    }

    private static function compressible(Request $request, Response $response): bool
    {
        if ($response instanceof BinaryFileResponse || $response instanceof StreamedResponse) {
            return false;
        }
        if ($response->headers->has('Content-Encoding')) {
            return false;
        }
        if (! str_contains(strtolower($request->headers->get('Accept-Encoding', '')), 'gzip')) {
            return false;
        }
        if (! function_exists('gzencode')) {
            return false;
        }
        // ۲۰۴ و ۳۰۴ بدنه ندارند
        if ($response->isEmpty()) {
            return false;
        }

        $type = strtolower((string) $response->headers->get('Content-Type', ''));

        return $type === '' || str_contains($type, 'json') || str_contains($type, 'text');
    }
}
