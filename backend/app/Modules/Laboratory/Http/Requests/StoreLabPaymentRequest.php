<?php

namespace App\Modules\Laboratory\Http\Requests;

use App\Modules\Shared\Support\PaymentMethod;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/** پرداختِ بدهی به آزمایشگاه — با روش‌های پرداختِ سایت به‌علاوه‌ی «طلا». */
class StoreLabPaymentRequest extends FormRequest
{
    public function rules(): array
    {
        return [
            'lab_name_id' => ['required', 'exists:lab_names,id'],
            'method' => ['required', Rule::in(PaymentMethod::PARTY_METHODS)],
            'amount' => ['nullable', 'numeric', 'min:0'],
            'gold_weight' => ['nullable', 'numeric', 'min:0'],
            'product_id' => ['nullable', 'exists:products,id'],   // «پرداخت طلایی»: از موجودیِ همین محصول کم می‌شود
            'bank_account_id' => ['nullable', 'exists:bank_accounts,id'],
            'partner_id' => ['nullable', 'exists:contacts,id'],
            'bank' => ['nullable', 'array'],
            'account' => ['nullable', 'array'],   // حسابِ همکار برای «مشتری به همکار»
            'date' => ['nullable', 'date'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $v) {
            if ((float) $this->input('amount', 0) <= 0 && (float) $this->input('gold_weight', 0) <= 0) {
                $v->errors()->add('amount', 'مبلغ یا وزنِ پرداختی را وارد کنید.');
            }
            // «پرداخت طلایی» بدونِ نوعِ طلا معنا ندارد؛ نمی‌دانیم از موجودیِ کدام محصول کم شود.
            if ($this->input('method') === PaymentMethod::GOLD && ! $this->filled('product_id')) {
                $v->errors()->add('product_id', 'نوع طلای پرداختی را انتخاب کنید.');
            }
        }];
    }
}
