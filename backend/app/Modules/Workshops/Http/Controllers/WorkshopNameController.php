<?php

namespace App\Modules\Workshops\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Workshops\Models\WorkshopName;
use Illuminate\Http\Request;

/** موجودیتِ نام کارگاه — از این‌ها در ثبت تعمیر انتخاب می‌شود */
class WorkshopNameController extends Controller
{
    public function index()
    {
        return WorkshopName::orderBy('name')->get();
    }

    public function store(Request $r)
    {
        $data = $r->validate([
            'name' => ['required', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:32'],
        ]);

        return response()->json(WorkshopName::create($data), 201);
    }

    public function update(Request $r, WorkshopName $workshop_name)
    {
        $data = $r->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:32'],
        ]);
        $workshop_name->update($data);

        return $workshop_name;
    }

    public function destroy(WorkshopName $workshop_name)
    {
        $workshop_name->delete();

        return response()->noContent();
    }
}
