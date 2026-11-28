<?php
namespace App\Modules\Stock\Models;

use App\Modules\Auditing\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;
class InventoryDeposit extends Model {
    use Auditable;

    protected $fillable = ['product_id','quantity'];
    protected $casts = ['quantity' => 'float'];
}
