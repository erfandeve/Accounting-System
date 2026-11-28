<?php
namespace App\Modules\Expenses\Http\Controllers;
use App\Http\Controllers\Controller;
use App\Modules\Expenses\Models\Expense;
use Illuminate\Http\Request;
class ExpenseController extends Controller {
    public function index() { return Expense::orderByDesc('id')->get(); }
    public function store(Request $r) {
        $data = $r->validate([
            'type' => ['required','string','max:255'],
            'amount' => ['required','numeric','min:0'],
        ]);
        return response()->json(Expense::create($data), 201);
    }
    public function destroy(Expense $expense) { $expense->delete(); return response()->noContent(); }
}
