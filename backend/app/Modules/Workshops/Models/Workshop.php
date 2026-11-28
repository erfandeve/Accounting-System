<?php
namespace App\Modules\Workshops\Models;

use App\Modules\Auditing\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;
class Workshop extends Model {
    use Auditable;

    protected $fillable = [
        'customer_name','workshop_name','workshop_name_id','date','gold_price','gold_weight','gold_type','gold_model','karat','description',
        'deposit','deposit_account_id','deposit_method','deposit_partner_id','deposit_bank','deposit_current_payment_id','deposit_pos_device_id','deposit_pos_settles_at','image','status','added_weight','wage','paid_weight','paid_amount','paid_account_id','shop_gold_price','profit','profit_mode',
        'final_amount','final_account_id','final_method','final_partner_id','final_bank','final_current_payment_id','final_pos_device_id','final_pos_settles_at','received_at','finished_at','in_shop_at','delivered_at','paid_at',
    ];
    protected $casts = [
        'date' => 'datetime', 'gold_price' => 'float', 'gold_weight' => 'float',
        'deposit' => 'float', 'added_weight' => 'float', 'wage' => 'float',
        'paid_weight' => 'float', 'paid_amount' => 'float',
        'shop_gold_price' => 'float', 'profit' => 'float',
        'final_amount' => 'float',
        'deposit_bank' => 'array', 'final_bank' => 'array',
        'deposit_pos_settles_at' => 'datetime', 'final_pos_settles_at' => 'datetime',
        'received_at' => 'datetime', 'finished_at' => 'datetime', 'in_shop_at' => 'datetime',
        'delivered_at' => 'datetime', 'paid_at' => 'datetime',
    ];
}
