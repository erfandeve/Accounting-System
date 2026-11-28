<?php

namespace App\Modules\Workshops\Models;

use App\Modules\Auditing\Concerns\Auditable;

use Illuminate\Database\Eloquent\Model;

class WorkshopPayment extends Model
{
    use Auditable;

    protected $fillable = [
        'workshop_name_id', 'method', 'amount', 'gold_weight', 'product_id',
        'bank_account_id', 'partner_id', 'bank', 'current_payment_id', 'date',
    ];

    protected $casts = [
        'amount' => 'float',
        'gold_weight' => 'float',
        'bank' => 'array',
        'date' => 'datetime',
    ];
}
