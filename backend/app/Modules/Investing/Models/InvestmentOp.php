<?php

namespace App\Modules\Investing\Models;

use App\Modules\Auditing\Concerns\Auditable;
use App\Modules\Contacts\Models\Contact;
use Illuminate\Database\Eloquent\Model;



class InvestmentOp extends Model
{
    /*
     | updated_at در پنل هیچ‌جا خوانده نمی‌شود و فقط حجمِ فهرست‌ها را بالا
     | می‌برد (در دادهٔ واقعی ده‌ها کیلوبایت در هر تازه‌سازی). خودِ ستون سرِ
     | جایش است و Eloquent مثلِ قبل نگهش می‌دارد؛ فقط در پاسخ نمی‌آید.
     */
    protected $hidden = ['updated_at'];

    use Auditable;

    protected $fillable = [
        'contact_id', 'op', 'investment_id', 'prior_investment_id', 'suspended_by_op_id', 'invoice_group', 'invoice_name', 'invoice_note', 'params', 'label', 'status', 'reversal', 'paid_at', 'account_tx_id', 'mirror_tx_ids',
    ];

    protected $casts = [
        'params' => 'array',
        'reversal' => 'array',
        'mirror_tx_ids' => 'array',
        'paid_at' => 'datetime',
    ];

    public function contact()
    {
        return $this->belongsTo(Contact::class);
    }
}
