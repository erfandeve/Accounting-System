<?php

namespace App\Modules\Settling\Http\Requests;

/** شکلِ مشترکِ «خطوطِ پرداخت» — هم در ریز پرداخت و هم در پرداختِ فاکتور. */
class SettlementLines
{
    public static function rules(): array
    {
        return [
            'lines.*.method' => ['required', 'string', 'max:32'],
            'lines.*.amount' => ['required', 'numeric', 'min:0'],
            'lines.*.bankAccountId' => ['nullable', 'exists:bank_accounts,id'],
            'lines.*.posDeviceId' => ['nullable', 'exists:pos_devices,id'],
            'lines.*.bank' => ['nullable', 'array'],
        ];
    }

    /** جمعِ مبلغِ خطوط — برای شرحِ خوانا در گزارشِ فعالیت‌ها. */
    public static function sum(array $lines): float
    {
        $sum = 0.0;
        foreach ($lines as $line) {
            $sum += (float) ($line['amount'] ?? 0);
        }

        return $sum;
    }
}
