<?php

namespace App\Modules\Settling\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** پرداختِ کلِ یک فاکتور. */
class SettleInvoiceRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'contact_id' => ['required', 'exists:contacts,id'],
            'scope' => ['nullable', Rule::in(['dashboard', 'market'])],
            'invoice_group' => ['required', 'string', 'max:64'],
            // ممکن است خالی باشد: وقتی پرداخت با «مشتری به همکار» انجام شده و
            // این فراخوانی فقط برای بستنِ اقلامِ فاکتور است.
            'lines' => ['present', 'array'],
            ...SettlementLines::rules(),
            'date' => ['nullable', 'date'],
            // توضیحاتِ فاکتور — روی خودِ فاکتور نمایش داده می‌شود
            'note' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
