<?php

namespace App\Modules\Workshops\Http\Requests;

use App\Modules\Shared\Support\PaymentMethod;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** مرحله‌ی چهارم: باقیِ هزینه از مشتری و نحوه‌ی دریافت. */
class DeliverWorkshopRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'final_amount' => ['nullable', 'numeric'],
            'final_account_id' => ['nullable', 'exists:bank_accounts,id'],
            'final_method' => ['nullable', Rule::in(PaymentMethod::INCOMING_METHODS)],
            'final_pos_device_id' => ['nullable', 'exists:pos_devices,id'],
            'final_partner_id' => ['nullable', 'exists:contacts,id'],
            'final_bank' => ['nullable', 'array'],
        ];
    }
}
