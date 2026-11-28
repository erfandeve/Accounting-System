<?php

namespace App\Modules\Laboratory\Services;

use App\Modules\Shared\Support\BoxTotals;
use App\Modules\Workshops\Services\WorkshopLedger;

/** آنچه آزمایشگاه‌ها روی صندوق و حساب‌های ما برمی‌دارند. */
class LabLedger
{
    /** پرداختِ بدهیِ آزمایشگاه‌ها (خروجی) — با همان قاعده‌ی کارگاه. */
    public static function boxTotals(): BoxTotals
    {
        return WorkshopLedger::debtPayments('lab_payments');
    }
}
