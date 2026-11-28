<?php

namespace App\Modules\Banking\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** افزودنِ عکسِ فیش به یک پرداختنیِ جاری. */
class ReceiptRequest extends FormRequest
{
    public function rules(): array
    {
        return ['receipt' => ['required', 'string']];
    }
}
