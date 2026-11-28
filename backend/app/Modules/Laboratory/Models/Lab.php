<?php
namespace App\Modules\Laboratory\Models;

use App\Modules\Auditing\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;
class Lab extends Model {
    use Auditable;

    protected $fillable = [
        'materials','material_type','weight','karat','coin_type','coin_product_id','count','status',
        'lab_name_id','lab_name','stone_deficit','new_weight','new_karat','wage','added_gold','converted_at',
    ];
    protected $casts = [
        'materials' => 'array',
        'weight' => 'float', 'count' => 'integer', 'new_weight' => 'float',
        'wage' => 'float', 'added_gold' => 'float', 'stone_deficit' => 'float', 'converted_at' => 'datetime',
    ];
}
