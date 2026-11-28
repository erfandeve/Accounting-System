<?php

namespace App\Modules\Investing\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** افزودن به سرمایه — کلاینت کلیدها را snake_case می‌فرستد. */
class AddAmountRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'delta_quantity' => ['required', 'numeric'],
            'delta_rial' => ['nullable', 'numeric'],
            'received_cash' => ['nullable', 'boolean'],
        ];
    }
}
