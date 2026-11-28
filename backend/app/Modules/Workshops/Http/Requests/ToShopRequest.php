<?php

namespace App\Modules\Workshops\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** مرحله‌ی سوم: طلای اضافه‌شده، اجرتِ کارگاه و مبنای قیمتِ مشتری. */
class ToShopRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'added_weight' => ['nullable', 'numeric'],
            'wage' => ['nullable', 'numeric'],
            'shop_gold_price' => ['nullable', 'numeric'],
            'profit' => ['nullable', 'numeric'],
            'profit_mode' => ['nullable', 'in:percent,rial'],
            'paid_account_id' => ['nullable', 'exists:bank_accounts,id'],
        ];
    }
}
