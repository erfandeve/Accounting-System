<?php

namespace App\Modules\Catalog\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Catalog\Models\Product;
use App\Modules\Catalog\Models\ProductCategory;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/** سر‌دسته‌های محصول — ادمین خودش اضافه/ویرایش/حذف می‌کند. */
class ProductCategoryController extends Controller
{
    public function index()
    {
        return ProductCategory::orderBy('sort_order')->orderBy('id')->get();
    }

    public function store(Request $r)
    {
        $data = $r->validate([
            'label' => ['required', 'string', 'max:60'],
            'sort_order' => ['nullable', 'integer', 'min:0'],
        ]);

        return response()->json(ProductCategory::create([
            'key' => self::freeKey($data['label']),
            'label' => trim($data['label']),
            'sort_order' => $data['sort_order'] ?? (int) ProductCategory::max('sort_order') + 1,
        ]), 201);
    }

    public function update(Request $r, ProductCategory $productCategory)
    {
        $data = $r->validate([
            'label' => ['sometimes', 'string', 'max:60'],
            'sort_order' => ['nullable', 'integer', 'min:0'],
        ]);
        // key دست‌نخورده می‌ماند: محصولاتِ موجود به همان رشته وصل‌اند
        $productCategory->update(array_filter([
            'label' => isset($data['label']) ? trim($data['label']) : null,
            'sort_order' => $data['sort_order'] ?? null,
        ], fn ($v) => $v !== null));

        return $productCategory;
    }

    public function destroy(ProductCategory $productCategory)
    {
        $count = Product::where('category', $productCategory->key)->count();
        if ($count > 0) {
            throw ValidationException::withMessages([
                'category' => "این دسته {$count} محصول دارد؛ اول محصول‌هایش را حذف یا جابه‌جا کنید.",
            ]);
        }
        $productCategory->delete();

        return response()->noContent();
    }

    /**
     * شناسه‌ی متنیِ یکتا از روی نام. نام‌های انگلیسی slug می‌شوند و نام‌های فارسی
     * خودشان کلید می‌شوند (products.category رشته است و فارسی را هم می‌پذیرد).
     */
    private static function freeKey(string $label): string
    {
        $base = preg_replace('/[^a-z0-9]+/', '_', strtolower(trim($label)));
        $base = trim((string) $base, '_');
        if ($base === '') {
            $base = preg_replace('/\s+/', '_', trim($label));   // فارسی: خودِ نام
        }
        if ($base === '' || $base === null) {
            $base = 'cat';
        }
        $key = $base;
        $i = 2;
        while (ProductCategory::where('key', $key)->exists()) {
            $key = $base.'_'.$i;
            $i++;
        }

        return $key;
    }
}
