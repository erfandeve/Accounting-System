<?php

namespace App\Modules\Trading\Http\Requests;

use App\Modules\Shared\Support\ProductType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** قواعدِ ورودیِ ویرایشِ یک ریزمعامله — فقط همان چیزی که روی فاکتور قابلِ تغییر است. */
class UpdateTransactionRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'mode' => ['sometimes', Rule::in(ProductType::ALL_MODES)],
            'product_id' => ['sometimes', 'exists:products,id'],
            'values' => ['nullable', 'array'],
        ];
    }
}
