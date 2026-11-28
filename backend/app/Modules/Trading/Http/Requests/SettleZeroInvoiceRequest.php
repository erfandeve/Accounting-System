<?php

namespace App\Modules\Trading\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

/** بستنِ اقلامِ بی‌اثرِ یک فاکتور — یا شناسه‌ی فاکتور می‌آید یا فهرستِ اقلام. */
class SettleZeroInvoiceRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'contact_id' => ['required', 'exists:contacts,id'],
            'invoice_group' => ['nullable', 'string', 'max:64'],
            // برای اقلامِ بدونِ فاکتور (ثبت‌های تکی) می‌شود مستقیم شناسه داد
            'transaction_ids' => ['nullable', 'array'],
            'transaction_ids.*' => ['integer'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $v) {
            if (! $this->filled('invoice_group') && ! $this->filled('transaction_ids')) {
                $v->errors()->add('invoice_group', 'فاکتور یا اقلام مشخص نشده است.');
            }
        }];
    }
}
