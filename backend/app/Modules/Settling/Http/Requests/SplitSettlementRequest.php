<?php

namespace App\Modules\Settling\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** ریز پرداخت: تقسیمِ مبلغ بین چند روشِ پرداخت. */
class SplitSettlementRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'contact_id' => ['required', 'exists:contacts,id'],
            'scope' => ['nullable', Rule::in(['dashboard', 'market'])],
            'lines' => ['required', 'array', 'min:1'],
            ...SettlementLines::rules(),
            'date' => ['nullable', 'date'],
            'note' => ['nullable', 'string', 'max:1000'],
            'target_transaction_id' => ['nullable', 'exists:transactions,id'],
        ];
    }
}
