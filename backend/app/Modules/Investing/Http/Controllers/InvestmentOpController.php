<?php

namespace App\Modules\Investing\Http\Controllers;

use App\Modules\Investing\Services\InvestmentOpService;
use App\Http\Controllers\Controller;
use App\Modules\Investing\Models\InvestmentOp;
use App\Modules\Trading\Models\Transaction;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * عملیاتِ سرمایه‌گذاری — دقیقاً مثلِ ریزمعامله:
 *   ثبت → یک باکس در «پیش‌نویس‌ها» با اثرِ ریالی روی حساب.
 *   پرداخت (تسویه‌ی همان ریزمعامله) → سرمایه ساخته می‌شود و به «سرمایه‌گذاری‌های جاری»
 *   و «پرداخت‌شده‌ها» می‌رود. بازگشت به پیش‌نویس همه‌ی اثرات را برمی‌گرداند.
 */
class InvestmentOpController extends Controller
{
    public function index(Request $r)
    {
        $q = InvestmentOp::query();
        if ($r->filled('contact_id')) {
            $q->where('contact_id', $r->query('contact_id'));
        }
        // خودترمیم: فقط عملیاتی که با ریزمعامله‌ی حسابش ناهم‌خوان است همگام
        // می‌شود (رکوردهای ساخته‌شده با منطقِ قدیمی هم اصلاح می‌شوند). تک‌تک
        // همگام‌کردنِ همه، روی سرور قفلِ بی‌دلیل می‌ساخت.
        InvestmentOpService::reconcileMismatched(
            $r->filled('contact_id') ? (int) $r->query('contact_id') : null
        );

        $rows = $q->orderByDesc('id')->get();

        /*
         | وضعیتِ همه‌ی ریزمعامله‌های حساب با یک کوئری خوانده می‌شود.
         |
         | پیش از این withStatus برای هر ردیف یک Transaction::find می‌زد — با
         | هزار و اندی عملیات یعنی هزار و اندی کوئری در هر بار خواندنِ فهرست، و
         | فهرست بعد از هر نوشتن دوباره خوانده می‌شود.
         */
        $txStatus = Transaction::whereIn('id', $rows->pluck('account_tx_id')->filter()->unique()->all())
            ->pluck('status', 'id');

        /*
         | reversal برای برگشت‌دادنِ اثرِ عملیات است و فقط سرور با آن کار دارد؛
         | در داده‌ی واقعی چند صد کیلوبایت از حجمِ همین فهرست است. پنل هیچ‌جا
         | نمی‌خواندش، پس فرستاده نمی‌شود.
         */
        $rows = $rows->map(fn (InvestmentOp $o) => $this->withStatus($o, $txStatus)->makeHidden('reversal'));

        if ($r->filled('status')) {
            $rows = $rows->where('status', $r->query('status'))->values();
        }

        return $rows;
    }

    public function store(Request $r)
    {
        $data = $r->validate([
            'contact_id' => ['required', 'exists:contacts,id'],
            'op' => ['required', Rule::in(['add', 'convert', 'withdraw', 'income'])],
            'investment_id' => ['nullable', 'exists:investments,id'],
            'params' => ['required', 'array'],
            'invoice_group' => ['nullable', 'string', 'max:64'],
            'invoice_name' => ['nullable', 'string', 'max:120'],
            'invoice_note' => ['nullable', 'string', 'max:1000'],
        ]);

        $op = InvestmentOp::create([
            'contact_id' => $data['contact_id'],
            'op' => $data['op'],
            'investment_id' => $data['investment_id'] ?? null,
            'params' => $data['params'],
            'invoice_group' => $data['invoice_group'] ?? null,
            'invoice_name' => $data['invoice_name'] ?? null,
            'invoice_note' => $data['invoice_note'] ?? null,
            'label' => InvestmentOpService::label($data['op'], $data['params'], $data['investment_id'] ?? null),
            'status' => 'draft',
        ]);

        // در مرحله‌ی پیش‌نویس فقط اثرِ ریالی روی «حساب» می‌نشیند (یک ریزمعامله‌ی پیش‌نویس).
        // خودِ سرمایه‌گذاری (سرمایه‌ی جاری/موجودی/بایگانی) تازه بعدِ «پرداخت» ساخته می‌شود.
        DB::transaction(function () use ($op) {
            $tx = InvestmentOpService::draftAccountEffect($op);
            // معامله‌های متناظر (خرید/فروش) هم از همین‌جا به‌صورت پیش‌نویس ثبت می‌شوند
            $mirrors = InvestmentOpService::draftMirrors($op);
            $op->update([
                // اگر اثرِ ریالی نداشت (مثلِ تبدیل)، چرخه‌ی پیش‌نویس/پرداخت روی
                // اولین معامله‌ی متناظرش سوار می‌شود تا قابلِ بازگشت بماند.
                'account_tx_id' => $tx?->id ?? ($mirrors[0] ?? null),
                'mirror_tx_ids' => $mirrors,
            ]);
            if (! $tx && ! $mirrors) {
                InvestmentOpService::materialize($op->fresh());
            }
        });

        return response()->json($this->withStatus($op->fresh()), 201);
    }

