<?php
namespace App\Modules\Investing\Models;

use App\Modules\Auditing\Concerns\Auditable;
use App\Modules\Contacts\Models\Contact;
use Illuminate\Database\Eloquent\Model;

class Investment extends Model {
    /*
     | updated_at در پنل هیچ‌جا خوانده نمی‌شود و فقط حجمِ فهرست‌ها را بالا
     | می‌برد (در دادهٔ واقعی ده‌ها کیلوبایت در هر تازه‌سازی). خودِ ستون سرِ
     | جایش است و Eloquent مثلِ قبل نگهش می‌دارد؛ فقط در پاسخ نمی‌آید.
     */
    protected $hidden = ['updated_at'];

    use Auditable;

    protected $fillable = [
        'contact_id','product_id','base_type','product_name','amount',
        'received_product_id','received_product_name','received_quantity','received_rial',
        'monthly_rate','auto_rate','months','currency_type','is_legacy','is_forward','final_price',
        'income','accrued_income','pending_adjust','prior_income','start_date','last_accrual','status','closed_at',
    ];
    protected $casts = [
        'amount' => 'float', 'received_quantity' => 'float', 'received_rial' => 'float',
        'monthly_rate' => 'float', 'auto_rate' => 'boolean', 'months' => 'integer',
        'is_legacy' => 'boolean', 'is_forward' => 'boolean', 'final_price' => 'float', 'income' => 'float', 'accrued_income' => 'float', 'pending_adjust' => 'float', 'prior_income' => 'float',
        'start_date' => 'datetime', 'last_accrual' => 'datetime', 'closed_at' => 'datetime',
    ];
    public function contact() { return $this->belongsTo(Contact::class); }
}
