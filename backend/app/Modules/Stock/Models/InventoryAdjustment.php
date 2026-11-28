<?php
namespace App\Modules\Stock\Models;

use App\Modules\Auditing\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;
class InventoryAdjustment extends Model {
    use Auditable;

    protected $fillable = ['product_id','delta','reason'];
    protected $casts = ['delta' => 'float'];
}
