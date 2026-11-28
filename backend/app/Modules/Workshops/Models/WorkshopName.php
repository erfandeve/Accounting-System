<?php

namespace App\Modules\Workshops\Models;

use App\Modules\Auditing\Concerns\Auditable;

use Illuminate\Database\Eloquent\Model;

class WorkshopName extends Model
{
    use Auditable;

    protected $fillable = ['name', 'phone'];
}
