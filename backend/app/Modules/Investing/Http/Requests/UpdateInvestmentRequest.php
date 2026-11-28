<?php

namespace App\Modules\Investing\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** ویرایشِ مشخصاتِ یک سرمایه‌گذاری. */
class UpdateInvestmentRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'product_id' => ['sometimes', 'exists:products,id'],
            'amount' => ['sometimes', 'numeric', 'min:0'],
            'received_quantity' => ['sometimes', 'numeric', 'min:0'],
            'received_rial' => ['sometimes', 'numeric', 'min:0'],
            'monthly_rate' => ['sometimes', 'numeric', 'min:0'],
            'months' => ['sometimes', 'integer', 'min:0'],
            'start_date' => ['sometimes', 'date'],
        ];
    }
}
