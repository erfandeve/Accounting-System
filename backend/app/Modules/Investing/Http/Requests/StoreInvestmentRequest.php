<?php

namespace App\Modules\Investing\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/**
 * ثبتِ سرمایه‌گذاری:
 *   محصولِ سرمایه + مقدار، محصولِ دریافتی از مشتری (خالی = نقد) + مقدار و ارزش،
 *   و نوعِ سود: سلف (تعداد ماه) یا عادی (درصدِ ماهانه).
 */
class StoreInvestmentRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'contact_id' => ['required', 'exists:contacts,id'],
            // سرمایه
            'product_id' => ['required', 'exists:products,id'],
            'amount' => ['required', 'numeric', 'min:0'],
            // دریافتی از مشتری (null = نقد)
            'received_product_id' => ['nullable', 'exists:products,id'],
            'received_quantity' => ['required', 'numeric', 'min:0'],
            'received_rial' => ['nullable', 'numeric', 'min:0'],
            // سود
            'is_forward' => ['nullable', 'boolean'],
            'monthly_rate' => ['nullable', 'numeric', 'min:0'],
            'months' => ['nullable', 'integer', 'min:0'],
            'is_legacy' => ['nullable', 'boolean'],
            // فقط برای سرمایه‌گذاریِ پیشین؛ سودی که پیش از ورود به سامانه گرفته شده
            'prior_income' => ['nullable', 'numeric', 'min:0'],
            'start_date' => ['nullable', 'date'],
        ];
    }
}
