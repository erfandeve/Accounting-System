<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * اسکیمای کامل پنل — هر جدول فقط و فقط همین‌جا تعریف می‌شود.
 *
 * عمداً به‌جای چند مایگریشنِ افزایشیِ ALTER، همه‌ی ستون‌ها سرِ جای خودشان
 * تعریف شده‌اند تا:
 *   ۱) دو نفر که هم‌زمان روی یک جدول کار می‌کنند، مایگریشن‌هایشان کانفلیکت نخورد
 *   ۲) وابستگی به after() که فقط در MySQL کار می‌کند حذف شود
 *   ۳) ترتیب اجرا اهمیت نداشته باشد و نصب تازه همیشه یک نتیجه بدهد
 *
 * ترتیب ساخت جداول بر اساس کلید خارجی است: هر جدول بعد از جدولی می‌آید که به آن ارجاع دارد.
 */
return new class extends Migration
{
    public function up(): void
    {
        // ── محصولات تعریف‌شده توسط ادمین ──
        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('base_type');                     // کلید محاسباتی (بخش ۶)
            $table->string('category')->default('other');    // gold | coin | currency | silver | cash | other
            $table->timestamps();
        });

        // ── مخاطبین (مشترک بین همه‌ی پرسنل) ──
        Schema::create('contacts', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('phone')->nullable();
            $table->string('national_id')->nullable();
            $table->string('scope')->default('dashboard');   // dashboard | market
            // حساب‌های بانکیِ همکار (بازاری): [{name, family, sheba, accountNumber}]
            $table->json('partner_accounts')->nullable();
            $table->timestamps();
            $table->index(['scope']);
        });

        // ── حساب‌های بانکی (مدیریت توسط سوپرادمین) ──
        Schema::create('bank_accounts', function (Blueprint $table) {
            $table->id();
            $table->string('title');                         // مثلاً «ملت - شعبه مرکزی»
            $table->string('bank_name')->nullable();
            $table->string('account_number')->nullable();
            $table->string('card_number')->nullable();
            $table->string('sheba')->nullable();
            $table->string('holder_name')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        // ── دستگاه‌های پوز ──
        Schema::create('pos_devices', function (Blueprint $table) {
            $table->id();
            $table->string('title');                         // مثلاً «پوز ملت - صندوق ۱»
            $table->string('terminal_number')->nullable();
            $table->string('bank_name')->nullable();
            // پول این پوز نهایتاً به کدام حساب می‌نشیند
            $table->foreignId('bank_account_id')->nullable()->constrained('bank_accounts')->nullOnDelete();
            // اگر متعلق به یک همکار (بازاری) باشد
            $table->foreignId('contact_id')->nullable()->constrained('contacts')->nullOnDelete();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        // ── ریزمعاملات ──
        Schema::create('transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('contact_id')->constrained()->cascadeOnDelete();
            $table->string('scope')->default('dashboard');   // dashboard | market
            $table->string('mode');                          // دریافت | پرداخت | خرید | فروش
            $table->foreignId('product_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('bank_account_id')->nullable()->constrained('bank_accounts')->nullOnDelete();
            $table->foreignId('pos_device_id')->nullable()->constrained('pos_devices')->nullOnDelete();
            // اثرِ حسابِ سرمایه‌گذاریِ ریالی؛ با حذف سرمایه این تراکنش هم پاک می‌شود
            $table->unsignedBigInteger('investment_id')->nullable()->index();
            // پول پوز فقط بعد از این لحظه (نیمه‌شب) روی موجودی اثر می‌گذارد
            $table->timestamp('pos_settles_at')->nullable();
            $table->string('payment_kind')->nullable();      // کش | پوز | پرداختنی جاری | حواله | ...
            // دو ریزمعامله‌ی یک حواله با این شناسه به هم وصل می‌شوند
            $table->uuid('hawala_group')->nullable()->index();
            $table->string('base_type')->nullable();
            $table->string('product_name')->nullable();
            $table->json('values')->nullable();
            $table->decimal('amount', 20, 4)->default(0);    // ارزش ریالی (خرید/فروش)
            $table->decimal('quantity', 20, 4)->default(0);  // میزان موجودی
            $table->decimal('settled_amount', 20, 4)->default(0);
            $table->timestamp('date')->nullable();           // تاریخِ معامله (شمسی از فرانت)
            $table->string('status')->default('draft');      // draft | paid
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();
            $table->index(['contact_id', 'scope', 'status']);
        });

        // ── بایگانی ریزمعاملات حذف‌شده (اسنپ‌شات) ──
        Schema::create('archived_transactions', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('contact_id')->nullable();
            $table->string('scope')->nullable();
            $table->string('mode')->nullable();
            $table->unsignedBigInteger('product_id')->nullable();
            $table->string('product_name')->nullable();
            $table->json('values')->nullable();
            $table->decimal('amount', 20, 4)->default(0);
            $table->decimal('quantity', 20, 4)->default(0);
            $table->timestamp('deleted_at')->nullable();
            $table->timestamps();
        });

        // ── سرمایه‌گذاری‌ها ──
        Schema::create('investments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('contact_id')->constrained()->cascadeOnDelete();
            // ── سرمایه (چیزی که در سرمایه می‌نشیند) ──
            $table->foreignId('product_id')->nullable()->constrained()->nullOnDelete();
            $table->string('base_type')->nullable();
            $table->string('product_name')->nullable();
            $table->decimal('amount', 20, 4)->default(0);    // مقدار سرمایه (به واحد خودش)
            // ── محصولِ دریافتی از مشتری (null = پول نقد) ──
            $table->foreignId('received_product_id')->nullable()->constrained('products')->nullOnDelete();
            $table->string('received_product_name')->nullable();
            $table->decimal('received_quantity', 20, 4)->default(0); // مقدار محصول دریافتی
            $table->decimal('received_rial', 20, 4)->default(0);     // ارزش ریالی سرمایه
            $table->decimal('monthly_rate', 8, 4)->default(0);
            $table->integer('months')->default(0);
            $table->string('currency_type')->nullable();
            $table->boolean('is_legacy')->default(false);    // سرمایه‌گذاری قدیمی/پیشین
            // سلف: تعداد ماه می‌گیرد، درصد سود ندارد، قیمت نهایی دارد
            $table->boolean('is_forward')->default(false);
            $table->decimal('final_price', 20, 4)->nullable();
            $table->decimal('income', 20, 4)->default(0);
            $table->timestamp('start_date')->nullable();
            $table->timestamp('last_accrual')->nullable();
            $table->string('status')->default('active');     // active | closed
            $table->timestamp('closed_at')->nullable();
            $table->timestamps();
            $table->index(['contact_id', 'status', 'is_legacy']);
        });

        // ── لاگ رویدادهای سرمایه‌گذاری (بایگانی سرمایه‌گذاری) ──
        Schema::create('investment_logs', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('contact_id')->nullable();
            $table->unsignedBigInteger('investment_id')->nullable();
            $table->string('type');
            $table->text('text');
            $table->json('meta')->nullable();                // جزئیات ساخت‌یافته‌ی رویداد (برداشت، تبدیل، …)
            $table->timestamps();
        });

        // ── پرداخت‌های جاری ──
        Schema::create('current_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('contact_id')->nullable()->constrained()->nullOnDelete();
            // اگر از یک ریز پرداخت ساخته شده، با حذف آن این هم پاک می‌شود
            $table->unsignedBigInteger('settlement_id')->nullable()->index();
            $table->string('contact_name')->nullable();
            $table->decimal('amount', 20, 4)->default(0);
            $table->decimal('remaining', 20, 4)->default(0);
            $table->string('direction')->default('out');     // out (بدهی به مشتری)
            $table->string('product_label')->nullable();
            // کارت/شبای اصلی (سازگاری) + آرایه‌ی کامل کارت‌ها/شباها
            $table->string('card_number')->nullable();
            $table->string('sheba')->nullable();
            $table->string('holder_name')->nullable();
            $table->json('cards')->nullable();               // [{cardNumber, sheba, holderName}]
            $table->string('phone')->nullable();
            // موعد واریز: سال اهمیتی ندارد؛ روز و ساعت مهم است
            $table->timestamp('due_date')->nullable();
            $table->string('due_time', 5)->nullable();       // مثلاً 12:30
            // پرداخت‌های انجام‌شده روی این بدهی: [{accountId, amount, receipt, date}]
            $table->json('payments')->nullable();
            $table->string('status')->default('open');       // open | settled
            $table->timestamp('settled_at')->nullable();
            $table->timestamps();
        });

        // ── ثبت تسویه‌ها (ممیزی) ──
        Schema::create('settlements', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('contact_id')->nullable();
            $table->string('scope')->nullable();
            $table->string('direction')->nullable();
            $table->string('method')->nullable();
            $table->foreignId('pos_device_id')->nullable()->constrained('pos_devices')->nullOnDelete();
            $table->decimal('amount', 20, 4)->default(0);
            $table->json('allocations')->nullable();
            $table->timestamp('date')->nullable();          // تاریخِ ریز پرداخت (قابل انتخاب)
            $table->timestamps();
        });

        // ── هزینه‌ها ──
        Schema::create('expenses', function (Blueprint $table) {
            $table->id();
            $table->string('type');
            $table->decimal('amount', 20, 4)->default(0);
            $table->timestamps();
        });

        // ── سپرده‌های موجودی ──
        Schema::create('inventory_deposits', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->decimal('quantity', 20, 4)->default(0);
            $table->timestamps();
        });

        // ── تعدیل‌های موجودی (تبدیل سرمایه و…) ──
        Schema::create('inventory_adjustments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->decimal('delta', 20, 4)->default(0);
            $table->string('reason')->nullable();
            $table->timestamps();
        });

        // ── کارگاه (تعمیرات) ──
        // ── کارگاه‌ها (موجودیتِ نام کارگاه، انتخابی به‌جای متن آزاد) ──
        Schema::create('workshop_names', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('phone')->nullable();
            $table->timestamps();
        });

        Schema::create('workshops', function (Blueprint $table) {
            $table->id();
            $table->string('customer_name');
            $table->string('workshop_name')->nullable();     // نامِ کارگاه (denormalized برای نمایش)
            $table->foreignId('workshop_name_id')->nullable()->constrained('workshop_names')->nullOnDelete();
            $table->timestamp('date')->nullable();
            $table->decimal('gold_price', 20, 4)->default(0);
            $table->decimal('gold_weight', 20, 4)->default(0);
            $table->string('gold_type')->nullable();
            $table->string('karat')->nullable();
            $table->text('description')->nullable();
            $table->decimal('deposit', 20, 4)->default(0);
            $table->foreignId('deposit_account_id')->nullable()->constrained('bank_accounts')->nullOnDelete();
            $table->longText('image')->nullable();           // dataURL
            // received | repairing | in_shop | delivered
            $table->string('status')->default('received');
            $table->decimal('added_weight', 20, 4)->nullable();  // طلا/نقره‌ای که کارگاه اضافه کرده
            $table->decimal('wage', 20, 4)->nullable();          // اجرتِ کارگاه
            $table->decimal('paid_weight', 20, 4)->nullable();   // طلای پرداخت‌شده به کارگاه
            $table->decimal('paid_amount', 20, 4)->nullable();   // مبلغِ پرداخت‌شده به کارگاه
            $table->foreignId('paid_account_id')->nullable()->constrained('bank_accounts')->nullOnDelete();
            $table->decimal('final_amount', 20, 4)->nullable();  // باقیِ هزینه از مشتری (تسویه)
            $table->foreignId('final_account_id')->nullable()->constrained('bank_accounts')->nullOnDelete();
            $table->timestamp('received_at')->nullable();    // مرحله‌ی اول: دریافت از مشتری
            $table->timestamp('finished_at')->nullable();
            $table->timestamp('in_shop_at')->nullable();     // مرحله‌ی سوم: موجود در مغازه
            $table->timestamp('delivered_at')->nullable();   // مرحله‌ی چهارم: تحویل و تسویه
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();
        });

        // ── آزمایشگاه (تبدیل متریال) ──
        Schema::create('labs', function (Blueprint $table) {
            $table->id();
            // چند متریال در یک نوبت: [{materialType, weight, karat, coinProductId, coinType, count}]
            $table->json('materials')->nullable();
            $table->string('material_type')->nullable();     // gold | silver | coin (ستون قدیمی برای سازگاری)
            $table->decimal('weight', 20, 4)->nullable();
            $table->string('karat')->nullable();
            $table->string('coin_type')->nullable();
            // ارجاع به محصولِ سکه به‌جای متن آزاد
            $table->foreignId('coin_product_id')->nullable()->constrained('products')->nullOnDelete();
            $table->integer('count')->nullable();
            $table->string('status')->default('converting'); // converting | done
            $table->decimal('new_weight', 20, 4)->nullable();
            $table->string('new_karat')->nullable();
            $table->decimal('wage', 20, 4)->nullable();
            $table->decimal('added_gold', 20, 4)->nullable();
            $table->timestamp('converted_at')->nullable();
            $table->timestamps();
        });

        // ── بایگانی حذف‌شده‌های کارگاه و آزمایشگاه ──
        Schema::create('archived_jobs', function (Blueprint $table) {
            $table->id();
            $table->string('kind');                          // workshop | lab
            $table->json('payload');                         // اسنپ‌شات کامل رکورد
            $table->string('title')->nullable();
            $table->timestamp('deleted_at')->nullable();
            $table->timestamps();
            $table->index(['kind']);
        });
    }

    public function down(): void
    {
        // برعکسِ ترتیب ساخت، تا کلیدهای خارجی سرِ راه نباشند
        foreach ([
            'archived_jobs', 'labs', 'workshops', 'workshop_names', 'inventory_adjustments', 'inventory_deposits',
            'expenses', 'settlements', 'current_payments', 'investment_logs', 'investments',
            'archived_transactions', 'transactions', 'pos_devices', 'bank_accounts',
            'contacts', 'products',
        ] as $t) {
            Schema::dropIfExists($t);
        }
    }
};
