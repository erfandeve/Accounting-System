<?php
namespace App\Modules\Trading\Models;

use App\Modules\Auditing\Concerns\Auditable;
use App\Modules\Contacts\Models\Contact;
use Illuminate\Database\Eloquent\Model;

class Transaction extends Model {
    /*
     | updated_at در پنل هیچ‌جا خوانده نمی‌شود و فقط حجمِ فهرست‌ها را بالا
     | می‌برد (در دادهٔ واقعی ده‌ها کیلوبایت در هر تازه‌سازی). خودِ ستون سرِ
     | جایش است و Eloquent مثلِ قبل نگهش می‌دارد؛ فقط در پاسخ نمی‌آید.
     */
    protected $hidden = ['updated_at'];

    use Auditable;

    protected $fillable = [
        'contact_id','scope','mode','product_id','invoice_group','invoice_name','invoice_note','bank_account_id','pos_device_id','pos_settles_at','payment_kind','hawala_group','investment_id','base_type','product_name',
        'values','amount','quantity','settled_amount','date','status','paid_at',
    ];
    protected $casts = [
        'values' => 'array',
        'amount' => 'float',
        'quantity' => 'float',
        'settled_amount' => 'float',
        'paid_at' => 'datetime',
        'date' => 'datetime',
        'pos_settles_at' => 'datetime',
    ];
    public function contact() { return $this->belongsTo(Contact::class); }
}
