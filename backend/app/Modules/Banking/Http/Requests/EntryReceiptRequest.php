<?php

namespace App\Modules\Banking\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** ست یا حذفِ عکسِ فیشِ یک ردیفِ مشخص از جزئیات؛ receipt خالی یعنی حذف. */
class EntryReceiptRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'index' => ['required', 'integer', 'min:0'],
            'receipt' => ['nullable', 'string'],
        ];
    }
}
