<?php

namespace App\Modules\Investing\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** تبدیلِ سرمایه به نوعِ دیگر. */
class ConvertInvestmentRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'product_id' => ['required', 'exists:products,id'],
            'amount' => ['required', 'numeric', 'min:0'],
            'rial' => ['nullable', 'numeric', 'min:0'],
            'date' => ['nullable', 'date'],
        ];
    }
}
