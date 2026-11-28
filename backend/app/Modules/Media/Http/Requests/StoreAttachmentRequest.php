<?php

namespace App\Modules\Media\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/**
 * آپلودِ یک عکس.
 * فرانت خودش عکس را کوچک می‌کند؛ این سقف فقط جلوی فایلِ غول را می‌گیرد.
 */
class StoreAttachmentRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'file' => [
                'required',
                'file',
                'image',
                'mimetypes:image/jpeg,image/png,image/webp',
                'max:'.(int) config('goldshop.attachments.max_kb', 8192),
            ],
        ];
    }

    public function messages(): array
    {
        return [
            'file.max' => 'حجم عکس بیش از اندازه است.',
            'file.image' => 'فقط عکس می‌توانید بفرستید.',
            'file.mimetypes' => 'فقط عکس (JPEG، PNG یا WebP) پذیرفته می‌شود.',
        ];
    }
}
