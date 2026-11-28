<?php

namespace App\Modules\Settling\Services;

use App\Modules\Catalog\Models\Product;
use App\Modules\Catalog\Support\GoldSink;
use App\Modules\Contacts\Models\Contact;
use App\Modules\Shared\Support\ProductType;
use App\Modules\Trading\Models\Transaction;
use Illuminate\Support\Str;
use App\Modules\Shared\Support\DomainException;


/**
 * حواله‌ی جنس بین دو بازاری (بخش بازار).
 *
 * سناریو: ما باید ۱۰ گرم طلا به «الف» بدهیم و «ب» باید ۱۰ گرم به ما بدهد.
 * با یک حواله، «ب» همان ۱۰ گرم را مستقیم به «الف» می‌دهد و حساب دریافت/پرداختِ
 * هر دو صفر می‌شود. از نظر دفترداری معادل این است که ما از «ب» دریافت کرده و
 * به «الف» پرداخت کرده باشیم — پس دقیقاً همان دو ریزمعامله ثبت می‌شود.
 */
class HawalaService
{
    public const METHOD = 'حواله';

    /**
     * @param  int  $payerId     پرداخت‌کننده‌ی حواله (جنس را می‌دهد)
     * @param  int  $receiverId  دریافت‌کننده‌ی حواله (جنس را می‌گیرد)
     *
     * @throws DomainException
     */
    public static function transfer(int $productId, float $quantity, int $payerId, int $receiverId): array
    {
        if ($payerId === $receiverId) {
            throw new DomainException('پرداخت‌کننده و دریافت‌کننده نمی‌توانند یکی باشند.');
        }
        if ($quantity <= 0) {
            throw new DomainException('مقدار حواله باید بزرگ‌تر از صفر باشد.');
        }

        $product = Product::findOrFail($productId);
        $payer = self::marketContact($payerId);
        $receiver = self::marketContact($receiverId);

        $group = (string) Str::uuid();

        // پرداخت‌کننده جنس را تحویل می‌دهد → برای ما حکم «دریافت» دارد
        $out = self::record($payer, $product, $quantity, ProductType::MODE_RECEIVE, $group, $receiver);
        // دریافت‌کننده جنس را می‌گیرد → برای ما حکم «پرداخت» دارد
        $in = self::record($receiver, $product, $quantity, ProductType::MODE_PAY, $group, $payer);

        return [
            'hawala_group' => $group,
            'product' => $product->name,
            'quantity' => $quantity,
            'payer' => $payer->name,
            'receiver' => $receiver->name,
            'payer_balance' => self::goodsBalance($payer->id, $product->id),
            'receiver_balance' => self::goodsBalance($receiver->id, $product->id),
            'transactions' => [$out->id, $in->id],
        ];
    }

    /**
     * ویرایش حواله: هر دو طرف (پرداخت‌کننده و دریافت‌کننده) هم‌زمان به‌روزرسانی می‌شوند.
     *
     * @throws DomainException
     */
    public static function update(string $group, int $productId, float $quantity, int $payerId, int $receiverId): array
    {
        if ($payerId === $receiverId) {
            throw new DomainException('پرداخت‌کننده و دریافت‌کننده نمی‌توانند یکی باشند.');
        }
        if ($quantity <= 0) {
            throw new DomainException('مقدار حواله باید بزرگ‌تر از صفر باشد.');
        }

        $product = Product::findOrFail($productId);
        $payer = self::marketContact($payerId);
        $receiver = self::marketContact($receiverId);

        $legs = Transaction::where('hawala_group', $group)->get();
        $recvLeg = $legs->firstWhere('mode', ProductType::MODE_RECEIVE); // سمتِ پرداخت‌کننده
        $payLeg = $legs->firstWhere('mode', ProductType::MODE_PAY);      // سمتِ دریافت‌کننده
        if (! $recvLeg || ! $payLeg) {
            throw new DomainException('حواله برای ویرایش یافت نشد.');
        }

        $common = [
            'product_id' => $product->id,
            'base_type' => $product->base_type,
            'product_name' => $product->name,
            'quantity' => $quantity,
        ];
        // پرداخت‌کننده → لِنگِ «دریافت» ما | دریافت‌کننده → لِنگِ «پرداخت» ما
        // طرفِ مقابل هم به‌روز می‌شود تا برچسبِ «به/از فلان همکار» درست بماند
        $recvLeg->update($common + ['contact_id' => $payer->id, 'values' => ['quantity' => $quantity, 'hawala' => true, 'counterparty' => $receiver->name]]);
        $payLeg->update($common + ['contact_id' => $receiver->id, 'values' => ['quantity' => $quantity, 'hawala' => true, 'counterparty' => $payer->name]]);

        return [
            'hawala_group' => $group,
            'product' => $product->name,
            'quantity' => $quantity,
            'payer' => $payer->name,
            'receiver' => $receiver->name,
            'transactions' => [$recvLeg->id, $payLeg->id],
        ];
    }

