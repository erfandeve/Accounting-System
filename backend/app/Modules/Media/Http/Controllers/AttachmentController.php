<?php

namespace App\Modules\Media\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Media\Http\Requests\StoreAttachmentRequest;
use App\Modules\Media\Models\Attachment;
use App\Modules\Media\Services\AttachmentService;
use Symfony\Component\HttpFoundation\Response;

/**
 * آپلود و نمایشِ عکس‌های پیوست.
 *
 * آپلود پشتِ ورود است، ولی نمایش نمی‌تواند باشد: تگِ <img> هدرِ Authorization
 * نمی‌فرستد. به‌جایش هر فایل یک توکنِ ۴۳ کاراکتریِ تصادفی دارد که در آدرسش می‌آید
 * و بدونِ آن فایل باز نمی‌شود — همان الگوی «هرکس لینک را دارد».
 */
class AttachmentController extends Controller
{
    /** آپلودِ یک عکس؛ آدرسِ دائمی‌اش برگردانده می‌شود تا در ردیف ذخیره شود. */
    public function store(StoreAttachmentRequest $r)
    {
        $attachment = AttachmentService::store($r->file('file'));

        return response()->json([
            'id' => $attachment->id,
            'url' => $attachment->url(),
            'size' => $attachment->size,
            'mime' => $attachment->mime,
        ], 201);
    }

    /** نمایشِ فایل — روی فضای ابری ریدایرکت به لینکِ موقتی، وگرنه خودِ فایل. */
    public function show(Attachment $attachment, string $token)
    {
        if (! hash_equals($attachment->token, $token)) {
            return response()->json(['message' => 'این تصویر پیدا نشد.'], 404);
        }

        $result = AttachmentService::read($attachment);

        if (isset($result['redirect'])) {
            return redirect()->away($result['redirect']);
        }

        return response($result['body'], Response::HTTP_OK, [
            'Content-Type' => $attachment->mime,
            'Content-Length' => (string) $attachment->size,
            // فایل هیچ‌وقت عوض نمی‌شود (نامش از محتوایش می‌آید)، پس مرورگر
            // می‌تواند برای همیشه نگهش دارد و دیگر درخواستی نفرستد.
            'Cache-Control' => 'private, max-age=31536000, immutable',
        ]);
    }
}
