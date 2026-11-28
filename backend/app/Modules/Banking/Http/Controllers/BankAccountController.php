<?php

namespace App\Modules\Banking\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Banking\Models\BankAccount;
use App\Modules\Banking\Services\AccountMovements;
use Illuminate\Http\Request;

/**
 * حساب‌های بانکی فروشگاه. مشاهده برای همه‌ی کاربران احرازشده (چون در فرم‌های
 * کارگاه و بازار لازم است)، ولی ساخت/ویرایش/حذف فقط سوپرادمین.
 */
class BankAccountController extends Controller
{
    public function index()
    {
        return BankAccount::orderByDesc('is_active')->orderBy('title')->get();
    }

    public function store(Request $r)
    {
        $data = $r->validate([
            'title' => ['required', 'string', 'max:255'],
            'bank_name' => ['nullable', 'string', 'max:255'],
            'account_number' => ['nullable', 'string', 'max:64'],
            'card_number' => ['nullable', 'string', 'max:32'],
            'sheba' => ['nullable', 'string', 'max:40'],
            'holder_name' => ['nullable', 'string', 'max:255'],
            // صاحبِ حساب — همکار یا پرسنل؛ خالی یعنی حسابِ خودِ مغازه
            'contact_id' => ['nullable', 'exists:contacts,id'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        return response()->json(BankAccount::create($data), 201);
    }

    public function update(Request $r, BankAccount $bank_account)
    {
        $data = $r->validate([
            'title' => ['sometimes', 'string', 'max:255'],
            'bank_name' => ['nullable', 'string', 'max:255'],
            'account_number' => ['nullable', 'string', 'max:64'],
            'card_number' => ['nullable', 'string', 'max:32'],
            'sheba' => ['nullable', 'string', 'max:40'],
            'holder_name' => ['nullable', 'string', 'max:255'],
            'contact_id' => ['nullable', 'exists:contacts,id'],
            'is_active' => ['nullable', 'boolean'],
        ]);
        $bank_account->update($data);

        return $bank_account;
    }

    /** گردشِ خط‌به‌خطِ حساب؛ جمعش همان موجودیِ حساب در خزانه است. */
    public function movements(BankAccount $bank_account)
    {
        return response()->json(AccountMovements::forAccount($bank_account->id));
    }

    /** گردشِ خط‌به‌خطِ صندوقِ نقد — همان چیزی که در خزانه «صندوق نقد» است. */
    public function cashMovements()
    {
        return response()->json(AccountMovements::forCash());
    }

    public function destroy(BankAccount $bank_account)
    {
        $bank_account->delete();

        return response()->noContent();
    }
}