    private static function marketContact(int $id): Contact
    {
        $c = Contact::find($id);
        if (! $c || $c->scope !== 'market') {
            throw new DomainException('حواله فقط بین مخاطبین بازار امکان‌پذیر است.');
        }

        return $c;
    }

    private static function record(Contact $contact, Product $product, float $qty, string $mode, string $group, ?Contact $counterparty = null): Transaction
    {
        return Transaction::create([
            'contact_id' => $contact->id,
            'scope' => 'market',
            'mode' => $mode,
            'product_id' => $product->id,
            'base_type' => $product->base_type,
            'product_name' => $product->name,
            // طرفِ مقابلِ حواله ذخیره می‌شود تا در فهرست «به/از فلان همکار» نمایش داده شود
            'values' => ['quantity' => $qty, 'hawala' => true, 'counterparty' => $counterparty?->name],
            'amount' => 0,          // حواله جابه‌جایی جنس است، نه پول
            'quantity' => $qty,
            'settled_amount' => 0,
            'payment_kind' => self::METHOD,
            'hawala_group' => $group,
            'status' => 'paid',
            'paid_at' => now(),
        ]);
    }

    /**
     * حساب دریافت/پرداختِ یک بازاری (به واحد خود محصول).
     *   مثبت = ما به او بدهکاریم (بیشتر گرفته‌ایم تا داده باشیم)
     *   منفی = او به ما بدهکار است
     */
    public static function goodsBalance(int $contactId, ?int $productId = null): float
    {
        // پیش‌نویسِ بازار هنوز اتفاق نیفتاده و روی حسابِ جنس اثری ندارد
        $q = Transaction::where('contact_id', $contactId)
            ->where('scope', 'market')
            ->where('status', 'paid')
            ->whereIn('mode', [ProductType::MODE_RECEIVE, ProductType::MODE_PAY]);

        if ($productId !== null) {
            $q->where('product_id', $productId);
        }

        return (float) $q->get()
            ->reject(fn (Transaction $t) => ProductType::isCash($t->base_type)) // ریالی جزو جنس نیست
            ->sum(fn (Transaction $t) => self::signedQuantity($t));
    }

    /** دریافت = + (جنس به ما رسیده) | پرداخت = − (جنس از ما رفته) */
    public static function signedQuantity(Transaction $t): float
    {
        return $t->mode === ProductType::MODE_RECEIVE ? (float) $t->quantity : -(float) $t->quantity;
    }

    /** تفکیک حساب دریافت/پرداخت یک بازاری به‌ازای هر محصول */
    /** نامِ محصولِ مقصد (برای طلاها: «آبشده») */
    private static function sinkName(int|string $productId, ?string $fallback): string
    {
        return Product::find($productId)?->name ?? (string) $fallback;
    }

    public static function goodsBreakdown(int $contactId): array
    {
        return Transaction::where('contact_id', $contactId)
            ->where('scope', 'market')
            ->where('status', 'paid')
            ->whereIn('mode', [ProductType::MODE_RECEIVE, ProductType::MODE_PAY])
            ->get()
            ->reject(fn (Transaction $t) => ProductType::isCash($t->base_type)) // ریالی جزو جنس نیست
            // همه‌ی طلاها یک حساب‌اند: «آبشده». بقیه‌ی کالاها هرکدام جدا.
            ->groupBy(fn (Transaction $t) => (string) (GoldSink::map($t->product_id) ?? $t->product_id))
            ->map(fn ($rows, $pid) => [
                'product_id' => (string) $pid,
                'product_name' => self::sinkName($pid, $rows->first()->product_name),
                'balance' => (float) $rows->sum(fn (Transaction $t) => self::signedQuantity($t)),
            ])
            ->values()
            ->filter(fn ($r) => abs($r['balance']) > 1e-6)
            ->values()
            ->all();
    }
}
