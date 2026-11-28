<?php

namespace App\Modules\Trading\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** قیمتِ نهایی/تخفیفِ یک فاکتور یا کلِ حسابِ یک مخاطب. */
class FinalizeInvoiceRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'contact_id' => ['required', 'exists:contacts,id'],
            'scope' => ['nullable', Rule::in(['dashboard', 'market'])],
            // خالی (null) همراهِ فاکتور یعنی «قیمت نهایی برداشته شود»
            'final_amount' => ['nullable', 'numeric', 'required_without:invoice_group'],
            'invoice_group' => ['nullable', 'string'],
        ];
    }
}
