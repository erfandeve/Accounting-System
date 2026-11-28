<?php

namespace App\Modules\Laboratory\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Laboratory\Models\LabName;
use Illuminate\Http\Request;

/** نامِ آزمایشگاه‌هایی که کار به آن‌ها سپرده می‌شود — دقیقاً مثلِ کارگاه‌ها. */
class LabNameController extends Controller
{
    public function index()
    {
        return LabName::orderByDesc('id')->get();
    }

    public function store(Request $r)
    {
        $data = $r->validate([
            'name' => ['required', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:32'],
        ]);

        return response()->json(LabName::create($data)->refresh(), 201);
    }

    public function update(Request $r, LabName $labName)
    {
        $data = $r->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'phone' => ['nullable', 'string', 'max:32'],
        ]);
        $labName->update($data);

        return $labName;
    }

    public function destroy(LabName $labName)
    {
        $labName->delete();

        return response()->noContent();
    }
}
