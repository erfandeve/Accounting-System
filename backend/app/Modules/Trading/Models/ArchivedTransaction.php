<?php
namespace App\Modules\Trading\Models;

use App\Modules\Auditing\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;
class ArchivedTransaction extends Model {
    use Auditable;

    protected $fillable = [
        'contact_id','scope','mode','product_id','product_name',
        'values','amount','quantity','deleted_at',
    ];
    protected $casts = [
        'values' => 'array', 'amount' => 'float', 'quantity' => 'float', 'deleted_at' => 'datetime',
    ];
}
