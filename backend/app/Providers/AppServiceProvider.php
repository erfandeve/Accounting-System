<?php

namespace App\Providers;

use App\Modules\Banking\Models\BankAccount;
use App\Modules\Banking\Models\CurrentPayment;
use App\Modules\Banking\Models\PosDevice;
use App\Modules\Catalog\Models\Product;
use App\Modules\Laboratory\Models\LabPayment;
use App\Modules\Settling\Models\Settlement;
use App\Modules\Shared\Support\DerivedCache;
use App\Modules\Stock\Models\InventoryAdjustment;
use App\Modules\Stock\Models\InventoryDeposit;
use App\Modules\Trading\Models\Transaction;
use App\Modules\Workshops\Models\Workshop;
use App\Modules\Workshops\Models\WorkshopPayment;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * مدل‌هایی که نوشتنشان ارقامِ مشتق‌شده (موجودی، صندوق، پوز) را عوض می‌کند.
     *
     * هر تغییری روی این‌ها کشِ آن ارقام را بی‌اعتبار می‌کند. اگر روزی منبعِ
     * جدیدی از پول اضافه شد، مدلش باید به همین فهرست بیاید.
     */
    private const AFFECTS_MONEY = [
        Transaction::class,
        Settlement::class,
        CurrentPayment::class,
        Workshop::class,
        WorkshopPayment::class,
        LabPayment::class,
        InventoryDeposit::class,
        InventoryAdjustment::class,
        BankAccount::class,
        PosDevice::class,
        Product::class,
    ];

    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        $this->invalidateDerivedCacheOnWrite();
    }

    /**
     * باطل‌سازیِ رویدادیِ کش.
     *
     * چون همه‌ی نوشتن‌های پولی از Eloquent رد می‌شوند، همین چند رویداد کافی است
     * و هیچ راهی برای «جا ماندن» نمی‌ماند. باطل‌سازی زمان‌دار نیست، پس عددِ بیات
     * دیده نمی‌شود.
     */
    private function invalidateDerivedCacheOnWrite(): void
    {
        foreach (self::AFFECTS_MONEY as $model) {
            foreach (['saved', 'deleted'] as $event) {
                $model::{$event}(fn (Model $m) => DerivedCache::flush());
            }
        }
    }
}
