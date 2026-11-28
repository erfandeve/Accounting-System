<?php

namespace App\Modules\Banking\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** پرداختِ یک پرداختنیِ جاری از محلِ طلبِ یک مشتری. */
class PayFromCustomerRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'customer_id' => ['required', 'exists:contacts,id'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'receipt' => ['nullable', 'string'],
        ];
    }
}
