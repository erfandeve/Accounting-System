<?php
namespace App\Modules\Banking\Models;

use App\Modules\Auditing\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;
class CurrentPayment extends Model {
    use Auditable;

    protected $fillable = [
        'contact_id','settlement_id','contact_name','amount','remaining','direction','product_label',
        'card_number','sheba','holder_name','cards','phone','due_date','due_time','payments','status','settled_at',
    ];
    protected $casts = [
        'amount' => 'float', 'remaining' => 'float', 'cards' => 'array', 'payments' => 'array',
        'due_date' => 'datetime', 'settled_at' => 'datetime',
    ];
}
