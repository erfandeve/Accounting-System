<?php

namespace App\Modules\Laboratory\Models;

use App\Modules\Auditing\Concerns\Auditable;

use Illuminate\Database\Eloquent\Model;

class LabName extends Model
{
    use Auditable;

    protected $fillable = ['name', 'phone'];
}
