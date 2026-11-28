<?php

namespace App\Modules\Investing\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** عملیاتِ درآمد: افزودن به سپرده (deposit/add) یا برداشت (withdraw). */
class SetIncomeRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'op' => ['required', Rule::in(['deposit', 'withdraw', 'add'])],
            'amount' => ['required', 'numeric', 'min:0'],
            'rial' => ['nullable', 'numeric', 'min:0'],
            'paid_product_id' => ['nullable', 'exists:products,id'],
            'paid_quantity' => ['nullable', 'numeric', 'min:0'],
            'date' => ['nullable', 'date'],
        ];
    }
}
