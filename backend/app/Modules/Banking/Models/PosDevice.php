<?php
namespace App\Modules\Banking\Models;

use App\Modules\Auditing\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;
class PosDevice extends Model {
    use Auditable;

    protected $fillable = ['title','terminal_number','bank_name','bank_account_id','contact_id','is_active'];
    protected $casts = ['is_active' => 'boolean'];
}
