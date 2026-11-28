<?php

namespace App\Modules\Trading\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Trading\Http\Requests\FinalizeInvoiceRequest;
use App\Modules\Trading\Http\Requests\SettleZeroInvoiceRequest;
use App\Modules\Trading\Http\Requests\StoreTransactionRequest;
use App\Modules\Trading\Http\Requests\UpdateTransactionRequest;
use App\Modules\Shared\Http\ListQuery;
use App\Modules\Investing\Models\InvestmentOp;
use App\Modules\Investing\Services\InvestmentOpService;
use App\Modules\Trading\Models\Transaction;
use App\Modules\Trading\Services\AccountService;
use App\Modules\Trading\Services\InvoiceService;
use App\Modules\Trading\Services\TransactionService;
use Illuminate\Http\Request;

/**
 * لایه‌ی HTTPِ ریزمعاملات — اعتبارسنجی در FormRequestها و قواعدِ پول در سرویس‌هاست؛
 * اینجا فقط ورودی به سرویس داده می‌شود و پاسخ ساخته می‌شود.
 */
class TransactionController extends Controller
{
    /**
     * فهرستِ ریزمعاملات.
     *
     * فیلترهای اختیاری: scope، status، contact_id، from/to، limit، before_id.
     * بدونِ پارامتر همان چیزی برمی‌گردد که تا امروز برمی‌گشت — تا رفتارِ فعلی
     * عوض نشود — ولی سقفِ ایمنیِ ListQuery جلوی پاسخِ صدها مگابایتی را می‌گیرد.
     */
    public function index(Request $r)
    {
        $q = Transaction::query();
        foreach (['scope', 'status', 'contact_id', 'invoice_group'] as $filter) {
            if ($r->filled($filter)) {
                $q->where($filter, $r->query($filter));
            }
        }

        return ListQuery::apply($q->orderBy('id'), $r, 'date')->get();
    }

    public function store(StoreTransactionRequest $r)
    {
        return response()->json(TransactionService::create($r->validated()), 201);
    }

    /** بستنِ اقلامی از فاکتور که اثرِ ریالی ندارند (مثلِ تبدیل یا کالا به کالا). */
    public function settleZeroInvoice(SettleZeroInvoiceRequest $r)
    {
        $data = $r->validated();

        return response()->json(InvoiceService::settleZeroItems(
            $data['contact_id'],
            $data['invoice_group'] ?? null,
            $data['transaction_ids'] ?? [],
        ));
    }

    public function update(UpdateTransactionRequest $r, Transaction $transaction)
    {
        $updated = TransactionService::update(
            $transaction,
            $r->validated(),
            (bool) $r->user()?->isSuper(),
        );

        return $updated
            ?? response()->json(['message' => 'ویرایش معامله‌ی پرداخت‌شده فقط توسط سوپرادمین مجاز است.'], 403);
    }

    /** بازگشتِ یک معامله‌ی پرداخت‌شده به پیش‌نویس، همراه با برگشتِ اثرِ پولش. */
    public function toDraft(Transaction $transaction)
    {
        /*
         | اگر این ریزمعامله اثرِ ریالیِ یک عملیاتِ سرمایه‌گذاری است، برگشتش
         | همان عملیات را هم برمی‌گرداند. پس عملیاتِ وابسته‌ی همان سرمایه
         | (برداشت، محاسبه‌ی درآمد، تبدیل) اول معلق می‌شوند تا با ثبتِ دوباره‌ی
         | همین فاکتور — حتی با مقدارِ تازه — روی سرمایه‌ی تازه از نو اعمال شوند.
         */
        $op = InvestmentOp::where('account_tx_id', $transaction->id)->first();
        $suspended = $op ? InvestmentOpService::suspendDependents($op) : [];

        TransactionService::toDraft($transaction);

        $out = $transaction->fresh();
        $out->suspended_dependents = $suspended;

        return $out;
    }

    /** قطعی‌کردنِ یک معامله‌ی پیش‌نویسِ بازار. */
    public function toPaid(Transaction $transaction)
    {
        if ($transaction->scope !== 'market') {
            return response()->json(['message' => 'این عملیات فقط برای معاملات بازار است.'], 422);
        }
        TransactionService::toPaid($transaction);

        return $transaction->fresh();
    }

