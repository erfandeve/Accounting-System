<?php
namespace App\Modules\Catalog\Models;

use App\Modules\Auditing\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;
class Product extends Model {
    use Auditable;

    protected $fillable = ['name', 'base_type', 'category'];
}
