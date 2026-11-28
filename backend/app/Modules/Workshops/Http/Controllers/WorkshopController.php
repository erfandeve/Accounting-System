<?php

namespace App\Modules\Workshops\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Workshops\Http\Requests\AssignWorkshopRequest;
use App\Modules\Workshops\Http\Requests\DeliverWorkshopRequest;
use App\Modules\Workshops\Http\Requests\StoreWorkshopRequest;
use App\Modules\Workshops\Http\Requests\ToShopRequest;
use App\Modules\Workshops\Models\Workshop;
use App\Modules\Workshops\Services\WorkshopService;

/** لایه‌ی HTTPِ کارگاه — قواعدِ چهار مرحله در WorkshopService است. */
class WorkshopController extends Controller
{
    public function index()
    {
        return Workshop::orderByDesc('id')->get();
    }

    public function store(StoreWorkshopRequest $r)
    {
        return response()->json(WorkshopService::receive($r->validated()), 201);
    }

    public function assign(AssignWorkshopRequest $r, Workshop $workshop)
    {
        return WorkshopService::assign($workshop, (int) $r->validated()['workshop_name_id']);
    }

    public function toShop(ToShopRequest $r, Workshop $workshop)
    {
        return WorkshopService::toShop($workshop, $r->validated());
    }

    public function deliver(DeliverWorkshopRequest $r, Workshop $workshop)
    {
        return WorkshopService::deliver($workshop, $r->validated());
    }

    public function back(Workshop $workshop)
    {
        return WorkshopService::back($workshop);
    }

    public function destroy(Workshop $workshop)
    {
        WorkshopService::archive($workshop);

        return response()->noContent();
    }
}
