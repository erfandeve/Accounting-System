<?php
namespace App\Modules\Banking\Models;

use App\Modules\Auditing\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;
class BankAccount extends Model {
    use Auditable;

    protected $fillable = [
        'title','bank_name','account_number','card_number','sheba','holder_name','contact_id','is_active',
    ];
    protected $casts = ['is_active' => 'boolean'];
}
