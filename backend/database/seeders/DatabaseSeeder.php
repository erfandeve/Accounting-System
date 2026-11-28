<?php

namespace Database\Seeders;

use App\Modules\Banking\Models\BankAccount;
use App\Modules\Contacts\Models\Contact;
use App\Modules\Expenses\Models\Expense;
use App\Modules\Stock\Models\InventoryDeposit;
use App\Modules\Catalog\Models\Product;
use App\Modules\Identity\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // ── کاربران ──
        User::updateOrCreate(['username' => 'admin'], [
            'name' => 'مدیر کل',
            'password' => Hash::make('admin'),
            'role' => 'super',
            'phone' => '09120000000',
        ]);
        User::updateOrCreate(['username' => 'staff'], [
            'name' => 'حسین کاظمی',
            'password' => Hash::make('staff'),
            'role' => 'staff',
            'phone' => '09121111111',
        ]);

        // ── محصولات ──
        $products = [
            ['name' => 'طلای نو ۱۸ عیار', 'base_type' => 'new_gold', 'category' => 'gold'],
            ['name' => 'طلای متفرقه', 'base_type' => 'misc_gold', 'category' => 'gold'],
            ['name' => 'طلای مستعمل', 'base_type' => 'used_gold', 'category' => 'gold'],
            ['name' => 'پارسیان', 'base_type' => 'parsian', 'category' => 'gold'],
            ['name' => 'شمش طلا', 'base_type' => 'bullion', 'category' => 'gold'],
            ['name' => 'طلای آبشده', 'base_type' => 'melted_gold', 'category' => 'gold'],
            ['name' => 'سکه امامی', 'base_type' => 'coin', 'category' => 'coin'],
            ['name' => 'نیم‌سکه', 'base_type' => 'coin', 'category' => 'coin'],
            ['name' => 'دلار', 'base_type' => 'currency', 'category' => 'currency'],
            ['name' => 'یورو', 'base_type' => 'currency', 'category' => 'currency'],
            ['name' => 'نقره نو', 'base_type' => 'new_silver', 'category' => 'silver'],
            ['name' => 'نقره مستعمل', 'base_type' => 'used_silver', 'category' => 'silver'],
            ['name' => 'ساچمه نقره', 'base_type' => 'silver_shot', 'category' => 'silver'],
            ['name' => 'زعفران', 'base_type' => 'saffron', 'category' => 'other'],
            ['name' => 'پول نقد (ریال)', 'base_type' => 'cash', 'category' => 'cash'],
        ];
        foreach ($products as $p) {
            Product::firstOrCreate($p);
        }

        // ── مخاطبین ──
        if (Contact::count() === 0) {
            Contact::insert([
                ['name' => 'علی رضایی', 'phone' => '09123334455', 'national_id' => '0012345678', 'created_at' => now(), 'updated_at' => now()],
                ['name' => 'مریم احمدی', 'phone' => '09127778899', 'national_id' => '0087654321', 'created_at' => now(), 'updated_at' => now()],
                ['name' => 'رضا موسوی', 'phone' => '09351112233', 'national_id' => '0055512345', 'created_at' => now(), 'updated_at' => now()],
            ]);
        }

        // ── موجودی اولیه ──
        if (InventoryDeposit::count() === 0) {
            $cashId = Product::where('base_type', 'cash')->value('id');
            $newGoldId = Product::where('base_type', 'new_gold')->value('id');
            $coinId = Product::where('name', 'سکه امامی')->value('id');
            $saffronId = Product::where('base_type', 'saffron')->value('id');
            foreach ([[$cashId, 500000000], [$newGoldId, 250], [$coinId, 12], [$saffronId, 400]] as [$pid, $qty]) {
                if ($pid) {
                    InventoryDeposit::create(['product_id' => $pid, 'quantity' => $qty]);
                }
            }
        }

        // ── حساب‌های بانکی نمونه ──
        if (BankAccount::count() === 0) {
            BankAccount::create(['title' => 'صندوق فروشگاه', 'bank_name' => 'نقدی', 'holder_name' => 'فروشگاه']);
            BankAccount::create(['title' => 'ملت - جاری', 'bank_name' => 'ملت', 'account_number' => '1234567890', 'holder_name' => 'فروشگاه']);
        }

        // ── هزینه نمونه ──
        if (Expense::count() === 0) {
            Expense::create(['type' => 'حقوق پرسنل', 'amount' => 45000000]);
        }
    }
}
