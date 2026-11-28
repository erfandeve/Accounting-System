<?php

namespace App\Modules\Banking\Services;

use App\Modules\Shared\Support\PaymentMethod;
use App\Modules\Shared\Support\ProductType;
use App\Modules\Trading\Services\TransactionService;

/**
 * پرداختِ بدهی به یک همکار (کارگاه یا آزمایشگاه) با روش‌های پرداختِ سایت.
 *
 * کارگاه و آزمایشگاه دقیقاً یک قاعده دارند و پیش‌تر این منطق در دو کنترلر کپی شده
 * بود؛ حالا هر دو از همین‌جا استفاده می‌کنند و فقط ردیفِ خودشان را می‌سازند.
 */
class PartnerSettlement
{
    /**
     * اثرِ پولیِ پرداخت را ثبت می‌کند:
     *   کش / حساب به حساب → همان‌جا از صندوق یا حساب می‌رود (خزانه از خودِ رکورد می‌خواند)
     *   پرداختنی جاری     → یک بدهیِ آینده ثبت می‌شود (هنوز پولی نرفته)
     *   مشتری به همکار    → همکار به‌جای ما پرداخته؛ در معاملاتِ همان همکار ثبت می‌شود
     *
     * @param  string  $party  عنوانِ طرفِ بدهکار، مثل «کارگاه: فلانی»
     * @param  array  $account  حسابِ همکار (برای روشِ «مشتری به همکار»)
     * @return int|null  شناسه‌ی پرداختنیِ جاری، اگر ساخته شده باشد
     */
    public static function register(
        string $party,
        string $method,
        float $amount,
        array $bank = [],
        ?string $phone = null,
        ?int $partnerId = null,
        array $account = [],
        string $partnerLabel = '',
        ?string $partnerContext = null,
    ): ?int {
        if ($amount <= 0) {
            return null;
        }

        if ($method === PaymentMethod::CURRENT) {
            // پول قرار است از ما برود
            return CurrentPaymentService::open($party, $amount, CurrentPaymentService::OUT, $bank, $phone)->id;
        }

        if ($method === PaymentMethod::VIA_PARTNER && $partnerId) {
            // همکار بدهیِ ما را پرداخته → بدهیِ ما به او بیشتر شده → «دریافت» (+)
            TransactionService::partnerCashLine(
                partnerId: $partnerId,
                mode: ProductType::MODE_RECEIVE,
                amount: $amount,
                label: $partnerLabel.': '.self::accountLabel($account),
                values: ['account' => $account, 'fromWorkshop' => $partnerContext],
            );
        }

        return null;
    }

    /** «نامِ صاحبِ حساب — شماره‌حساب/شبا» برای نمایش در فهرستِ معاملاتِ همکار. */
    private static function accountLabel(array $account): string
    {
        $holder = $account['holderName']
            ?? trim(($account['name'] ?? '').' '.($account['family'] ?? ''));

        return trim($holder).' — '.($account['accountNumber'] ?? ($account['sheba'] ?? ''));
    }
}
