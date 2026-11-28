<?php

namespace App\Modules\Banking\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Banking\Models\PosDevice;
use App\Modules\Banking\Services\AccountMovements;
use Illuminate\Http\Request;

/**
 * دستگاه‌های پوز. مشاهده برای همه (لازمِ فرم تسویه)، مدیریت فقط سوپرادمین.
 */
class PosDeviceController extends Controller
{
    public function index()
    {
        return PosDevice::orderByDesc('is_active')->orderBy('title')->get();
    }

    public function store(Request $r)
    {
        $data = $r->validate([
            'title' => ['required', 'string', 'max:255'],
            'terminal_number' => ['nullable', 'string', 'max:64'],
            'bank_name' => ['nullable', 'string', 'max:255'],
            'bank_account_id' => ['nullable', 'exists:bank_accounts,id'],
            'contact_id' => ['nullable', 'exists:contacts,id'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        return response()->json(PosDevice::create($data)->refresh(), 201);
    }

    public function update(Request $r, PosDevice $pos_device)
    {
        $data = $r->validate([
            'title' => ['sometimes', 'string', 'max:255'],
            'terminal_number' => ['nullable', 'string', 'max:64'],
            'bank_name' => ['nullable', 'string', 'max:255'],
            'bank_account_id' => ['nullable', 'exists:bank_accounts,id'],
            'contact_id' => ['nullable', 'exists:contacts,id'],
            'is_active' => ['nullable', 'boolean'],
        ]);
        $pos_device->update($data);

        return $pos_device;
    }

    public function destroy(PosDevice $pos_device)
    {
        $pos_device->delete();

        return response()->noContent();
    }

    /** گردشِ خط‌به‌خطِ دستگاه — همان منابعِ «موجودیِ پوز». */
    public function movements(PosDevice $pos_device)
    {
        return response()->json(AccountMovements::forPos($pos_device->id));
    }
}
