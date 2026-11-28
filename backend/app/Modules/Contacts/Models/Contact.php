<?php
namespace App\Modules\Contacts\Models;

use App\Modules\Auditing\Concerns\Auditable;
use Illuminate\Database\Eloquent\Model;
class Contact extends Model {
    /*
     | updated_at در پنل هیچ‌جا خوانده نمی‌شود و فقط حجمِ فهرست‌ها را بالا
     | می‌برد (در دادهٔ واقعی ده‌ها کیلوبایت در هر تازه‌سازی). خودِ ستون سرِ
     | جایش است و Eloquent مثلِ قبل نگهش می‌دارد؛ فقط در پاسخ نمی‌آید.
     */
    protected $hidden = ['updated_at'];

    use Auditable;

    protected $fillable = ['name', 'phone', 'national_id', 'scope', 'is_staff', 'partner_accounts'];
    protected $casts = ['partner_accounts' => 'array', 'is_staff' => 'boolean'];
}
