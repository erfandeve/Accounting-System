<?php

namespace App\Modules\Shared\Support;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/**
 * قاعده‌ی کسب‌وکار نقض شده — نه خطای فنی.
 *
 * لاراول خودش render را صدا می‌زند، پس سرویس فقط پیامِ فارسی را پرتاب می‌کند و
 * کنترلرها لازم نیست هر کدام یک try/catch تکراری داشته باشند.
 * از RuntimeException ارث می‌برد تا هر catch قدیمی هم همچنان کار کند.
 */
class DomainException extends RuntimeException
{
    public function __construct(string $message, private readonly int $status = 422)
    {
        parent::__construct($message);
    }

    /** چیزی که قرار بود رویش کار کنیم دیگر نیست (مثلاً هم‌زمان حذف شده). */
    public static function notFound(string $message): self
    {
        return new self($message, 404);
    }

    public function render(): JsonResponse
    {
        return response()->json(['message' => $this->getMessage()], $this->status);
    }
}
