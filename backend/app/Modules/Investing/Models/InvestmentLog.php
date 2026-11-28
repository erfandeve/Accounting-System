<?php
namespace App\Modules\Investing\Models;

use App\Modules\Auditing\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;
class InvestmentLog extends Model {
    /*
     | updated_at در پنل هیچ‌جا خوانده نمی‌شود و فقط حجمِ فهرست‌ها را بالا
     | می‌برد (در دادهٔ واقعی ده‌ها کیلوبایت در هر تازه‌سازی). خودِ ستون سرِ
     | جایش است و Eloquent مثلِ قبل نگهش می‌دارد؛ فقط در پاسخ نمی‌آید.
     */
    protected $hidden = ['updated_at'];

    use Auditable;

    protected $fillable = ['contact_id','investment_id','type','text','meta'];
    protected $casts = ['meta' => 'array'];
}
