<?php

namespace App\Modules\Stock\Http\Controllers;

use App\Modules\Stock\Services\InventoryService;
use App\Modules\Shared\Support\Jalali;
use App\Http\Controllers\Controller;
use App\Modules\Stock\Models\InventoryDeposit;
use Illuminate\Http\Request;

class InventoryController extends Controller
{
    // موجودی جاری + اطلاعات جانبی
    public function index()
    {
        return response()->json([
            'inventory' => InventoryService::compute(),         // { productId: qty }
            'cashProductId' => InventoryService::cashProductId(),
            'depositsThisMonth' => $this->depositsThisMonth(),
        ]);
    }

    public function deposits()
    {
        return InventoryDeposit::orderByDesc('id')->get();
    }

    public function storeDeposit(Request $r)
    {
        $data = $r->validate([
            'product_id' => ['required', 'exists:products,id'],
            'quantity' => ['required', 'numeric'],
        ]);

        return response()->json(InventoryDeposit::create($data), 201);
    }

    private function depositsThisMonth(): float
    {
        $start = Jalali::monthStart();

        return (float) InventoryDeposit::where('created_at', '>=', $start)->sum('quantity');
    }
}
