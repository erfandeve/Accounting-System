<?php

namespace App\Modules\Media\Services;

use App\Modules\Media\Models\Attachment;
use App\Modules\Shared\Support\DomainException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * ذخیره و بازخوانیِ فایل‌های پیوست.
 *
 * تنها راهِ نوشتنِ فایل در سامانه همین‌جاست، تا هیچ ماژولی لازم نباشد بداند فایل
 * روی کدام دیسک و با چه نامی نشسته است. عوض‌کردنِ محلِ نگهداری (لپ‌تاپ ↔ فضای ابری)
 * فقط یک سطر در .env است و هیچ کدی تغییر نمی‌کند.
 */
class AttachmentService
{
    /** فرمت‌هایی که می‌پذیریم؛ همه دوباره به JPEG کدگذاری می‌شوند */
    private const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

    /** بلندترین ضلعِ عکسِ ذخیره‌شده — فرانت هم همین را رعایت می‌کند */
    private const MAX_SIDE = 1600;

    private const QUALITY = 80;

    /**
     * ذخیره‌ی یک فایلِ آپلودشده و برگرداندنِ ردیفِ آن.
     *
     * فایل سمتِ سرور دوباره کدگذاری می‌شود؛ سه سود دارد:
     *   ۱) هرچه کلاینت بفرستد، چیزی که ذخیره می‌شود قطعاً یک JPEGِ سالم است
     *   ۲) اگر کلاینتی فشرده نکرده باشد، اینجا کوچک می‌شود
     *   ۳) EXIF (از جمله موقعیتِ جغرافیاییِ عکسِ فیش) پاک می‌شود
     */
    public static function store(UploadedFile $file): Attachment
    {
        if (! in_array($file->getMimeType(), self::ACCEPTED, true)) {
            throw new DomainException('فقط عکس (JPEG، PNG یا WebP) پذیرفته می‌شود.');
        }

        return self::put(self::reencode($file->getRealPath()), $file->getClientOriginalName());
    }

    /**
     * ذخیره‌ی عکسی که به‌صورت data URL آمده — پلی برای دادهٔ قدیمی و کلاینت‌هایی
     * که هنوز به‌روز نشده‌اند. رشته‌ای که عکس نباشد رد می‌شود.
     */
    public static function storeDataUrl(string $dataUrl, ?string $name = null): ?Attachment
    {
        if (! preg_match('#^data:image/[a-z.+-]+;base64,#i', $dataUrl)) {
            return null;
        }

        $binary = base64_decode(substr($dataUrl, strpos($dataUrl, ',') + 1), true);
        if ($binary === false || $binary === '') {
            return null;
        }

        return self::put(self::reencode($binary, isPath: false), $name);
    }

    /**
     * محتوای فایل برای فرستادن به کاربر.
     *
     * روی فضای ابری یک لینکِ موقتیِ امضاشده ساخته می‌شود تا بایت‌ها مستقیم از ابر
     * برسند و از PHP رد نشوند؛ روی دیسکِ محلی خودِ فایل خوانده می‌شود.
     *
     * @return array{redirect: string}|array{body: string}
     */
    public static function read(Attachment $attachment): array
    {
        $disk = Storage::disk($attachment->disk);

        if (self::supportsTemporaryUrl($attachment->disk)) {
            $minutes = (int) config('goldshop.attachments.signed_url_minutes', 15);

            return ['redirect' => $disk->temporaryUrl($attachment->path, now()->addMinutes($minutes))];
        }

        $body = $disk->get($attachment->path);
        if ($body === null) {
            throw DomainException::notFound('فایل پیدا نشد.');
        }

        return ['body' => $body];
    }

    /** آیا این دیسک لینکِ موقتیِ امضاشده می‌سازد؟ (فضای ابری بله، دیسکِ محلی نه) */
    private static function supportsTemporaryUrl(string $disk): bool
    {
        return config("filesystems.disks.$disk.driver") === 's3';
    }

    /** نوشتنِ بایت‌ها روی دیسک + ساختنِ ردیف. فایلِ تکراری دوباره نوشته نمی‌شود. */
    private static function put(string $binary, ?string $originalName): Attachment
    {
        $checksum = hash('sha256', $binary);

        // همان فایل قبلاً آپلود شده (ثبتِ دوباره، یا کلیکِ دوباره‌ی کاربر)
        $existing = Attachment::where('checksum', $checksum)->first();
        if ($existing) {
            return $existing;
        }

        $disk = (string) config('goldshop.attachments.disk', 'local');
        $root = trim((string) config('goldshop.attachments.root', 'attachments'), '/');
        // تقسیم بر اساسِ سال/ماه تا هیچ پوشه‌ای میلیون‌ها فایل نگیرد
        $path = $root.'/'.now()->format('Y/m').'/'.Str::uuid()->toString().'.jpg';

        Storage::disk($disk)->put($path, $binary);

        return Attachment::create([
            'token' => Str::random(43),
            'disk' => $disk,
            'path' => $path,
            'mime' => 'image/jpeg',
            'size' => strlen($binary),
            'original_name' => $originalName ? Str::limit($originalName, 180, '') : null,
            'checksum' => $checksum,
            'uploaded_by' => Auth::id(),
        ]);
    }

    /**
     * کوچک‌کردن و کدگذاریِ دوباره به JPEG.
     * اگر GD نتواند بخواندش، خطای قاعده می‌دهیم نه خطای ۵۰۰.
     */
    private static function reencode(string $source, bool $isPath = true): string
    {
        $image = $isPath ? @imagecreatefromstring((string) file_get_contents($source)) : @imagecreatefromstring($source);
        if ($image === false) {
            throw new DomainException('این فایل عکس خوانده نشد.');
        }

        $width = imagesx($image);
        $height = imagesy($image);
        $scale = min(1, self::MAX_SIDE / max($width, $height));

        if ($scale < 1) {
            $resized = imagescale($image, (int) round($width * $scale), (int) round($height * $scale));
            if ($resized !== false) {
                imagedestroy($image);
                $image = $resized;
            }
        }

        // PNG/WebP ممکن است شفافیت داشته باشند؛ روی زمینه‌ی سفید می‌نشینند
        $canvas = imagecreatetruecolor(imagesx($image), imagesy($image));
        imagefill($canvas, 0, 0, imagecolorallocate($canvas, 255, 255, 255));
        imagecopy($canvas, $image, 0, 0, 0, 0, imagesx($image), imagesy($image));
        imagedestroy($image);

        ob_start();
        imagejpeg($canvas, null, self::QUALITY);
        $binary = (string) ob_get_clean();
        imagedestroy($canvas);

        return $binary;
    }
}
