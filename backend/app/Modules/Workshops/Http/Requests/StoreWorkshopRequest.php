<?php

namespace App\Modules\Workshops\Http\Requests;

use App\Modules\Shared\Support\PaymentMethod;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** مرحله‌ی اولِ کارگاه: دریافت از مشتری + بیعانه. */
class StoreWorkshopRequest extends FormRequest
{
    /**
     * فیلدهای عددیِ خالی («») را null می‌کنیم.
     *
     * فرم وقتی کاربر بیعانه یا قیمت را پر نکند رشته‌ی خالی می‌فرستد و قانونِ
     * numeric آن را رد می‌کرد — یعنی کلِ تعمیر بی‌صدا ثبت نمی‌شد. خالی یعنی صفر.
     */
    protected function prepareForValidation(): void
    {
        $fix = [];
        // ستون‌های عددی در پایگاه‌داده null نمی‌پذیرند؛ خالی یعنی صفر
        foreach (['gold_price', 'gold_weight', 'deposit'] as $key) {
            if ($this->input($key) === '' || $this->input($key) === null) {
                $fix[$key] = 0;
            }
        }
        foreach (['karat', 'gold_type', 'gold_model'] as $key) {
            if ($this->input($key) === '') {
                $fix[$key] = null;
            }
        }
        if ($fix) {
            $this->merge($fix);
        }
    }

    public function rules(): array
    {
        return [
            'customer_name' => ['required', 'string', 'max:255'],
            'date' => ['nullable', 'date'],
            'gold_price' => ['nullable', 'numeric'],
            'gold_weight' => ['nullable', 'numeric'],
            'gold_type' => ['nullable', 'string', 'max:255'],
            'gold_model' => ['nullable', 'string', 'max:255'],
            'karat' => ['nullable', 'string', 'max:32'],
            'description' => ['nullable', 'string'],
            'deposit' => ['nullable', 'numeric'],
            'deposit_account_id' => ['nullable', 'exists:bank_accounts,id'],
            'deposit_method' => ['nullable', Rule::in(PaymentMethod::INCOMING_METHODS)],
            'deposit_pos_device_id' => ['nullable', 'exists:pos_devices,id'],
            'deposit_partner_id' => ['nullable', 'exists:contacts,id'],
            'deposit_bank' => ['nullable', 'array'],
            'image' => ['nullable', 'string'],
        ];
    }
}
