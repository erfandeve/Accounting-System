<?php

namespace App\Modules\Investing\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** برداشت از سرمایه — با محصول و مقداری که به مشتری پرداخت می‌شود. */
class WithdrawInvestmentRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'quantity' => ['required', 'numeric', 'min:0'],
            'rial' => ['nullable', 'numeric', 'min:0'],
            'paid_product_id' => ['nullable', 'exists:products,id'],
            'paid_quantity' => ['nullable', 'numeric', 'min:0'],
            'date' => ['nullable', 'date'],
        ];
    }
}
