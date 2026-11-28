<?php

namespace App\Modules\Laboratory\Models;

use App\Modules\Auditing\Concerns\Auditable;

use Illuminate\Database\Eloquent\Model;

class LabPayment extends Model
{
    use Auditable;

    protected $fillable = [
        'lab_name_id', 'method', 'amount', 'gold_weight', 'product_id',
        'bank_account_id', 'partner_id', 'bank', 'current_payment_id', 'date',
    ];

    protected $casts = [
        'amount' => 'float',
        'gold_weight' => 'float',
        'bank' => 'array',
        'date' => 'datetime',
    ];
}
