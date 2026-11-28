<?php

namespace App\Modules\Media\Models;

use App\Modules\Auditing\Concerns\Auditable;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

/**
 * یک فایلِ پیوست‌شده — عکسِ فیش، رسید یا کالا.
 *
 * خودِ بایت‌ها روی دیسک/فضای ابری‌اند و این ردیف فقط نشانی و مشخصاتشان است.
 *
 * @property string $id
 * @property string $token
 * @property string $disk
 * @property string $path
 * @property string $mime
 * @property int $size
 */
class Attachment extends Model
{
    use Auditable, HasUuids;

    protected $fillable = [
        'token', 'disk', 'path', 'mime', 'size', 'original_name', 'checksum', 'uploaded_by',
    ];

    protected $casts = [
        'size' => 'integer',
    ];

    /**
     * توکن و اثرِ انگشت در گزارشِ فعالیت‌ها نمی‌آیند: توکن کلیدِ دسترسی است و
     * چک‌سام هم چیزی به خوانایی اضافه نمی‌کند.
     */
    protected $hidden = ['token', 'checksum'];

    /**
     * نشانیِ دائمیِ فایل — همین رشته است که در ردیف‌ها ذخیره می‌شود و مستقیم در
     * تگِ <img> می‌نشیند. مطلق است تا از هر جا (پنل، اشتراک‌گذاری) باز شود.
     */
    public function url(): string
    {
        return config('goldshop.attachments.base_url')."/api/attachments/{$this->id}/{$this->token}";
    }
}
