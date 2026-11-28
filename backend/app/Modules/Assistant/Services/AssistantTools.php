<?php

namespace App\Modules\Assistant\Services;

use App\Modules\Banking\Services\AccountMovements;
use App\Modules\Banking\Services\TreasuryService;
use App\Modules\Contacts\Support\ContactKeys;
use App\Modules\Investing\Models\Investment;
use App\Modules\Investing\Services\InvestmentIncome;
use App\Modules\Investing\Services\InvestmentService;
use App\Modules\Reporting\Services\DashboardReport;
use App\Modules\Shared\Support\BoxTotals;
use App\Modules\Shared\Support\Jalali;
use App\Modules\Shared\Support\ProductType;
use App\Modules\Stock\Services\InventoryService;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * ابزارهایی که دستیار می‌تواند صدا بزند — همه فقط خواندنی.
 *
 * دو دسته‌اند و عمداً هر دو هستند:
 *
 *   ۱) ابزارهای «حسابِ آماده» (خزانه، گزارشِ بازه، گردشِ صندوق…) که از همان
 *      سرویس‌های خودِ برنامه می‌خوانند. هر جا پای عدد در میان باشد باید این‌ها
 *      استفاده شوند، نه جمع‌زدنِ دستیِ ردیف‌ها: قاعده‌ی مالیات، فرمولِ هر گرم
 *      طلا و انباشتِ سودِ سرمایه‌گذاری اینجا تست‌شده‌اند و مدل نباید دوباره
 *      اختراعشان کند.
 *
 *   ۲) یک پنجره‌ی خواندنیِ عمومی روی دیتابیس (schema + query) تا هر سؤالی که
 *      ابزارِ آماده ندارد هم جواب داشته باشد — مثلاً «کدام مخاطب کد ملی ندارد؟».
 *
 * هیچ ابزاری چیزی نمی‌نویسد. کوئریِ آزاد هم فقط SELECT است، با سقفِ ردیف، و
 * جدول‌های حساس (کاربران و توکن‌ها) اصلاً دیده نمی‌شوند.
 */
class AssistantTools
{
    /** جدول‌هایی که دستیار نباید ببیند: رمزِ کاربران، توکن‌ها و صف‌های داخلی */
    private const HIDDEN = [
        'users', 'personal_access_tokens', 'password_reset_tokens', 'sessions',
        'cache', 'cache_locks', 'jobs', 'job_batches', 'failed_jobs', 'migrations',
    ];

    /** ستون‌هایی که محتوایشان بزرگ است و به درد تحلیل نمی‌خورد */
    private const HEAVY = ['image', 'images', 'receipt', 'attachment'];

