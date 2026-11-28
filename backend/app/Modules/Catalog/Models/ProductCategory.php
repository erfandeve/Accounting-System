<?php

namespace App\Modules\Catalog\Models;

use App\Modules\Auditing\Concerns\Auditable;

use Illuminate\Database\Eloquent\Model;

class ProductCategory extends Model
{
    use Auditable;

    protected $fillable = ['key', 'label', 'sort_order'];

    protected $casts = ['sort_order' => 'integer'];
}
