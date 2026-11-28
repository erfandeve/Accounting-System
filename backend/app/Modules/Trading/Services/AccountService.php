<?php

namespace App\Modules\Trading\Services;

use App\Modules\Shared\Support\ProductType;
use App\Modules\Trading\Models\Transaction;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;


/**
 * محاسبه‌ی «حساب» مخاطب از روی خرید/فروش‌های تسویه‌نشده (بخش ۷).
 *   خرید → −amount (قرمز) ، فروش → +amount (سبز) ، دریافت/پرداخت بی‌اثر.
 */
class AccountService
{
    public static function signedContribution(Transaction $t): float
    {
        $amt = (float) $t->amount;
        // خرید: پول از ما می‌رود → منفی | فروش: پول به ما می‌رسد → مثبت
        if ($t->mode === ProductType::MODE_BUY) {
            return -$amt;
        }
        if ($t->mode === ProductType::MODE_SELL) {
            return $amt;
        }
        // ریالی: دریافت پول → + ، پرداخت پول → −
        if (ProductType::isCash($t->base_type)) {
            $q = (float) $t->quantity;
            if ($t->mode === ProductType::MODE_RECEIVE) {
                return $q;
            }
            if ($t->mode === ProductType::MODE_PAY) {
                return -$q;
            }
        }

        return 0.0;
    }

    public static function outstanding(Transaction $t): float
    {
        return self::signedContribution($t) - (float) $t->settled_amount;
    }

    public static function affectsAccount(Transaction $t): bool
    {
        if (in_array($t->mode, [ProductType::MODE_BUY, ProductType::MODE_SELL], true)) {
            return true;
        }

        return ProductType::isCash($t->base_type)
            && in_array($t->mode, [ProductType::MODE_RECEIVE, ProductType::MODE_PAY], true);
    }

    /**
     * ریزمعاملات مؤثر بر حساب.
     *   داشبورد: فقط پیش‌نویس‌ها (تسویه‌نشده‌ها)
     *   بازار:   فقط معامله‌های قطعی؛ پیش‌نویسِ بازار هنوز اتفاق نیفتاده و روی حساب
     *            اثری ندارد (مانده‌اش با settled_amount کم می‌شود)
     *
     * @return Collection<int, Transaction>
     */
    public static function drafts(int $contactId, string $scope = 'dashboard'): Collection
    {
        return self::draftsQuery($contactId, $scope)->get();
    }

    /**
     * همان فهرست، ولی با قفلِ نوشتن.
     *
     * هر جا ماندهٔ حساب را می‌خوانیم و بعد settled_amount را عوض می‌کنیم باید از
     * این استفاده شود، وگرنه دو کاربر هم‌زمان مانده‌ی یکسان می‌خوانند و هر دو
     * پرداخت را اعمال می‌کنند (lost update) و پول دوبار تسویه می‌شود.
     *
     * حتماً داخلِ DB::transaction صدا زده شود؛ بیرونِ تراکنش قفل بی‌اثر است.
     *
     * @return Collection<int, Transaction>
     */
    public static function draftsForUpdate(int $contactId, string $scope = 'dashboard'): Collection
    {
        return self::draftsQuery($contactId, $scope)->lockForUpdate()->get();
    }

    /** کوئریِ پایه — تا شرطِ «کدام ردیف‌ها» فقط یک جا تعریف شده باشد. */
    private static function draftsQuery(int $contactId, string $scope)
    {
        return Transaction::where('contact_id', $contactId)
            ->where('scope', $scope)
            ->where('status', $scope === 'market' ? 'paid' : 'draft');
    }

    public static function balance(int $contactId, string $scope = 'dashboard'): float
    {
        return self::drafts($contactId, $scope)
            ->filter(fn (Transaction $t) => self::affectsAccount($t))
            ->reduce(fn ($carry, Transaction $t) => $carry + self::outstanding($t), 0.0);
    }

    /**
     * ماندهٔ حسابِ همه‌ی مخاطبینِ یک دامنه، با یک کوئری.
     *
     * جایگزینِ حلقه‌ای که برای هر مخاطب یک بار balance() صدا می‌زد: با ۵۰۰ مخاطب
     * آن حلقه ۵۰۰ کوئری می‌زد و همه‌ی پیش‌نویس‌ها را به رم می‌آورد.
     *
     * قاعده‌ی ماندهٔ هر ردیف همان signedContribution منهای settled_amount است:
     *   خرید → −amount ، فروش → +amount ، ریالیِ دریافت/پرداخت → ±quantity
     *
     * @return array<int, float> نگاشتِ contact_id => مانده
     */
    public static function balances(string $scope = 'dashboard'): array
    {
        $rows = DB::table('transactions')
            ->selectRaw(
                'contact_id, sum(
                    case
                        when mode = ? then -amount - settled_amount
                        when mode = ? then  amount - settled_amount
                        when base_type = ? and mode = ? then  quantity - settled_amount
                        when base_type = ? and mode = ? then -quantity - settled_amount
                        else 0
                    end
                ) as balance',
                [
                    ProductType::MODE_BUY,
                    ProductType::MODE_SELL,
                    'cash', ProductType::MODE_RECEIVE,
                    'cash', ProductType::MODE_PAY,
                ],
            )
            ->where('scope', $scope)
            ->where('status', $scope === 'market' ? 'paid' : 'draft')
            ->groupBy('contact_id')
            ->get();

        return $rows->mapWithKeys(fn ($r) => [(int) $r->contact_id => (float) $r->balance])->all();
    }
}