    /**
     * ویرایش: اثراتِ قبلی برگردانده و با مقادیرِ جدید از نو ساخته می‌شود.
     *
     * پیش‌نویس‌ها همیشه قابلِ ویرایش‌اند. عملیاتِ پیشین (افزودن، برداشت یا
     * برداشتِ درآمد) هم — با اینکه از لحظه‌ی ثبت قطعی است — چرخه‌ی پرداخت ندارد،
     * پس ویرایشش خطری برای پول ندارد و وگرنه راهی برای اصلاحِ یک ثبتِ اشتباه جز
     * حذف نمی‌ماند.
     */
    public function update(Request $r, InvestmentOp $investmentOp)
    {
        $editable = $this->withStatus($investmentOp)->status === 'draft'
            || InvestmentOpService::isLegacy($investmentOp);
        if (! $editable) {
            return response()->json(['message' => 'فقط پیش‌نویس قابل ویرایش است.'], 422);
        }
        $data = $r->validate([
            'op' => ['sometimes', Rule::in(['add', 'convert', 'withdraw', 'income'])],
            'investment_id' => ['nullable', 'exists:investments,id'],
            'params' => ['sometimes', 'array'],
        ]);
        // وابسته‌ها معلق می‌شوند تا با ثبتِ دوباره‌ی همین عملیات (با مقدارِ تازه)
        // روی سرمایه‌ی تازه از نو اعمال شوند
        InvestmentOpService::suspendDependents($investmentOp);
        // اگر عملیات قطعی بوده، بعد از ویرایش هم باید قطعی بماند
        $wasPaid = (bool) $investmentOp->paid_at;
        $newOp = $data['op'] ?? $investmentOp->op;
        $params = $data['params'] ?? $investmentOp->params;
        $invId = array_key_exists('investment_id', $data) ? $data['investment_id'] : $investmentOp->investment_id;

        DB::transaction(function () use ($investmentOp, $newOp, $params, $invId, $wasPaid) {
            InvestmentOpService::purge($investmentOp);   // اثراتِ قبلی + ریزمعامله‌ی حساب
            $investmentOp->update([
                'op' => $newOp,
                'investment_id' => $invId,
                'params' => $params,
                'label' => InvestmentOpService::label($newOp, $params, $invId),
            ]);
            $this->rebuildDrafts($investmentOp, keepPaid: $wasPaid);
        });

        return $this->withStatus($investmentOp->fresh());
    }

    /**
     * بازگشتِ یک عملیاتِ قطعی به پیش‌نویس.
     *
     * چرخه‌ی پیش‌نویس/پرداختِ عملیات معمولاً روی ریزمعامله‌ی حسابش سوار است و از
     * همان‌جا برمی‌گردد. ولی عملیاتی که ریزمعامله‌ی حساب ندارد (یا ریزمعامله‌اش
     * جداگانه حذف شده) راهی برای برگشتن نداشت و دکمه‌ی «بازگشت» روی فاکتورش
     * بی‌اثر بود؛ این مسیر همان کار را مستقیم انجام می‌دهد.
     */
    public function toDraft(InvestmentOp $investmentOp)
    {
        $suspended = [];
        DB::transaction(function () use ($investmentOp, &$suspended) {
            // عملیاتِ وابسته (برداشت، درآمد، تبدیل) اول معلق می‌شوند
            $suspended = InvestmentOpService::suspendDependents($investmentOp);
            $this->rebuildDrafts($investmentOp, keepPaid: false);
        });

        $out = $this->withStatus($investmentOp->fresh());
        $out->suspended_dependents = $suspended;

        return $out;
    }

    /**
     * قطعی‌کردنِ عملیاتی که چیزی برای پرداخت ندارد.
     *
     * عملیاتی که ریزمعامله‌ی حساب دارد از راهِ تسویه‌ی همان ریزمعامله قطعی
     * می‌شود؛ این مسیر برای بقیه است (سرمایه‌ی پیشین و فاکتورِ صفر) تا بعد از
     * بازگشت به پیش‌نویس بشود دوباره ثبتشان کرد.
     */
    public function pay(InvestmentOp $investmentOp)
    {
        // معلق خودش جدا ثبت نمی‌شود؛ با ثبتِ دوباره‌ی فاکتورِ سرمایه برمی‌گردد
        if (InvestmentOpService::isSuspended($investmentOp)) {
            throw ValidationException::withMessages(['op' =>
                'این عملیات معلق است: فاکتورِ سرمایه‌ای که روی آن نشسته بود برگشت خورده. '
                .'همان فاکتور را دوباره ثبت کنید؛ این هم خودش برمی‌گردد.']);
        }
        DB::transaction(fn () => InvestmentOpService::materialize($investmentOp));

        return $this->withStatus($investmentOp->fresh());
    }

