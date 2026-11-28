<?php
namespace App\Modules\Expenses\Models;

use App\Modules\Auditing\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;
class Expense extends Model {
    use Auditable;

    protected $fillable = ['type','amount'];
    protected $casts = ['amount' => 'float'];
}
