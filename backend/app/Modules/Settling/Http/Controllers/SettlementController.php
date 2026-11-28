<?php

namespace App\Modules\Settling\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Auditing\Support\Auditor;
use App\Modules\Contacts\Models\Contact;
use App\Modules\Settling\Http\Requests\HawalaRequest;
use App\Modules\Settling\Http\Requests\PartnerPaymentRequest;
use App\Modules\Settling\Http\Requests\SettleInvoiceRequest;
use App\Modules\Settling\Http\Requests\SettlementLines;
use App\Modules\Settling\Http\Requests\SplitSettlementRequest;
use App\Modules\Settling\Http\Requests\StoreSettlementRequest;
use App\Modules\Settling\Models\Settlement;
use App\Modules\Shared\Http\ListQuery;
use App\Modules\Settling\Services\HawalaService;
use App\Modules\Settling\Services\SettlementService;
use App\Modules\Shared\Support\PaymentMethod;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * لایه‌ی HTTPِ تسویه — قواعد در SettlementService و HawalaService است.
 * خطاهای قاعده‌ی کسب‌وکار DomainException می‌اندازند و خودشان ۴۲۲ می‌شوند.
 */
class SettlementController extends Controller
{
    /** فهرستِ تسویه‌ها (برای نمایشِ ریز پرداخت‌ها در کارتِ مخاطب). */
    public function index(Request $r)
    {
        $q = Settlement::query()->orderByDesc('id');
        if ($r->filled('scope')) {
            $q->where('scope', $r->query('scope'));
        }

        return ListQuery::apply($q, $r, 'date')->get();
    }

    /** حذفِ یک ریز پرداخت و برگرداندنِ اثرش روی حساب و بدهی‌های جاری. */
    public function destroy(Settlement $settlement)
    {
        DB::transaction(fn () => SettlementService::reverse($settlement));

        return response()->noContent();
    }

    /** ریز پرداخت: تقسیمِ مبلغ بین چند روشِ پرداخت. */
    public function split(SplitSettlementRequest $r)
    {
        $data = $r->validated();
        $scope = $data['scope'] ?? 'dashboard';

        $result = DB::transaction(fn () => SettlementService::split(
            (int) $data['contact_id'],
            $scope,
            $data['lines'],
            $data['date'] ?? null,
            isset($data['target_transaction_id']) ? (int) $data['target_transaction_id'] : null,
            null,
            $data['note'] ?? null,
        ));

        Auditor::record(
            action: 'settle',
            entityType: 'Contact',
            entityId: $data['contact_id'],
            summary: 'ریز پرداخت — '.number_format(SettlementLines::sum($data['lines'])).' ریال',
            after: ['lines' => $data['lines']],
            context: ['contact_id' => $data['contact_id'], 'scope' => $scope],
        );

        return response()->json($result);
    }

    /** پرداختِ کلِ یک فاکتور — اقلامِ خنثی‌شونده هم بسته می‌شوند. */
    public function settleInvoice(SettleInvoiceRequest $r)
    {
        $data = $r->validated();
        $scope = $data['scope'] ?? 'dashboard';
        $lines = $data['lines'] ?? [];

        $result = DB::transaction(fn () => SettlementService::settleInvoice(
            (int) $data['contact_id'],
            $scope,
            $data['invoice_group'],
            $lines,
            $data['date'] ?? null,
            $data['note'] ?? null,
        ));

        Auditor::record(
            action: 'settle_invoice',
            entityType: 'Contact',
            entityId: $data['contact_id'],
            summary: 'پرداخت فاکتور — '.number_format(SettlementLines::sum($lines)).' ریال',
            after: ['lines' => $lines],
            context: [
                'contact_id' => $data['contact_id'],
                'invoice_group' => $data['invoice_group'],
                'scope' => $scope,
            ],
        );

        return response()->json($result);
    }

    /** تسویه‌ی تک‌روشی — «پرداختنی جاری» به‌جای پول، بدهی/طلبِ آینده می‌سازد. */
    public function store(StoreSettlementRequest $r)
    {
        $data = $r->validated();
        $scope = $data['scope'] ?? 'dashboard';
        $isCurrent = $data['method'] === PaymentMethod::CURRENT;

        $result = DB::transaction(function () use ($data, $scope, $isCurrent) {
            if (! $isCurrent) {
                return SettlementService::direct($data['contact_id'], $scope, $data['method'], $data['pos_device_id'] ?? null);
            }

            return $data['direction'] === 'out'
                ? SettlementService::outgoingCurrent($data['contact_id'], $scope, $data['bank'] ?? [])
                : SettlementService::incomingCurrent($data['contact_id'], $scope, $data['allocations'] ?? []);
        });

        return response()->json($result);
    }

    /** «مشتری به همکار»: تسویه‌ی بخشی از حسابِ مشتری با پرداخت به حسابِ یک همکار. */
    public function partnerPayment(PartnerPaymentRequest $r)
    {
        $data = $r->validated();

        return response()->json(DB::transaction(fn () => SettlementService::partnerPayment(
            (int) $data['customer_id'],
            $data['scope'] ?? 'dashboard',
            (int) $data['partner_id'],
            $data['account'],
            (float) $data['amount'],
            $data['invoice_group'] ?? null,
        )));
    }

    /** ثبتِ حواله: جابه‌جایی جنس از پرداخت‌کننده به دریافت‌کننده. */
    public function hawala(HawalaRequest $r)
    {
        $data = $r->validated();

        return response()->json(DB::transaction(fn () => HawalaService::transfer(
            (int) $data['product_id'],
            (float) $data['quantity'],
            (int) $data['payer_contact_id'],
            (int) $data['receiver_contact_id'],
        )), 201);
    }

    /** ویرایشِ حواله: هر دو طرف هم‌زمان به‌روزرسانی می‌شوند. */
    public function hawalaUpdate(HawalaRequest $r, string $group)
    {
        $data = $r->validated();

        return response()->json(DB::transaction(fn () => HawalaService::update(
            $group,
            (int) $data['product_id'],
            (float) $data['quantity'],
            (int) $data['payer_contact_id'],
            (int) $data['receiver_contact_id'],
        )));
    }

    /** حسابِ دریافت/پرداختِ همه‌ی بازاری‌ها، تفکیک‌شده به‌ازای محصول. */
    public function goodsBalances()
    {
        $rows = Contact::where('scope', 'market')->get()->map(fn (Contact $c) => [
            'contact_id' => (string) $c->id,
            'name' => $c->name,
            'balance' => HawalaService::goodsBalance($c->id),
            'breakdown' => HawalaService::goodsBreakdown($c->id),
        ]);

        return response()->json($rows->values());
    }
}
