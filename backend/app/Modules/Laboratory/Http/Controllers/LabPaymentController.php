<?php

namespace App\Modules\Laboratory\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Laboratory\Http\Requests\StoreLabPaymentRequest;
use App\Modules\Laboratory\Models\LabPayment;
use App\Modules\Laboratory\Services\LabPaymentService;

/**
 * پرداختِ بدهی به آزمایشگاه — با همان روش‌های پرداختِ مشتری‌های معمولی:
 *   کش | حساب به حساب | پرداختنی جاری (بدهیِ آینده) | مشتری به همکار | طلا
 */
class LabPaymentController extends Controller
{
    public function index()
    {
        return LabPayment::orderByDesc('id')->get();
    }

    public function store(StoreLabPaymentRequest $r)
    {
        return response()->json(LabPaymentService::create($r->validated()), 201);
    }

    public function destroy(LabPayment $labPayment)
    {
        LabPaymentService::destroy($labPayment);

        return response()->noContent();
    }
}
