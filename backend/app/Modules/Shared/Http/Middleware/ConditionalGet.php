<?php

namespace App\Modules\Shared\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * پاسخِ تکراری دوباره فرستاده نشود (ETag).
 *
 * پنل بعد از هر نوشتن، ده فهرست را دوباره می‌گیرد؛ ولی یک نوشتن معمولاً دو سه
 * تای آن‌ها را عوض می‌کند و بقیه مو‌به‌مو همانی‌اند که مرورگر از قبل دارد.
 * این میان‌افزار برای هر پاسخِ GET یک اثرانگشت (ETag) می‌گذارد و دفعه‌ی بعد
 * اگر همان اثرانگشت آمد، به‌جای کلِ بدنه یک «۳۰۴ تغییر نکرده» برمی‌گرداند —
 * مرورگر خودش نسخه‌ی خودش را به کد می‌دهد و هیچ بایتی روی خط نمی‌رود.
 *
 * محتوای پاسخ هیچ تغییری نمی‌کند؛ فقط وقتی عوض نشده باشد فرستاده نمی‌شود.
 *
 *   Cache-Control: private, no-cache → مرورگر هر بار اعتبارسنجی می‌کند، پس
 *   هیچ‌وقت داده‌ی بیات بدونِ پرسیدن از سرور نشان داده نمی‌شود.
 */
class ConditionalGet
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        if (! self::taggable($request, $response)) {
            return $response;
        }

        $body = $response->getContent();
        if ($body === false) {
            return $response;
        }

        $etag = '"'.md5($body).'"';
        $response->headers->set('ETag', $etag);
        // بیات نماند: هر بار اعتبارسنجی شود، ولی اگر عوض نشده بدنه نیاید
        $response->headers->set('Cache-Control', 'private, no-cache, must-revalidate');

        $known = $request->headers->get('If-None-Match');
        if ($known !== null && self::matches($known, $etag)) {
            $response->setNotModified();
        }

        return $response;
    }

    private static function taggable(Request $request, Response $response): bool
    {
        if (! $request->isMethodCacheable()) {   // فقط GET و HEAD
            return false;
        }
        if ($response->getStatusCode() !== 200) {
            return false;
        }
        if ($response instanceof BinaryFileResponse || $response instanceof StreamedResponse) {
            return false;
        }

        // پاسخی که خودش از قبل کدگذاری شده دست نمی‌خورد
        return ! $response->headers->has('Content-Encoding');
    }

    /** هدرِ If-None-Match می‌تواند چند اثرانگشت داشته باشد */
    private static function matches(string $known, string $etag): bool
    {
        foreach (explode(',', $known) as $candidate) {
            if (trim($candidate) === $etag) {
                return true;
            }
        }

        return false;
    }
}