    /** @return array<int, array<string, mixed>> تعریفِ ابزارها به شکلی که OpenAI می‌خواهد */
    public static function definitions(): array
    {
        return array_map(fn (array $t) => ['type' => 'function', 'function' => $t], [
            [
                'name' => 'treasury_boxes',
                'description' => 'موجودیِ صندوقِ نقد و همه‌ی حساب‌های بانکی، و موجودیِ هر دستگاهِ پوز. برای هر سؤالی درباره‌ی «پولِ ما کجاست» از این استفاده کن.',
                'parameters' => ['type' => 'object', 'properties' => (object) [], 'required' => []],
            ],
            [
                'name' => 'box_movements',
                'description' => 'گردشِ خط‌به‌خطِ یک صندوق: تاریخ، بابتِ چه، مالِ که و مبلغ. جمعِ خطوط همان موجودیِ همان صندوق است.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'box' => ['type' => 'string', 'description' => '«cash» برای صندوقِ نقد، یا شناسه‌ی عددیِ یک حسابِ بانکی (از treasury_boxes).'],
                    ],
                    'required' => ['box'],
                ],
            ],
            [
                'name' => 'method_movements',
                'description' => 'ریزِ هر چیزی که با یک روشِ پرداخت جابه‌جا شده است.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'method' => ['type' => 'string', 'enum' => ['کش', 'پوز', 'حساب به حساب', 'پرداختنی جاری', 'مشتری به همکار', 'طلا', 'قدیمی']],
                    ],
                    'required' => ['method'],
                ],
            ],
            [
                'name' => 'report_range',
                'description' => 'گزارشِ یک بازه‌ی تاریخی: خرید، فروش، سود، هزینه و جدولِ محصولات. تاریخ‌ها میلادی و به شکلِ YYYY-MM-DD. بدونِ تاریخ یعنی از اولِ ماهِ شمسیِ جاری تا حالا.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'from' => ['type' => 'string', 'description' => 'YYYY-MM-DD'],
                        'to' => ['type' => 'string', 'description' => 'YYYY-MM-DD'],
                    ],
                    'required' => [],
                ],
            ],
            [
                'name' => 'snapshot',
                'description' => 'وضعیتِ فعلیِ کلِ مغازه: موجودیِ انبار به تفکیکِ محصول، تعدادها، صندوق‌ها و خلاصه‌ی سرمایه‌گذاری‌ها.',
                'parameters' => ['type' => 'object', 'properties' => (object) [], 'required' => []],
            ],
            [
                'name' => 'investors',
                'description' => 'خلاصه‌ی سرمایه‌گذارها: هر نفر چه سرمایه‌ای دارد، با چه درصدی، از چه تاریخی و چه درآمدی. قواعدِ سود هم در خروجی می‌آید (کلیدِ rules) — همان‌ها را مبنا بگیر.',
                'parameters' => ['type' => 'object', 'properties' => (object) [], 'required' => []],
            ],
            [
                'name' => 'investment_detail',
                'description' => 'همه‌ی سرمایه‌گذاری‌های یک نفر با جزئیات: مقدار، درصد، تاریخِ شروع، تا کِی سود حساب شده، سهمِ معلقِ ماهِ جاری (pending_adjust، که درآمد نیست)، و ریز رویدادهایش (افزودن، برداشت، تبدیل، درآمد). برای توضیحِ «این درآمد از کجا آمده» از این استفاده کن. ردیفی با مقدارِ صفر و درآمدِ ناصفر یعنی کامل تبدیل شده و فقط سودش مانده.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'contact' => ['type' => 'string', 'description' => 'نام یا شناسه‌ی مخاطب'],
                    ],
                    'required' => ['contact'],
                ],
            ],
            [
                'name' => 'products',
                'description' => 'فهرستِ محصولاتِ مغازه با نام، نوعِ پایه، واحد و دسته‌بندی. پیش از هر سؤالی که نامِ محصول دارد، این را بگیر تا بدانی اسمِ دقیقش چیست.',
                'parameters' => ['type' => 'object', 'properties' => (object) [], 'required' => []],
            ],
            [
                'name' => 'trades',
                'description' => 'ریزِ خرید و فروش‌ها با نامِ محصول، مقدار، مبلغ و قیمتِ واحدِ هر معامله. برای میانگینِ قیمت، بهای تمام‌شده، سودِ یک محصول و هر محاسبه‌ای روی معاملات از همین استفاده کن.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'product' => ['type' => 'string', 'description' => 'نامِ محصول یا بخشی از آن؛ خالی یعنی همه.'],
                        'mode' => ['type' => 'string', 'enum' => ['خرید', 'فروش'], 'description' => 'خالی یعنی هر دو.'],
                        'from' => ['type' => 'string', 'description' => 'YYYY-MM-DD'],
                        'to' => ['type' => 'string', 'description' => 'YYYY-MM-DD'],
                    ],
                    'required' => [],
                ],
            ],
            [
                'name' => 'partners',
                'description' => 'حسابِ کارگاه‌ها و آزمایشگاه‌ها: به هرکدام چه‌قدر طلا (گرم) و چه‌قدر ریال بدهکاریم، و چند کار پیششان است. همان عددی که صفحه‌های «کارگاه‌ها (نام‌ها)» و «آزمایشگاه‌ها (نام‌ها)» نشان می‌دهند. برای هر سؤالی درباره‌ی بدهیِ طلایی یا ریالیِ کارگاه و آزمایشگاه از همین استفاده کن.',
                'parameters' => ['type' => 'object', 'properties' => (object) [], 'required' => []],
            ],
            [
                'name' => 'contact_lookup',
                'description' => 'پیداکردنِ یک یا چند مخاطب و دیدنِ مشخصاتش: شماره تلفن، کد ملی، و مانده‌ی حسابش. با نام، بخشی از نام، شماره یا کد ملی جست‌وجو می‌کند.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'search' => ['type' => 'string', 'description' => 'نام، شماره یا کد ملی. خالی یعنی همه‌ی مخاطبین.'],
                    ],
                    'required' => [],
                ],
            ],
            [
                'name' => 'contact_ledger',
                'description' => 'دفترِ کاملِ یک مخاطب: مانده‌ی حساب، همه‌ی ریزمعاملاتش، تسویه‌هایش، پرداختنی‌های جاری و سرمایه‌گذاری‌هایش.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'contact' => ['type' => 'string', 'description' => 'نام یا شناسه‌ی مخاطب'],
                    ],
                    'required' => ['contact'],
                ],
            ],
            [
                'name' => 'current_payments',
                'description' => 'پرداختنی‌های جاری: چه‌قدر بدهیِ باز داریم و چه‌قدر طلب، همان عددی که صفحه‌ی «پرداخت‌های جاری» نشان می‌دهد. برای هر سؤالی درباره‌ی بدهی/طلبِ پرداختنیِ جاری از همین استفاده کن — نه method_movements که فقط گردشِ آن روش است.',
                'parameters' => ['type' => 'object', 'properties' => (object) [], 'required' => []],
            ],
            [
                'name' => 'activity_log',
                'description' => 'گزارشِ فعالیت‌ها: چه کسی، کِی و چه کاری کرده. برای سؤال‌هایی مثلِ «این سرمایه‌گذاری را کی ثبت کرده؟» یا «دیروز چه کسی چه چیزی را حذف کرد؟».',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'search' => ['type' => 'string', 'description' => 'بخشی از شرحِ کار یا نامِ کاربر'],
                        'entity' => ['type' => 'string', 'description' => 'نوعِ رکورد، مثلاً Investment، Transaction، Contact، Settlement، Workshop'],
                        'entity_id' => ['type' => 'string', 'description' => 'شناسه‌ی همان رکورد'],
                        'from' => ['type' => 'string', 'description' => 'YYYY-MM-DD'],
                        'to' => ['type' => 'string', 'description' => 'YYYY-MM-DD'],
                    ],
                    'required' => [],
                ],
            ],
            [
                'name' => 'data_health',
                'description' => 'بررسیِ سلامتِ داده‌ها: چه چیزی ناقص یا جامانده است — فاکتورِ پرداخت‌نشده، تسویه‌ی بی‌روشِ پرداخت، مخاطبِ بدونِ کد ملی، کارِ کارگاهِ بدونِ اجرت، سرمایه‌ی بدونِ تاریخ و… . برای هر سؤالی از جنسِ «چه چیزی خالی است / جا مانده / ناقص است» حتماً از همین استفاده کن و خودت با کوئری حدس نزن.',
                'parameters' => ['type' => 'object', 'properties' => (object) [], 'required' => []],
            ],
            [
                'name' => 'db_schema',
                'description' => 'فهرستِ جدول‌ها و ستون‌های دیتابیس با تعدادِ ردیفِ هرکدام. پیش از نوشتنِ کوئری این را بگیر.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'table' => ['type' => 'string', 'description' => 'اگر بیاید فقط ستون‌های همین جدول برمی‌گردد؛ خالی یعنی همه‌ی جدول‌ها.'],
                    ],
                    'required' => [],
                ],
            ],
            [
                'name' => 'db_query',
                'description' => 'اجرای یک کوئریِ SELECT روی دیتابیس (فقط خواندنی). برای سؤال‌هایی که ابزارِ آماده ندارند، مثلِ پیداکردنِ ردیف‌های ناقص. برای عددهای پولی به‌جای این، از ابزارهای آماده استفاده کن.',
                'parameters' => [
                    'type' => 'object',
                    'properties' => [
                        'sql' => ['type' => 'string', 'description' => 'فقط SELECT یا WITH. یک دستور، بدونِ سمی‌کالنِ پایانی.'],
                    ],
                    'required' => ['sql'],
                ],
            ],
        ]);
    }

    /** اجرای یک ابزار؛ خروجی همیشه آرایه است و بالاتر به JSON تبدیل می‌شود. */
    public static function run(string $name, array $args): array
    {
        return match ($name) {
            'treasury_boxes' => [
                'boxes' => TreasuryService::boxes(),
                'pos' => TreasuryService::posBalances(),
                'note' => 'مبالغ به ریال‌اند. شناسه‌ی «cash» یعنی صندوقِ نقد.',
            ],
            'box_movements' => AccountMovements::forBox(self::box($args['box'] ?? BoxTotals::CASH)),
            'method_movements' => AccountMovements::forMethod((string) ($args['method'] ?? 'کش')),
            'report_range' => self::range($args),
            'snapshot' => self::snapshot(),
            'investors' => self::investors(),
            'investment_detail' => self::investmentDetail((string) ($args['contact'] ?? '')),
            'products' => self::products(),
            'trades' => self::trades($args),
            'partners' => self::partners(),
            'contact_lookup' => self::contactLookup((string) ($args['search'] ?? '')),
            'contact_ledger' => self::contactLedger((string) ($args['contact'] ?? '')),
            'current_payments' => self::currentPayments(),
            'activity_log' => self::activity($args),
            'data_health' => self::health(),
            'db_schema' => self::schema($args['table'] ?? null),
            'db_query' => self::query((string) ($args['sql'] ?? '')),
            default => ['error' => "ابزارِ ناشناخته: {$name}"],
        };
    }

    private static function box(mixed $box): int|string
    {
        $box = trim((string) $box);

        return ($box === '' || $box === BoxTotals::CASH) ? BoxTotals::CASH : (int) $box;
    }

    private static function range(array $args): array
    {
        $tz = config('app.timezone');
        $from = ! empty($args['from'])
            ? Carbon::parse($args['from'], $tz)->startOfDay()
            : Jalali::monthStart();
        $to = ! empty($args['to'])
            ? Carbon::parse($args['to'], $tz)->endOfDay()
            : Carbon::now()->endOfDay();

        return [
            'from' => $from->toDateString(),
            'to' => $to->toDateString(),
            'report' => DashboardReport::range($from, $to),
        ];
    }

    private static function snapshot(): array
    {
        $report = DashboardReport::build();
        // جدولِ محصولاتِ بازه در snapshot لازم نیست و فقط حجم را بالا می‌برد
        unset($report['products'], $report['monthlySeries']);

        return [
            'today' => Carbon::now()->toDateString(),
            'inventory' => InventoryService::compute(),
            'report' => $report,
        ];
    }

    /**
     * گزارشِ فعالیت‌ها — «چه کسی این را ثبت کرده؟».
     *
     * محتوای before/after عمداً نمی‌آید: حجیم است و گاهی داده‌ی خام دارد. همین
     * که چه کسی، کِی و چه کاری، برای جوابِ این دست سؤال‌ها کافی است.
     */
    private static function activity(array $args): array
    {
        $tz = config('app.timezone');
        $q = DB::table('audit_logs')
            ->select('id', 'user_name', 'user_role', 'action', 'entity_type', 'entity_id', 'summary', 'created_at');

        if (! empty($args['search'])) {
            $term = '%'.trim($args['search']).'%';
            $q->where(fn ($w) => $w->where('summary', 'like', $term)->orWhere('user_name', 'like', $term));
        }
        if (! empty($args['entity'])) {
            $q->where('entity_type', trim($args['entity']));
        }
        if (! empty($args['entity_id'])) {
            $q->where('entity_id', trim((string) $args['entity_id']));
        }
        if (! empty($args['from'])) {
            $q->where('created_at', '>=', Carbon::parse($args['from'], $tz)->startOfDay());
        }
        if (! empty($args['to'])) {
            $q->where('created_at', '<=', Carbon::parse($args['to'], $tz)->endOfDay());
        }

        $max = (int) config('goldshop.assistant.max_rows', 300);
        $rows = $q->orderByDesc('id')->limit($max)->get();

        return ['count' => $rows->count(), 'events' => $rows];
    }

    /**
     * «این درآمد از کجا آمده؟» — ریز به ریز، تا دستیار لازم نباشد خودش حدس بزند.
     *
     * هر خط یکی از این سه چیز است:
     *   سودِ ماه‌های کامل      — از همان لاگی که موقعِ انباشت نوشته شده
     *   برداشت/انتقالِ درآمد   — هرچه از درآمد برداشته یا به سپرده منتقل شده
     *   تعدیلِ روزها           — سهمِ روزهایی که پولِ تازه هنوز در سپرده نبوده،
     *                            یا پولِ برداشته‌شده دیگر در آن نبوده
     * جمعشان باید همان درآمدِ ثبت‌شده باشد؛ اگر نشد، اختلاف صادقانه گزارش می‌شود.
     */
    private static function incomeBreakdown(object $inv): array
    {
        $model = Investment::find($inv->id);
        if (! $model) {
            return [];
        }

        $lines = [];
        $logs = DB::table('investment_logs')->where('investment_id', $inv->id)->orderBy('id')->get();

        /*
         | فقط از بایگانی خوانده می‌شود، نه بازمحاسبه.
         |
         | پیش از این بعضی خطوط با وضعیتِ امروزِ سرمایه از نو حساب می‌شدند؛ ولی
         | «سهمِ روزها» به وضعیتِ همان لحظه بستگی دارد، پس بعد از گذشتِ ماه عددِ
         | دیگری درمی‌آمد و جمعِ ریزها با درآمدِ ذخیره‌شده نمی‌خواند. حالا هر
         | چیزی که روی درآمد نشسته، ردیفِ خودش را در بایگانی دارد.
         */
        foreach ($logs as $l) {
            $meta = self::decodeMeta($l->meta);
            $amount = (float) ($meta['amount'] ?? 0);
            $at = ! empty($meta['date']) ? Carbon::parse($meta['date']) : null;

            if ($l->type === 'accrual') {
                $folded = (float) ($meta['pending_folded'] ?? 0);
                $what = 'سودِ '.($meta['months'] ?? '؟').' ماهِ کامل';
                if (abs($folded) > 1e-9) {
                    $what .= ' (شاملِ '.round($folded, 4).' تعدیلِ روزهای همان ماه)';
                }
                $lines[] = ['what' => $what, 'effect' => $amount, 'date' => $at?->toDateString()];
            } elseif ($l->type === 'income-withdraw') {
                $lines[] = ['what' => 'برداشت از درآمد', 'effect' => -$amount, 'date' => $at?->toDateString()];
            } elseif ($l->type === 'income-add') {
                $lines[] = ['what' => 'انتقالِ درآمد به سپرده', 'effect' => -$amount, 'date' => $at?->toDateString()];
            } elseif ($l->type === 'income-adjust') {
                $lines[] = ['what' => 'تعدیلِ روزها بابتِ '.($meta['why'] ?? '؟'), 'effect' => $amount, 'date' => $at?->toDateString()];
            }
        }

        $lines = array_values(array_filter($lines, fn (?array $l) => $l && abs($l['effect']) > 1e-9));
        $sum = array_sum(array_column($lines, 'effect'));

        return [
            'unit' => self::unitOf($inv->base_type),
            'monthly_rate' => (float) $inv->monthly_rate,
            'start_date' => $inv->start_date,
            'accrued_up_to' => $inv->last_accrual,
            'lines' => $lines,
            'sum_of_lines' => $sum,
            'stored_income' => (float) $inv->income,
            'difference' => (float) $inv->income - $sum,
            // سهمِ روزهای ماهِ باز؛ در «درآمد» نیست و سرِ ماه به آن اضافه می‌شود
            'pending_adjust' => (float) $model->pending_adjust,
            'note' => 'سودِ هر ماه روی سرمایه‌ای است که واقعاً در آن ماه بوده. سهمِ روزهای ماهِ باز '
                .'(pending_adjust) جدا نگه داشته می‌شود و سرِ همان ماه با سودش جمع می‌شود، پس در '
                .'«درآمد» دیده نمی‌شود. درآمدِ منفی یک معنا دارد: بیشتر از سودِ موجود برداشت شده.',
        ];
    }

    private static function decodeMeta(mixed $meta): array
    {
        if (is_array($meta)) {
            return $meta;
        }
        $d = is_string($meta) ? json_decode($meta, true) : null;

        return is_array($d) ? $d : [];
    }

    /** واحدِ هر نوعِ پایه — ریال، گرم یا عدد */
    private static function unitOf(?string $baseType): string
    {
        return match (true) {
            $baseType === 'cash' => 'ریال',
            in_array($baseType, ['melted_gold', 'new_gold', 'used_gold', 'bullion', 'silver', 'saffron'], true) => 'گرم',
            default => 'عدد',
        };
    }

    /** فهرستِ محصولات، تا دستیار نامِ دقیقشان را بداند */
    private static function products(): array
    {
        $rows = DB::table('products')
            ->select('id', 'name', 'base_type', 'category')
            ->orderBy('name')
            ->get()
            ->map(fn ($p) => [
                'id' => $p->id,
                'name' => $p->name,
                'base_type' => $p->base_type,
                'unit' => self::unitOf($p->base_type),
                'category' => $p->category,
            ]);

        return ['count' => $rows->count(), 'products' => $rows->values()];
    }

    /**
     * ریزِ خرید و فروش‌ها با نامِ محصول و قیمتِ واحد.
     *
     * گزارشِ بازه فقط جمعِ هر محصول را می‌دهد و نامی ندارد؛ برای محاسبه‌هایی مثلِ
     * «میانگینِ قیمتِ فروشِ ربع» خودِ ردیف‌ها لازم‌اند. قیمتِ واحد همین‌جا حساب
     * می‌شود (مبلغ ÷ مقدار) تا مدل خودش تقسیم نکند و اشتباه نشود.
     */
    private static function trades(array $args): array
    {
        $tz = config('app.timezone');
        $q = DB::table('transactions')
            ->leftJoin('contacts', 'contacts.id', '=', 'transactions.contact_id')
            ->where('transactions.status', 'paid')
            ->whereIn('transactions.mode', [ProductType::MODE_SELL, ProductType::MODE_BUY])
            // اثرِ ریالیِ سرمایه‌گذاری و معامله‌ی متناظرش معامله‌ی واقعی نیستند
            ->where(fn ($w) => $w->whereNull('transactions.payment_kind')
                ->orWhereNotIn('transactions.payment_kind', ['سرمایه‌گذاری', 'سرمایه‌گذاری-معامله', 'تخفیف']));

        if (! empty($args['product'])) {
            $q->where('transactions.product_name', 'like', '%'.trim($args['product']).'%');
        }
        if (! empty($args['mode'])) {
            $q->where('transactions.mode', $args['mode']);
        }
        if (! empty($args['from'])) {
            $q->whereRaw('coalesce(transactions.date, transactions.created_at) >= ?', [Carbon::parse($args['from'], $tz)->startOfDay()]);
        }
        if (! empty($args['to'])) {
            $q->whereRaw('coalesce(transactions.date, transactions.created_at) <= ?', [Carbon::parse($args['to'], $tz)->endOfDay()]);
        }

        $max = (int) config('goldshop.assistant.max_rows', 300);
        $rows = $q->selectRaw('transactions.id, transactions.mode, transactions.product_name, transactions.base_type,
                transactions.quantity, transactions.amount, transactions.scope, contacts.name as contact,
                coalesce(transactions.date, transactions.created_at) as at')
            ->orderByDesc('at')
            ->limit($max)
            ->get()
            ->map(fn ($t) => [
                'date' => Carbon::parse($t->at)->toDateString(),
                'mode' => $t->mode,
                'product' => $t->product_name,
                'contact' => $t->contact,
                'quantity' => (float) $t->quantity,
                'unit' => self::unitOf($t->base_type),
                'amount' => (float) $t->amount,
                // قیمتِ هر گرم/عدد در همین معامله
                'unit_price' => (float) $t->quantity != 0.0 ? round((float) $t->amount / (float) $t->quantity, 4) : null,
            ]);

        // خلاصه‌ی هر محصول، تا میانگین‌ها آماده باشند و مدل خودش تقسیم نکند
        $summary = [];
        foreach ($rows as $r) {
            $k = $r['product'].'|'.$r['mode'];
            $summary[$k] ??= ['product' => $r['product'], 'mode' => $r['mode'], 'unit' => $r['unit'],
                'count' => 0, 'quantity' => 0.0, 'amount' => 0.0];
            $summary[$k]['count']++;
            $summary[$k]['quantity'] += $r['quantity'];
            $summary[$k]['amount'] += $r['amount'];
        }
        foreach ($summary as &$s) {
            $s['average_unit_price'] = $s['quantity'] != 0.0 ? round($s['amount'] / $s['quantity'], 4) : null;
        }

        return [
            'count' => $rows->count(),
            'summary' => array_values($summary),
            'trades' => $rows->values(),
            'note' => 'unit_price = مبلغ ÷ مقدار. average_unit_price میانگینِ وزنی است (جمعِ مبلغ ÷ جمعِ مقدار). '
                .'اثرِ ریالیِ سرمایه‌گذاری و خطِ تخفیف در این فهرست نیستند.',
        ];
    }

    /**
     * سرمایه‌گذارها — به تفکیکِ محصول، چون واحدها قابلِ جمع‌زدن نیستند.
     *
     * درآمدِ یک سرمایه‌ی ریالی ریال است، طلایی گرم و سکه‌ای عدد. اگر همه در یک
     * عدد جمع شوند، «۰٫۶» می‌تواند ۰٫۶ عددِ سکه باشد و کنارِ میلیاردها ریال
     * بنشیند و بی‌معنا شود. پس هر ردیف واحدِ خودش را همراه دارد.
     */
    private static function investors(): array
    {
        $unit = fn (?string $baseType) => match (true) {
            $baseType === 'cash' => 'ریال',
            in_array($baseType, ['melted_gold', 'new_gold', 'used_gold', 'bullion', 'silver', 'saffron'], true) => 'گرم',
            default => 'عدد',
        };

        $rows = DB::table('investments')
            ->leftJoin('contacts', 'contacts.id', '=', 'investments.contact_id')
            ->where('investments.status', 'active')
            ->selectRaw('investments.id, contacts.name as investor, investments.product_name, investments.base_type,
                investments.amount, investments.income, investments.pending_adjust, investments.prior_income,
                investments.monthly_rate, investments.auto_rate, investments.is_legacy, investments.is_forward,
                investments.start_date, investments.last_accrual, investments.received_rial')
            ->orderBy('contacts.name')
            ->get()
            ->map(fn ($r) => (array) $r + ['unit' => $unit($r->base_type)]);

        // جمعِ هر واحد جداگانه — ریال با ریال، گرم با گرم، عدد با عدد
        $byUnit = [];
        foreach ($rows as $r) {
            $u = $r['unit'];
            $byUnit[$u] ??= ['unit' => $u, 'capital' => 0.0, 'income' => 0.0];
            $byUnit[$u]['capital'] += (float) $r['amount'];
            $byUnit[$u]['income'] += (float) $r['income'];
        }

        return [
            'investments' => $rows->values(),
            'totals_by_unit' => array_values($byUnit),
            'invested_rial_value' => (float) $rows->sum(fn ($r) => (float) $r['received_rial']),
            'rules' => [
                'سودِ هر ماه روی سرمایه‌ای است که واقعاً در آن ماه بوده (روزشمر).',
                'pending_adjust سهمِ روزهای ماهِ بازِ جاری است؛ در income نیست و سرِ همان ماه به آن اضافه می‌شود. هیچ‌وقت به کاربر نشانش نده و به‌عنوانِ درآمد هم نخوانش.',
                'income منفی یک معنا دارد: بیشتر از سودِ موجود برداشت شده. سودِ ماه‌های بعد جبرانش می‌کند.',
                'سرمایه‌ای با مقدارِ صفر ولی درآمدِ ناصفر، سرمایه‌ای است که کامل تبدیل شده؛ درآمدش تبدیل نمی‌شود و به واحدِ خودش می‌ماند تا برداشت شود.',
            ],
            'note' => 'هر ردیف واحدِ خودش را دارد و واحدهای مختلف با هم جمع نمی‌شوند. '
                .'invested_rial_value ارزشِ ریالیِ ثبت‌شده‌ی سرمایه‌هاست (نه مقدارِ امروزشان).',
        ];
    }

    /**
     * حسابِ کارگاه‌ها و آزمایشگاه‌ها — همان فرمولی که صفحه‌های «کارگاه‌ها (نام‌ها)»
     * و «آزمایشگاه‌ها (نام‌ها)» دارند:
     *
     *   کارگاه:     بدهیِ طلایی = Σ طلای اضافه‌شده − Σ طلای پرداختی − Σ طلای پرداخت‌ها
     *               بدهیِ ریالی = Σ اجرت − Σ پرداختیِ روی کار − Σ پرداخت‌های ریالی
     *   آزمایشگاه:  اجرت هم گرمِ طلاست، پس هر دو در بدهیِ طلایی می‌آیند؛
     *               بدهیِ ریالی فقط از پرداخت‌های ریالی کم می‌شود.
     *
     * مثبت یعنی «ما بدهکاریم».
     */
    private static function partners(): array
    {
        $num = fn ($v) => (float) ($v ?? 0);

        $workshops = DB::table('workshop_names')->orderBy('name')->get()->map(function ($w) use ($num) {
            $jobs = DB::table('workshops')->where('workshop_name_id', $w->id)->get();
            $pays = DB::table('workshop_payments')->where('workshop_name_id', $w->id)->get();

            return [
                'name' => $w->name,
                'gold_owed_gram' => $jobs->sum(fn ($r) => $num($r->added_weight) - $num($r->paid_weight)) - $pays->sum(fn ($p) => $num($p->gold_weight)),
                'rial_owed' => $jobs->sum(fn ($r) => $num($r->wage) - $num($r->paid_amount)) - $pays->sum(fn ($p) => $num($p->amount)),
                'jobs' => $jobs->count(),
                'payments' => $pays->count(),
            ];
        })->values();

        $labs = DB::table('lab_names')->orderBy('name')->get()->map(function ($l) use ($num) {
            $jobs = DB::table('labs')->where('lab_name_id', $l->id)->get();
            $pays = DB::table('lab_payments')->where('lab_name_id', $l->id)->get();

            return [
                'name' => $l->name,
                'gold_owed_gram' => $jobs->sum(fn ($r) => $num($r->added_gold) + $num($r->wage)) - $pays->sum(fn ($p) => $num($p->gold_weight)),
                'rial_owed' => -$pays->sum(fn ($p) => $num($p->amount)),
                'jobs' => $jobs->count(),
                'payments' => $pays->count(),
            ];
        })->values();

        return [
            'workshops' => $workshops,
            'labs' => $labs,
            'totals' => [
                'workshop_gold_owed_gram' => $workshops->sum('gold_owed_gram'),
                'workshop_rial_owed' => $workshops->sum('rial_owed'),
                'lab_gold_owed_gram' => $labs->sum('gold_owed_gram'),
                'lab_rial_owed' => $labs->sum('rial_owed'),
            ],
            'note' => 'عددِ مثبت یعنی ما بدهکاریم و منفی یعنی طلبکار. طلا به گرم، ریال به ریال.',
        ];
    }

    /** مخاطب‌ها با مشخصات و مانده‌ی حساب */
    private static function contactLookup(string $search): array
    {
        $search = trim($search);
        $rows = DB::table('contacts')
            ->when($search !== '', function ($q) use ($search) {
                $digits = ContactKeys::phone($search);
                $q->where('name', 'like', "%{$search}%")
                    ->when($digits, fn ($w) => $w->orWhere('phone', 'like', "%{$digits}%")
                        ->orWhere('national_id', 'like', "%{$digits}%"));
            })
            ->orderBy('id')
            ->limit(60)
            ->get();

        return [
            'count' => $rows->count(),
            'contacts' => $rows->map(fn ($c) => [
                'id' => $c->id,
                'name' => $c->name,
                'phone' => $c->phone,
                'national_id' => $c->national_id,
                'kind' => $c->scope === 'market' ? ($c->is_staff ? 'پرسنل' : 'همکار') : 'مشتری',
                'balance' => self::balance($c->id, $c->scope ?? 'dashboard'),
            ])->values(),
            'note' => 'balance مثبت یعنی ما به او بدهکاریم و منفی یعنی او به ما بدهکار است.',
        ];
    }

    /** دفترِ کاملِ یک مخاطب */
    private static function contactLedger(string $who): array
    {
        $who = trim($who);
        if ($who === '') {
            return ['error' => 'نام یا شناسه‌ی مخاطب را بده.'];
        }
        $c = DB::table('contacts')
            ->when(ctype_digit($who), fn ($q) => $q->where('id', (int) $who), fn ($q) => $q->where('name', 'like', "%{$who}%"))
            ->first();
        if (! $c) {
            return ['error' => "مخاطبی با «{$who}» پیدا نشد."];
        }

        return [
            'contact' => [
                'id' => $c->id, 'name' => $c->name, 'phone' => $c->phone, 'national_id' => $c->national_id,
                'kind' => $c->scope === 'market' ? ($c->is_staff ? 'پرسنل' : 'همکار') : 'مشتری',
                'balance' => self::balance($c->id, $c->scope ?? 'dashboard'),
            ],
            'transactions' => DB::table('transactions')->where('contact_id', $c->id)
                ->selectRaw('id, scope, mode, product_name, base_type, quantity, amount, settled_amount, status,
                    payment_kind, invoice_group, coalesce(date, created_at) as at')
                ->orderByDesc('id')->limit(200)->get(),
            'settlements' => DB::table('settlements')->where('contact_id', $c->id)
                ->selectRaw('id, direction, method, amount, allocations, coalesce(date, created_at) as at')
                ->orderByDesc('id')->limit(100)->get(),
            'current_payments' => DB::table('current_payments')->where('contact_id', $c->id)
                ->select('id', 'direction', 'amount', 'remaining', 'status', 'due_date')->get(),
            'investments' => DB::table('investments')->where('contact_id', $c->id)->get(),
        ];
    }

    /**
     * مانده‌ی حسابِ یک مخاطب — همان قاعده‌ی کارتِ مخاطب:
     *   داشبورد → فقط پیش‌نویس‌ها (هنوز تسویه نشده‌اند)
     *   بازار   → فقط معامله‌های قطعی
     * خرید منفی و فروش مثبت؛ دریافت/پرداختِ ریالی هم با همان علامت. آنچه تسویه
     * شده (settled_amount) از مانده کم می‌شود.
     */
    private static function balance(int $contactId, string $scope): float
    {
        $rows = DB::table('transactions')
            ->where('contact_id', $contactId)
            ->where('scope', $scope)
            ->where('status', $scope === 'market' ? 'paid' : 'draft')
            ->get();

        $sum = 0.0;
        foreach ($rows as $t) {
            $contrib = match (true) {
                $t->mode === ProductType::MODE_BUY => -(float) $t->amount,
                $t->mode === ProductType::MODE_SELL => (float) $t->amount,
                $t->base_type === 'cash' && $t->mode === ProductType::MODE_RECEIVE => (float) $t->quantity,
                $t->base_type === 'cash' && $t->mode === ProductType::MODE_PAY => -(float) $t->quantity,
                default => 0.0,
            };
            $sum += $contrib - (float) $t->settled_amount;
        }

        return $sum;
    }

    /**
     * پرداختنی‌های جاری — دقیقاً همان عددی که صفحه‌ی «پرداخت‌های جاری» می‌دهد:
     * جمعِ «مانده»ی ردیف‌های باز.
     *
     * این با گردشِ روشِ «پرداختنی جاری» یکی نیست و نباید اشتباه گرفته شود: آنجا
     * همه‌ی خطوطی که با این روش رد شده‌اند جمع می‌شوند (حتی تسویه‌شده‌ها)، اینجا
     * فقط آنچه هنوز مانده است.
     */
    private static function currentPayments(): array
    {
        $rows = DB::table('current_payments')
            ->select('id', 'contact_name', 'direction', 'amount', 'remaining', 'status', 'due_date', 'product_label')
            ->orderByDesc('id')
            ->get();

        $open = $rows->where('status', 'open');
        $sum = fn ($set, string $dir, string $col) => (float) $set->where('direction', $dir)->sum($col);

        return [
            'open' => [
                'count' => $open->count(),
                // «out» یعنی ما باید بدهیم، «in» یعنی باید به ما برسد
                'we_owe' => $sum($open, 'out', 'remaining'),
                'owed_to_us' => $sum($open, 'in', 'remaining'),
                'rows' => $open->values(),
            ],
            'settled' => [
                'count' => $rows->where('status', 'settled')->count(),
                'total' => (float) $rows->where('status', 'settled')->sum('amount'),
            ],
            'note' => 'we_owe همان «جمع بدهی باز» در صفحه‌ی پرداخت‌های جاری است. مبالغ به ریال.',
        ];
    }

    /**
     * «چه چیزی ناقص مانده؟» — با قاعده‌های درستِ خودِ سامانه، نه حدسِ مدل.
     *
     * این بررسی عمداً اینجا نوشته شده و به مدل سپرده نشده: جوابِ چنین سؤالی
     * تعریفِ دقیق دارد و اگر مدل با کوئریِ خودساخته جواب بدهد، ستونی مثلِ
     * transactions.payment_kind را اشتباه می‌فهمد. روشِ پرداختِ یک فاکتورِ
     * داشبورد اصلاً در آن ستون نیست؛ در تسویه‌اش است.
     *
     * هر مورد یک «چرا مهم است» دارد تا دستیار بتواند توضیح بدهد.
     *
     * @return array{checks: array<int, array{key: string, title: string, count: int, why: string, rows: array}>}
     */
    private static function health(): array
    {
        $checks = [];
        $add = function (string $key, string $title, string $why, $query) use (&$checks) {
            $rows = $query->limit(50)->get();
            $checks[] = [
                'key' => $key,
                'title' => $title,
                'why' => $why,
                'count' => count($rows),
                'rows' => $rows,
            ];
        };

        $add('unpaid_invoices', 'فاکتورهای پیش‌نویس (هنوز پرداخت نشده‌اند)',
            'پیش‌نویس روی موجودی و حساب اثری ندارد؛ اگر کار واقعاً انجام شده باید پرداخت شود.',
            DB::table('transactions')
                ->leftJoin('contacts', 'contacts.id', '=', 'transactions.contact_id')
                ->where('transactions.status', 'draft')
                ->selectRaw('transactions.id, contacts.name as contact, transactions.mode, transactions.product_name,
                    transactions.amount, coalesce(transactions.date, transactions.created_at) as at')
                ->orderBy('at'));

        $add('settlement_without_method', 'تسویه‌های بدونِ روشِ پرداخت',
            'روشِ پرداختِ فاکتورِ داشبورد در خودِ تسویه ثبت می‌شود (نه در ریزمعامله)؛ اگر خالی باشد معلوم نیست پول از کجا آمده.',
            DB::table('settlements')
                ->leftJoin('contacts', 'contacts.id', '=', 'settlements.contact_id')
                ->where(fn ($q) => $q->whereNull('settlements.method')->orWhere('settlements.method', ''))
                ->where(fn ($q) => $q->whereNull('settlements.allocations')
                    ->orWhereRaw('json_length(settlements.allocations) = 0'))
                ->selectRaw('settlements.id, contacts.name as contact, settlements.direction, settlements.amount,
                    coalesce(settlements.date, settlements.created_at) as at')
                ->orderByDesc('settlements.id'));

        $add('contacts_without_national_id', 'مخاطبینِ بدونِ کد ملی',
            'کد ملی تنها چیزی است که یک نفر را یکتا می‌کند؛ بدونِ آن یک نفر می‌تواند دوبار ثبت شود.',
            DB::table('contacts')
                ->where(fn ($q) => $q->whereNull('national_id')->orWhere('national_id', ''))
                ->select('id', 'name', 'phone', 'scope')
                ->orderBy('id'));

        $add('contacts_without_phone', 'مخاطبینِ بدونِ شماره تلفن',
            'برای پیگیریِ طلب و بدهی لازم است.',
            DB::table('contacts')
                ->where(fn ($q) => $q->whereNull('phone')->orWhere('phone', ''))
                ->select('id', 'name', 'national_id', 'scope')
                ->orderBy('id'));

        $add('workshop_without_wage', 'کارهای تحویل‌شده‌ی کارگاه بدونِ اجرت',
            'اجرت مبنای بدهیِ ما به کارگاه است؛ اگر صفر بماند حسابِ کارگاه غلط می‌شود.',
            DB::table('workshops')
                ->where('status', 'delivered')
                ->where(fn ($q) => $q->whereNull('wage')->orWhere('wage', 0))
                ->select('id', 'customer_name', 'workshop_name', 'gold_weight', 'delivered_at')
                ->orderByDesc('id'));

        $add('workshop_without_name', 'کارهای کارگاه بدونِ کارگاهِ مشخص',
            'تا کارگاه مشخص نشود، بدهی و طلبش جایی ثبت نمی‌شود.',
            DB::table('workshops')
                ->whereNull('workshop_name_id')
                ->select('id', 'customer_name', 'status', 'created_at')
                ->orderByDesc('id'));

        $add('investment_without_start', 'سرمایه‌گذاری‌های بدونِ تاریخِ شروع',
            'تاریخِ شروع مبنای محاسبه‌ی سودِ ماهانه است.',
            DB::table('investments')
                ->whereNull('start_date')
                ->select('id', 'contact_id', 'product_name', 'amount', 'status')
                ->orderBy('id'));

        $add('investment_zero_rate', 'سرمایه‌گذاری‌های فعالِ بدونِ درصدِ سود',
            'درصدِ صفر و غیرخودکار یعنی هیچ سودی تعلق نمی‌گیرد — اگر عمدی نیست، باید اصلاح شود.',
            DB::table('investments')
                ->where('status', 'active')
                ->where('is_forward', 0)
                ->where('auto_rate', 0)
                ->where('monthly_rate', 0)
                ->select('id', 'contact_id', 'product_name', 'amount', 'start_date')
                ->orderBy('id'));

        $add('overdue_current_payments', 'پرداختنی‌های جاریِ سررسیدگذشته',
            'موعدشان گذشته و هنوز باز هستند.',
            DB::table('current_payments')
                ->where('status', 'open')
                ->whereNotNull('due_date')
                ->whereDate('due_date', '<', Carbon::now()->toDateString())
                ->select('id', 'contact_name', 'direction', 'amount', 'remaining', 'due_date')
                ->orderBy('due_date'));

        $add('accounts_without_number', 'حساب‌های بانکیِ بدونِ شماره و شبا',
            'برای واریز و پیگیری لازم است.',
            DB::table('bank_accounts')
                ->where(fn ($q) => $q->whereNull('sheba')->orWhere('sheba', ''))
                ->where(fn ($q) => $q->whereNull('account_number')->orWhere('account_number', ''))
                ->where(fn ($q) => $q->whereNull('card_number')->orWhere('card_number', ''))
                ->select('id', 'title', 'bank_name', 'is_active')
                ->orderBy('id'));

        return [
            'checked_at' => Carbon::now()->toDateTimeString(),
            'note' => 'هر مورد حداکثر ۵۰ ردیفِ اول را نشان می‌دهد. count تعدادِ همان ردیف‌هاست.',
            'checks' => array_values(array_filter($checks, fn (array $c) => $c['count'] > 0)),
            'clean' => array_values(array_map(fn (array $c) => $c['title'],
                array_filter($checks, fn (array $c) => $c['count'] === 0))),
        ];
    }

    /**
     * یک سرمایه‌گذار با همه‌ی جزئیاتش — تا بشود توضیح داد یک درآمد از کجا آمده.
     * ریز رویدادها همان چیزی‌اند که در «ریز تراکنش‌های سرمایه‌گذاری» دیده می‌شود.
     */
    private static function investmentDetail(string $who): array
    {
        $who = trim($who);
        if ($who === '') {
            return ['error' => 'نام یا شناسه‌ی مخاطب را بده.'];
        }

        $contact = DB::table('contacts')
            ->when(ctype_digit($who), fn ($q) => $q->where('id', (int) $who), fn ($q) => $q->where('name', 'like', "%{$who}%"))
            ->first();
        if (! $contact) {
            return ['error' => "مخاطبی با «{$who}» پیدا نشد."];
        }

        $investments = DB::table('investments')->where('contact_id', $contact->id)->orderBy('id')->get();

        return [
            'contact' => ['id' => $contact->id, 'name' => $contact->name, 'phone' => $contact->phone],
            'investments' => $investments->map(fn ($i) => (array) $i + ['income_breakdown' => self::incomeBreakdown($i)]),
            'events' => DB::table('investment_logs')
                ->where('contact_id', $contact->id)
                ->orderBy('id')
                ->select('id', 'investment_id', 'type', 'text', 'meta', 'created_at')
                ->get(),
            'invoices' => DB::table('investment_ops')
                ->where('contact_id', $contact->id)
                ->orderBy('id')
                ->select('id', 'op', 'investment_id', 'label', 'params', 'paid_at', 'created_at')
                ->get(),
        ];
    }

    /** ساختارِ دیتابیس، بدونِ جدول‌های پنهان */
    private static function schema(?string $table): array
    {
        $tables = array_values(array_diff(self::tables(), self::HIDDEN));

        if ($table) {
            $table = trim($table);
            if (! in_array($table, $tables, true)) {
                return ['error' => "جدولِ «{$table}» وجود ندارد یا در دسترس نیست."];
            }

            return ['table' => $table, 'columns' => self::columns($table)];
        }

        return ['tables' => array_map(fn (string $t) => [
            'table' => $t,
            'rows' => (int) DB::table($t)->count(),
            'columns' => array_column(self::columns($t), 'name'),
        ], $tables)];
    }

    /** @return array<int, array{name: string, type: string}> */
    private static function columns(string $table): array
    {
        return array_values(array_filter(
            array_map(fn ($c) => ['name' => $c->Field, 'type' => $c->Type], DB::select("show columns from `{$table}`")),
            fn (array $c) => ! in_array($c['name'], self::HEAVY, true),
        ));
    }

    private static function tables(): array
    {
        return array_map(fn ($row) => array_values((array) $row)[0], DB::select('show tables'));
    }

    /**
     * کوئریِ آزاد، ولی فقط خواندنی.
     *
     * تکیه‌ی اصلی روی این است که فقط یک دستور و فقط SELECT/WITH اجرا شود؛ بقیه‌ی
     * شرط‌ها لایه‌های بعدی‌اند. اگر روی سرورِ واقعی راه می‌اندازید، بهتر است یک
     * کاربرِ MySQL با دسترسیِ فقط SELECT بسازید و همین اتصال را به آن بدهید.
     */
    private static function query(string $sql): array
    {
        $sql = trim(rtrim(trim($sql), ';'));
        if ($sql === '') {
            return ['error' => 'کوئری خالی است.'];
        }
        if (str_contains($sql, ';')) {
            return ['error' => 'فقط یک دستور در هر کوئری.'];
        }
        if (! preg_match('/^(select|with)\b/i', $sql)) {
            return ['error' => 'فقط SELECT مجاز است.'];
        }
        $banned = 'insert|update|delete|replace|drop|alter|create|truncate|rename|grant|revoke|lock|call|handler|into\s+outfile|into\s+dumpfile|load_file|sleep|benchmark|set\s+@';
        if (preg_match("/\b({$banned})\b/i", $sql)) {
            return ['error' => 'این کوئری دستوری دارد که مجاز نیست؛ فقط خواندن ممکن است.'];
        }
        foreach (self::HIDDEN as $hidden) {
            if (preg_match('/\b'.preg_quote($hidden, '/').'\b/i', $sql)) {
                return ['error' => "جدولِ «{$hidden}» در دسترسِ دستیار نیست."];
            }
        }

        $max = (int) config('goldshop.assistant.max_rows', 300);
        if (! preg_match('/\blimit\b/i', $sql)) {
            $sql .= " limit {$max}";
        }

        try {
            $rows = DB::select($sql);
        } catch (\Throwable $e) {
            return ['error' => 'کوئری اجرا نشد: '.$e->getMessage()];
        }

        $rows = array_map(fn ($r) => (array) $r, $rows);

        return [
            'sql' => $sql,
            'count' => count($rows),
            'rows' => array_slice($rows, 0, $max),
            'truncated' => count($rows) >= $max,
        ];
    }
}