    /** حذف → برگشتِ کاملِ اثرات و انتقال به بایگانی. */
    public function destroy(Request $r, Transaction $transaction)
    {
        if ($transaction->status === 'paid' && ! $r->user()?->isSuper()) {
            return response()->json(['message' => 'حذف معامله‌ی پرداخت‌شده فقط توسط سوپرادمین مجاز است.'], 403);
        }

        TransactionService::archive($transaction);

        return response()->noContent();
    }

    public function accountBalance(Request $r, int $contactId)
    {
        return response()->json([
            'balance' => AccountService::balance($contactId, $r->query('scope', 'dashboard')),
        ]);
    }

    /** نهایی‌سازیِ حساب/فاکتور با قیمتِ نهایی (تخفیف). */
    public function finalize(FinalizeInvoiceRequest $r)
    {
        $data = $r->validated();

        if (($data['final_amount'] ?? null) === null) {
            InvoiceService::clearFinalPrice($data['invoice_group']);

            return response()->json(['ok' => true, 'cleared' => true]);
        }

        return response()->json(InvoiceService::setFinalPrice(
            $data['contact_id'],
            $data['scope'] ?? 'dashboard',
            (float) $data['final_amount'],
            $data['invoice_group'] ?? null,
        ));
    }

    /**
     * توضیحاتِ فاکتور — روی همه‌ی اقلامِ همان فاکتور (ریزمعامله و سرمایه‌گذاری)
     * می‌نشیند تا با هر کدام که خوانده شود، همان متن دیده شود.
     */
    public function invoiceNote(Request $r)
    {
        $data = $r->validate([
            'invoice_group' => ['required', 'string', 'max:64'],
            'note' => ['nullable', 'string', 'max:1000'],
        ]);
        $note = trim((string) ($data['note'] ?? '')) ?: null;

        Transaction::where('invoice_group', $data['invoice_group'])->update(['invoice_note' => $note]);
        InvestmentOp::where('invoice_group', $data['invoice_group'])->update(['invoice_note' => $note]);

        return response()->json(['ok' => true]);
    }

    /**
     * تاریخِ یک فاکتور — روی همه‌ی اقلامش می‌نشیند.
     *
     * تاریخ دیگر قلم‌به‌قلم پرسیده نمی‌شود؛ یک تاریخ برای کلِ فاکتور گرفته
     * می‌شود و از این‌جا روی ریزمعامله‌ها و عملیاتِ سرمایه‌گذاریِ همان فاکتور
     * نوشته می‌شود. عملیاتِ سرمایه‌گذاری تاریخش را داخلِ params نگه می‌دارد:
     * «افزودن» در startDate (مبنای محاسبه‌ی سود) و بقیه در date.
     */
    public function invoiceDate(Request $r)
    {
        $data = $r->validate([
            'invoice_group' => ['required', 'string', 'max:64'],
            'date' => ['nullable', 'date'],
        ]);
        $date = ! empty($data['date']) ? \Carbon\Carbon::parse($data['date']) : null;
        if (! $date) {
            return response()->json(['ok' => true, 'skipped' => true]);
        }

        Transaction::where('invoice_group', $data['invoice_group'])->update(['date' => $date]);

        /*
         | فقط عملیاتِ هنوز-اعمال‌نشده. عملیاتِ مادی‌شده تاریخش را روی خودِ
         | سرمایه نشانده (مبنای سودِ ماه‌های گذشته)؛ عوض‌کردنِ بی‌سروصدای
         | params، درآمدِ حساب‌شده را با تاریخِ تازه ناهم‌خوان می‌کرد. برای
         | اصلاحِ تاریخِ یک سرمایه‌ی قطعی، همان فاکتور برگشت و دوباره ثبت می‌شود.
         */
        $ops = InvestmentOp::where('invoice_group', $data['invoice_group'])
            ->whereNull('reversal')
            ->get();
        foreach ($ops as $op) {
            $params = (array) ($op->params ?? []);
            $key = $op->op === 'add' ? 'startDate' : 'date';
            if (($params[$key] ?? null) === $date->toISOString()) {
                continue;
            }
            $params[$key] = $date->toISOString();
            $op->update(['params' => $params]);
        }

        return response()->json(['ok' => true]);
    }
}
