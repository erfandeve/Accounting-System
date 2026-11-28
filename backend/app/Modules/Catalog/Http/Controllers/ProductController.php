<?php
namespace App\Modules\Catalog\Http\Controllers;
use App\Http\Controllers\Controller;
use App\Modules\Shared\Support\ProductType;
use App\Modules\Catalog\Models\Product;
use App\Modules\Catalog\Models\ProductCategory;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
class ProductController extends Controller {
    public function index() { return Product::orderBy('id')->get(); }

    public function store(Request $r) {
        $data = $this->validated($r, true);
        // اگر دسته ارسال نشد، از روی نوع پایه حدس بزن (نه اینکه «سایر» شود)
        $data['category'] = $data['category'] ?? self::guessCategory($data['base_type']);

        return response()->json(Product::create($data)->refresh(), 201);
    }

    public function update(Request $r, Product $product) {
        $data = $this->validated($r, false);
        $product->update($data);

        return $product->refresh();
    }

    /** دسته‌ها از جدولِ product_categories می‌آیند تا دسته‌های ساختِ ادمین هم مجاز باشند. */
    private function validated(Request $r, bool $creating): array
    {
        $keys = ProductCategory::pluck('key')->all();

        return $r->validate([
            'name' => [$creating ? 'required' : 'sometimes', 'string', 'max:255'],
            'base_type' => [$creating ? 'required' : 'sometimes', Rule::in(array_keys(ProductType::BASE_TYPES))],
            'category' => ['nullable', Rule::in($keys)],
        ]);
    }

    /** دسته‌ی پیش‌فرض بر اساس نوع پایه */
    private static function guessCategory(string $baseType): string
    {
        return match ($baseType) {
            'new_gold', 'misc_gold', 'used_gold', 'broken_gold', 'repair_gold', 'parsian', 'bullion', 'melted_gold' => 'gold',
            'coin' => 'coin',
            'currency' => 'currency',
            'new_silver', 'used_silver', 'silver_shot' => 'silver',
            'cash' => 'cash',
            'saffron' => 'saffron',
            default => 'other',
        };
    }
    public function destroy(Product $product) { $product->delete(); return response()->noContent(); }
}
