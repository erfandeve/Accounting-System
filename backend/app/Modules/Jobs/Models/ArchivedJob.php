<?php
namespace App\Modules\Jobs\Models;

use App\Modules\Auditing\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;
class ArchivedJob extends Model {
    use Auditable;

    protected $fillable = ['kind','payload','title','deleted_at'];
    protected $casts = ['payload' => 'array', 'deleted_at' => 'datetime'];
}
