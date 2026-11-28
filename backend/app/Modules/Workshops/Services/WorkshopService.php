<?php

namespace App\Modules\Workshops\Services;

use App\Modules\Banking\Models\PosDevice;
use App\Modules\Banking\Services\CurrentPaymentService;
use App\Modules\Jobs\Models\ArchivedJob;
use App\Modules\Shared\Support\PaymentMethod;
use App\Modules\Shared\Support\ProductType;
use App\Modules\Trading\Services\TransactionService;
use App\Modules\Workshops\Models\Workshop;
use App\Modules\Workshops\Models\WorkshopName;
use Illuminate\Support\Facades\DB;

/**
 * چرخه‌ی چهارمرحله‌ای کارگاه:
 *   received   → دریافت شده از مشتری (همه‌ی اطلاعات به‌جز نام کارگاه)
 *   repairing  → در حال تعمیر در کارگاه (نام کارگاه انتخاب می‌شود)
 *   in_shop    → موجود در مغازه (طلای اضافه‌شده + اجرت کارگاه + پرداختی به کارگاه)
 *   delivered  → تحویل و تسویه (باقیِ هزینه از مشتری + نحوه دریافت)
 */
class WorkshopService
{
    /** ترتیبِ مراحل، برای «بازگشت به مرحله‌ی قبل» */
    private const ORDER = ['received', 'repairing', 'in_shop', 'delivered'];

    /** مرحله‌ی اول: ثبتِ دریافت از مشتری، همراه با بیعانه. */
    public static function receive(array $data): Workshop
    {
        $data = self::withPos($data, 'deposit');

        return DB::transaction(function () use ($data) {
            $w = Workshop::create(array_merge($data, ['status' => 'received', 'received_at' => now()]));

            $currentPaymentId = self::recordIncoming(
                (float) ($data['deposit'] ?? 0),
                $data['deposit_method'] ?? PaymentMethod::CASH,
                $data['deposit_partner_id'] ?? null,
                $data['deposit_bank'] ?? null,
                $w->customer_name,
                'بیعانه‌ی کارگاه',
            );
            if ($currentPaymentId) {
                $w->update(['deposit_current_payment_id' => $currentPaymentId]);
            }

            return $w->refresh();
        });
    }

    /** مرحله‌ی دوم: انتخابِ نامِ کارگاه و رفتن به «در حال تعمیر». */
    public static function assign(Workshop $workshop, int $workshopNameId): Workshop
    {
        $name = WorkshopName::find($workshopNameId);
        $workshop->update([
            'workshop_name_id' => $name->id,
            'workshop_name' => $name->name,
            'status' => 'repairing',
            'finished_at' => now(),
        ]);

        return $workshop;
    }

    /**
     * مرحله‌ی سوم → موجود در مغازه.
     *   طلای اضافه‌شده  → بدهیِ طلاییِ ما به کارگاه
     *   اجرت کارگاه     → بدهیِ ریالیِ ما به کارگاه
     *   قیمتِ طلا و سود → فقط برای محاسبه‌ی مبلغی که مشتری باید بپردازد
     */
    public static function toShop(Workshop $workshop, array $data): Workshop
    {
        $workshop->update(array_merge($data, ['status' => 'in_shop', 'in_shop_at' => now()]));

        return $workshop;
    }

    /** مرحله‌ی چهارم: باقیِ هزینه از مشتری + نحوه‌ی دریافت → تحویل و تسویه. */
    public static function deliver(Workshop $workshop, array $data): Workshop
    {
        $data = self::withPos($data, 'final');

        return DB::transaction(function () use ($workshop, $data) {
            $currentPaymentId = self::recordIncoming(
                (float) ($data['final_amount'] ?? 0),
                $data['final_method'] ?? PaymentMethod::CASH,
                $data['final_partner_id'] ?? null,
                $data['final_bank'] ?? null,
                $workshop->customer_name,
                'تسویه‌ی کارگاه',
            );

            $workshop->update(array_merge($data, [
                'final_current_payment_id' => $currentPaymentId,
                'status' => 'delivered',
                'delivered_at' => now(),
                'paid_at' => now(),
            ]));

            return $workshop->fresh();
        });
    }

    /** بازگشت به مرحله‌ی قبل؛ در مرحله‌ی اول کاری نمی‌کند. */
    public static function back(Workshop $workshop): Workshop
    {
        $index = array_search($workshop->status, self::ORDER, true);
        if ($index === false || $index === 0) {
            return $workshop;
        }
        $workshop->update(['status' => self::ORDER[$index - 1]]);

        return $workshop;
    }

    /** حذف → انتقال به بایگانیِ کارها. */
    public static function archive(Workshop $workshop): void
    {
        DB::transaction(function () use ($workshop) {
            ArchivedJob::create([
                'kind' => 'workshop',
                'title' => $workshop->customer_name,
                'payload' => $workshop->toArray(),
                'deleted_at' => now(),
            ]);
            $workshop->delete();
        });
    }

    /**
     * تکمیلِ فیلدهای «پوز» پیش از ذخیره.
     *
     * پولِ پوز در نهایت روی حسابِ بانکیِ خودِ دستگاه می‌نشیند، ولی نه همین حالا:
     * تا نیمه‌شبِ همان روز هنوز پیشِ کارت‌خوان است. همان قاعده‌ی ریزمعامله‌های
     * پوزی، اینجا هم روی بیعانه و تسویه‌ی کارگاه اعمال می‌شود.
     *
     * @param  string  $prefix  deposit یا final
     */
    private static function withPos(array $data, string $prefix): array
    {
        if (($data[$prefix.'_method'] ?? null) !== PaymentMethod::POS) {
            return $data;
        }

        $device = PosDevice::find($data[$prefix.'_pos_device_id'] ?? null);
        if (! $device) {
            return $data;
        }

        $data[$prefix.'_account_id'] = $device->bank_account_id;
        $data[$prefix.'_pos_settles_at'] = now()->addDay()->startOfDay();

        return $data;
    }

    /**
     * ثبتِ پولِ دریافتی از مشتریِ کارگاه با روش‌های سایت.
     *   کش / حساب به حساب → همان‌جا روی صندوق یا حساب می‌نشیند (خزانه از خودِ رکورد می‌خواند)
     *   پوز               → روی حسابِ همان دستگاه، ولی از نیمه‌شب به بعد
     *   پرداختنی جاری     → یک طلبِ آینده ساخته می‌شود (هنوز پولی نرسیده)
     *   مشتری به همکار    → پول به حسابِ یک همکار رفته؛ در معاملاتِ همان همکار ثبت می‌شود
     *
     * @return int|null  شناسه‌ی پرداختنیِ جاری، اگر ساخته شده باشد
     */
    private static function recordIncoming(float $amount, string $method, ?int $partnerId, ?array $bank, ?string $who, string $title): ?int
    {
        if ($amount <= 0) {
            return null;
        }

        if ($method === PaymentMethod::CURRENT) {
            // پول قرار است به ما برسد
            return CurrentPaymentService::open($title.': '.$who, $amount, CurrentPaymentService::IN, $bank ?? [])->id;
        }

        if ($method === PaymentMethod::VIA_PARTNER && $partnerId) {
            // مشتری پول را به حسابِ همکار ریخته → همکار پولِ ما را دارد،
            // یعنی بدهیِ ما به او کم شده → «پرداخت» (−)
            TransactionService::partnerCashLine(
                partnerId: $partnerId,
                mode: ProductType::MODE_PAY,
                amount: $amount,
                label: $title.': '.$who,
                values: ['fromWorkshop' => $who],
            );
        }

        return null;
    }
}
