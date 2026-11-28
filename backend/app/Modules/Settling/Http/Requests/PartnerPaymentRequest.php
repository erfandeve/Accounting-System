<?php

namespace App\Modules\Settling\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** «مشتری به همکار»: تسویه‌ی بخشی از حسابِ مشتری با پرداخت به حسابِ یک همکار. */
class PartnerPaymentRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'customer_id' => ['required', 'exists:contacts,id'],
            'scope' => ['nullable', Rule::in(['dashboard', 'market'])],
            'partner_id' => ['required', 'exists:contacts,id'],
            'invoice_group' => ['nullable', 'string'],
            'account' => ['required', 'array'],
            'amount' => ['required', 'numeric', 'min:0.01'],
        ];
    }
}
