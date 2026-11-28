<?php

namespace App\Modules\Banking\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** پرداختِ بخشی از یک پرداختنیِ جاری از حساب یا صندوق. */
class PayCurrentPaymentRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'account_id' => ['nullable', 'exists:bank_accounts,id'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'receipt' => ['nullable', 'string'],   // dataURL عکسِ رسید
        ];
    }
}
