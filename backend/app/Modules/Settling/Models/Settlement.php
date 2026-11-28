<?php
namespace App\Modules\Settling\Models;

use App\Modules\Auditing\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;
class Settlement extends Model {
    use Auditable;

    protected $fillable = ['contact_id','scope','invoice_group','direction','method','pos_device_id','amount','allocations','note','date'];
    protected $casts = ['allocations' => 'array', 'amount' => 'float', 'date' => 'datetime'];
}
