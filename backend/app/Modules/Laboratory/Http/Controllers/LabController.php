<?php

namespace App\Modules\Laboratory\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Jobs\Models\ArchivedJob;
use App\Modules\Laboratory\Models\Lab;
use App\Modules\Laboratory\Models\LabName;
use App\Modules\Catalog\Models\Product;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class LabController extends Controller
{
    public function index()
    {
        return Lab::orderByDesc('id')->get();
    }

    public function store(Request $r)
    {
        $data = $r->validate([
            // حالت جدید: چند متریال در یک نوبت
            'materials' => ['nullable', 'array'],
            'materials.*' => ['array'],
            // حالت قدیمی (تک‌متریال) — برای سازگاری
            'material_type' => ['nullable', Rule::in(['gold', 'silver', 'coin'])],
            'weight' => ['nullable', 'numeric'],
            'karat' => ['nullable', 'string', 'max:32'],
            'coin_product_id' => ['nullable', 'exists:products,id'],
            'count' => ['nullable', 'integer'],
            'lab_name_id' => ['nullable', 'exists:lab_names,id'],
            'stone_deficit' => ['nullable', 'numeric'],   // تخمینِ کسریِ نگین (گرم)
        ]);
        if (! empty($data['lab_name_id'])) {
            $data['lab_name'] = LabName::find($data['lab_name_id'])?->name;
        }

        if (! empty($data['materials'])) {
            // نامِ نمایشیِ سکه برای هر متریال از روی محصولِ انتخاب‌شده پر می‌شود
            $data['materials'] = array_map(function ($m) {
                if (! empty($m['coinProductId'])) {
                    $m['coinType'] = Product::find($m['coinProductId'])?->name ?? ($m['coinType'] ?? null);
                }

                return $m;
            }, $data['materials']);
            // ستون قدیمی را با نوعِ اولین متریال پر می‌کنیم تا نمایش‌های قدیمی نشکنند
            $data['material_type'] = $data['materials'][0]['materialType'] ?? null;
        } elseif (! empty($data['coin_product_id'])) {
            $data['coin_type'] = Product::find($data['coin_product_id'])?->name;
        }

        return response()->json(Lab::create($data)->refresh(), 201);
    }

    public function convert(Request $r, Lab $lab)
    {
        $data = $r->validate([
            'new_weight' => ['nullable', 'numeric'],
            'new_karat' => ['nullable', 'string', 'max:32'],
            'wage' => ['nullable', 'numeric'],       // اجرت به گرمِ طلا
            'added_gold' => ['nullable', 'numeric'],
        ]);
        // «طلای اضافه‌شده» همیشه مثبت است — فرقی ندارد ورودی سنگین‌تر بوده یا خروجی
        if (isset($data['added_gold']) && $data['added_gold'] !== null) {
            $data['added_gold'] = abs((float) $data['added_gold']);
        }
        $lab->update(array_merge($data, ['status' => 'done', 'converted_at' => now()]));

        return $lab;
    }

    /** حذف → انتقال به بایگانی */
    public function destroy(Lab $lab)
    {
        ArchivedJob::create([
            'kind' => 'lab',
            'title' => $lab->coin_type ?: $lab->material_type,
            'payload' => $lab->toArray(),
            'deleted_at' => now(),
        ]);
        $lab->delete();

        return response()->noContent();
    }
}
