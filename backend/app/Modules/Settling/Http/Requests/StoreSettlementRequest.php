<?php

namespace App\Modules\Settling\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** تسویه‌ی تک‌روشی — ورودی (دریافت از مخاطب) یا خروجی (پرداخت به او). */
class StoreSettlementRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'contact_id' => ['required', 'exists:contacts,id'],
            'scope' => ['nullable', Rule::in(['dashboard', 'market'])],
            'direction' => ['required', Rule::in(['in', 'out'])],
            'method' => ['required', 'string'],
            'pos_device_id' => ['nullable', 'exists:pos_devices,id'],
            'bank' => ['nullable', 'array'],
            'allocations' => ['nullable', 'array'],
            'allocations.*.paymentId' => ['required_with:allocations', 'integer'],
            'allocations.*.amount' => ['required_with:allocations', 'numeric', 'min:0'],
            'allocations.*.receipt' => ['nullable', 'string'],
        ];
    }
}