    /**
     * اثراتِ مادی‌شده پاک و چرخه‌ی پیش‌نویس از نو ساخته می‌شود.
     *
     * @param  bool  $keepPaid  اگر عملیات چیزی برای پرداخت ندارد، دوباره قطعی
     *                          شود یا پیش‌نویس بماند. ویرایش وضعیتِ قبلی را حفظ
     *                          می‌کند؛ «بازگشت به پیش‌نویس» عمداً false می‌دهد.
     */
    private function rebuildDrafts(InvestmentOp $investmentOp, bool $keepPaid = true): void
    {
        InvestmentOpService::purge($investmentOp);
        $investmentOp->update([
            'reversal' => null,
            'account_tx_id' => null,
            'mirror_tx_ids' => null,
            'paid_at' => null,
        ]);

        $fresh = $investmentOp->fresh();
        $tx = InvestmentOpService::draftAccountEffect($fresh);
        $mirrors = InvestmentOpService::draftMirrors($fresh);
        $investmentOp->update([
            'account_tx_id' => $tx?->id ?? ($mirrors[0] ?? null),
            'mirror_tx_ids' => $mirrors,
        ]);

        if (! $tx && ! $mirrors && $keepPaid) {
            InvestmentOpService::materialize($investmentOp->fresh());
        }
    }

    /** حذف: همه‌ی اثرات (سرمایه/موجودی/حساب) برگردانده می‌شود */
    public function destroy(InvestmentOp $investmentOp)
    {
        /*
         | حذف برگشت‌پذیر نیست، پس معلق‌کردنِ وابسته‌ها معنایی ندارد: دیگر
         | فاکتوری نمی‌ماند که با ثبتِ دوباره‌اش برگردند. برای برگشت و ویرایش
         | معلق می‌شوند، ولی برای حذف همان ترتیبِ دستی لازم است.
         */
        $deps = InvestmentOpService::dependentOps($investmentOp)
            ->map(fn ($d) => (string) $d->label)->all();
        if ($deps) {
            throw ValidationException::withMessages(['op' =>
                'اول این‌ها را برگردانید یا حذف کنید، بعد این یکی: «'.implode('»، «', $deps)
                .'». حذف برگشت‌پذیر نیست، پس خودکار انجام نمی‌شود.']);
        }
        DB::transaction(function () use ($investmentOp) {
            InvestmentOpService::purge($investmentOp);
            $investmentOp->delete();
        });

        return response()->noContent();
    }

    /** وضعیتِ عملیات از رویِ ریزمعامله‌ی حسابش خوانده می‌شود (تسویه شد = پرداخت‌شده) */
    /**
     * @param  \Illuminate\Support\Collection<int, string>|null  $txStatus
     *   وضعیتِ ریزمعامله‌ها که یک‌جا خوانده شده (فهرست). بدونِ آن، همان ردیف
     *   تکی از دیتابیس خوانده می‌شود.
     */
    private function withStatus(InvestmentOp $op, $txStatus = null): InvestmentOp
    {
        // معلق: اثرش برگشته و منتظرِ ثبتِ دوباره‌ی فاکتورِ سرمایه است. در
        // «پیش‌نویس‌ها» دیده می‌شود، ولی خودش قابلِ پرداختِ جدا نیست.
        if (InvestmentOpService::isSuspended($op)) {
            $op->status = 'suspended';

            return $op;
        }
        if (! $op->account_tx_id) {
            // چیزی برای پرداخت ندارد (سرمایه‌ی پیشین، یا عملیاتی که اثرِ ریالی
            // ندارد). وضعیتش از خودِ رکورد می‌آید: مادی شده = پرداخت‌شده.
            // این‌طور می‌شود برش گرداند به پیش‌نویس و دوباره قطعی‌اش کرد.
            $op->status = $op->paid_at ? 'paid' : 'draft';
        } else {
            $status = $txStatus !== null
                ? $txStatus->get((int) $op->account_tx_id)
                : Transaction::find($op->account_tx_id)?->status;
            // اگر ریزمعامله‌ی حساب پیدا نشد (حذف‌شده)، چیزی برای پرداخت نمانده است
            $op->status = ($status === null || $status === 'paid') ? 'paid' : 'draft';
        }

        return $op;
    }
}
