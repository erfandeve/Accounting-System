<?php

namespace App\Modules\Workshops\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/** انتخابِ نامِ کارگاه (مرحله‌ی دوم). */
class AssignWorkshopRequest extends FormRequest
{
    public function rules(): array
    {
        return ['workshop_name_id' => ['required', 'exists:workshop_names,id']];
    }
}
