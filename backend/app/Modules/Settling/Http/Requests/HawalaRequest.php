<?php

namespace App\Modules\Settling\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** حواله: جابه‌جایی جنس از پرداخت‌کننده به دریافت‌کننده (ثبت و ویرایش یک شکل دارند). */
class HawalaRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'product_id' => ['required', 'exists:products,id'],
            'quantity' => ['required', 'numeric', 'min:0.0001'],
            'payer_contact_id' => ['required', 'exists:contacts,id'],
            'receiver_contact_id' => ['required', 'exists:contacts,id', 'different:payer_contact_id'],
        ];
    }
}
