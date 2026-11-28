<?php

namespace App\Modules\Laboratory\Services;

use App\Modules\Banking\Services\CurrentPaymentService;
use App\Modules\Banking\Services\PartnerSettlement;
use App\Modules\Laboratory\Models\LabName;
use App\Modules\Laboratory\Models\LabPayment;
use Illuminate\Support\Facades\DB;

/** ثبت و حذفِ پرداختِ بدهی به آزمایشگاه — همان قاعده‌ی کارگاه. */
class LabPaymentService
{
    public static function create(array $data): LabPayment
    {
        $name = LabName::find($data['lab_name_id']);
        $amount = (float) ($data['amount'] ?? 0);

        return DB::transaction(function () use ($data, $name, $amount) {
            $currentPaymentId = PartnerSettlement::register(
                party: 'آزمایشگاه: '.$name?->name,
                method: $data['method'],
                amount: $amount,
                bank: $data['bank'] ?? [],
                phone: $name?->phone,
                partnerId: $data['partner_id'] ?? null,
                account: $data['account'] ?? [],
                partnerLabel: 'بدهی آزمایشگاه به همکار',
                partnerContext: $name?->name,
            );

            return LabPayment::create([
                'lab_name_id' => $data['lab_name_id'],
                'method' => $data['method'],
                'amount' => $amount,
                'gold_weight' => (float) ($data['gold_weight'] ?? 0),
                'product_id' => $data['product_id'] ?? null,
                'bank_account_id' => $data['bank_account_id'] ?? null,
                'partner_id' => $data['partner_id'] ?? null,
                'bank' => $data['bank'] ?? null,
                'current_payment_id' => $currentPaymentId,
                'date' => ! empty($data['date']) ? $data['date'] : now(),
            ]);
        });
    }

    /** حذف — پرداختنیِ جاریِ ساخته‌شده هم با آن می‌رود. */
    public static function destroy(LabPayment $payment): void
    {
        DB::transaction(function () use ($payment) {
            CurrentPaymentService::drop($payment->current_payment_id);
            $payment->delete();
        });
    }
}
