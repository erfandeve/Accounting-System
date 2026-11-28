<?php

namespace App\Modules\Banking\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Banking\Http\Requests\EntryReceiptRequest;
use App\Modules\Banking\Http\Requests\PayCurrentPaymentRequest;
use App\Modules\Banking\Http\Requests\PayFromCustomerRequest;
use App\Modules\Banking\Http\Requests\ReceiptRequest;
use App\Modules\Banking\Models\CurrentPayment;
use App\Modules\Banking\Services\CurrentPaymentService;
use App\Modules\Contacts\Models\Contact;
use App\Modules\Trading\Services\AccountService;

/** لایه‌ی HTTPِ پرداختنی‌های جاری — قواعد در CurrentPaymentService است. */
class CurrentPaymentController extends Controller
{
    public function index()
    {
        return CurrentPayment::orderByDesc('id')->get();
    }

    /** حذفِ یک بدهیِ جاری از فهرست. */
    public function destroy(CurrentPayment $current_payment)
    {
        $current_payment->delete();

        return response()->noContent();
    }

    /** ست/حذفِ عکسِ فیشِ یک ردیفِ مشخص از جزئیات. */
    public function entryReceipt(EntryReceiptRequest $r, CurrentPayment $current_payment)
    {
        $data = $r->validated();

        return CurrentPaymentService::setEntryReceipt($current_payment, (int) $data['index'], $data['receipt'] ?? null);
    }

    /** افزودنِ عکسِ فیش به یک بدهیِ جاری (بعداً). */
    public function addReceipt(ReceiptRequest $r, CurrentPayment $current_payment)
    {
        return CurrentPaymentService::addReceipt($current_payment, $r->validated()['receipt']);
    }

    /**
     * مشتری‌هایی که حسابشان مثبت است (طلبِ ما از آن‌ها هنوز تسویه نشده) —
     * برای پرداختِ یک «پرداختنی جاری» از محلِ همین طلب.
     */
    public function payableCustomers()
    {
        // ماندهٔ همه‌ی مخاطبین با یک کوئری؛ پیش از این برای هر مخاطب یک کوئریِ
        // جدا زده می‌شد و همه‌ی پیش‌نویس‌هایش به رم می‌آمد.
        $balances = AccountService::balances('dashboard');

        $rows = Contact::where('scope', 'dashboard')->get()
            ->map(fn (Contact $c) => [
                'id' => (string) $c->id,
                'name' => $c->name,
                'balance' => $balances[$c->id] ?? 0.0,
            ])
            ->filter(fn (array $r) => $r['balance'] > 1)
            ->sortByDesc('balance')
            ->values()
            ->all();

        return $rows;
    }

    /** پرداختِ یک پرداختنیِ جاری از محلِ طلبِ یک مشتری. */
    public function payFromCustomer(PayFromCustomerRequest $r, CurrentPayment $current_payment)
    {
        $data = $r->validated();

        return CurrentPaymentService::payFromCustomer(
            $current_payment,
            Contact::find($data['customer_id']),
            (float) $data['amount'],
            $data['receipt'] ?? null,
        );
    }

    /** پرداخت از حساب یا صندوقِ نقد. */
    public function pay(PayCurrentPaymentRequest $r, CurrentPayment $current_payment)
    {
        $data = $r->validated();

        return CurrentPaymentService::pay(
            $current_payment,
            (float) $data['amount'],
            isset($data['account_id']) ? (int) $data['account_id'] : null,
            $data['receipt'] ?? null,
        );
    }
}
