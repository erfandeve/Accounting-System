<?php

namespace App\Modules\Trading\Http\Requests;

use App\Modules\Shared\Support\ProductType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** قواعدِ ورودیِ ثبتِ یک ریزمعامله. */
class StoreTransactionRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'contact_id' => ['required', 'exists:contacts,id'],
            'scope' => ['nullable', Rule::in(['dashboard', 'market'])],
            'mode' => ['required', Rule::in(ProductType::ALL_MODES)],
            'product_id' => ['required', 'exists:products,id'],
            'values' => ['nullable', 'array'],
            'bank_account_id' => ['nullable', 'exists:bank_accounts,id'],
            'payment_kind' => ['nullable', 'string', 'max:32'],
            'pos_device_id' => ['nullable', 'exists:pos_devices,id'],
            'bank' => ['nullable', 'array'],
            'allocations' => ['nullable', 'array'],
            'allocations.*.paymentId' => ['required_with:allocations', 'integer'],
            'allocations.*.amount' => ['required_with:allocations', 'numeric', 'min:0'],
            'allocations.*.receipt' => ['nullable', 'string'],
            'settle_amount' => ['nullable', 'numeric', 'min:0'],
            'date' => ['nullable', 'date'],
            'invoice_group' => ['nullable', 'string', 'max:64'],
            'invoice_name' => ['nullable', 'string', 'max:120'],
            // توضیحاتِ فاکتور — روی همه‌ی اقلامِ همان فاکتور می‌نشیند
            'invoice_note' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
