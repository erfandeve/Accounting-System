<?php

namespace App\Modules\Workshops\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Workshops\Http\Requests\StoreWorkshopPaymentRequest;
use App\Modules\Workshops\Models\WorkshopPayment;
use App\Modules\Workshops\Services\WorkshopPaymentService;

/**
 * پرداختِ بدهی به کارگاه — با همان روش‌های پرداختِ مشتری‌های معمولی:
 *   کش | حساب به حساب | پرداختنی جاری (بدهیِ آینده) | مشتری به همکار | طلا
 */
class WorkshopPaymentController extends Controller
{
    public function index()
    {
        return WorkshopPayment::orderByDesc('id')->get();
    }

    public function store(StoreWorkshopPaymentRequest $r)
    {
        return response()->json(WorkshopPaymentService::create($r->validated()), 201);
    }

    public function destroy(WorkshopPayment $workshopPayment)
    {
        WorkshopPaymentService::destroy($workshopPayment);

        return response()->noContent();
    }
}
