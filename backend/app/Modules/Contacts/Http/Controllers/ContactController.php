<?php
namespace App\Modules\Contacts\Http\Controllers;
use App\Http\Controllers\Controller;
use App\Modules\Contacts\Models\Contact;
use App\Modules\Contacts\Support\ContactKeys;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
class ContactController extends Controller {
    public function index(Request $r)
    {
        $q = Contact::query();
        // مخاطبین داشبورد و بازار کاملاً جدا هستند
        if ($r->filled('scope')) {
            $q->where('scope', $r->query('scope'));
        }

        $rows = $q->orderByDesc('id')->get();

        // «آخرین خبر از این نفر»: یا تازه ثبت شده، یا تازه برایش تراکنشی خورده.
        // فهرست با همین مرتب می‌شود، وگرنه مخاطبی که هر روز با او کار می‌کنیم ته
        // فهرست می‌ماند چون سالِ پیش ثبت شده است.
        // هم تاریخِ خودِ سند و هم لحظه‌ی ثبتش شمرده می‌شود: سندی که برای دو ماهِ
        // پیش ثبت می‌شود هم یعنی «همین الان با این نفر کار کردیم»، پس باید بیاید بالا.
        $last = fn (string $table) => DB::table($table)
            ->selectRaw('contact_id, max(greatest(coalesce(date, created_at), coalesce(created_at, date))) as at')
            ->whereNotNull('contact_id')
            ->groupBy('contact_id')
            ->pluck('at', 'contact_id');
        $tx = $last('transactions');
        $st = $last('settlements');
        // سرمایه‌گذاریِ پیشین ریزمعامله‌ی حساب نمی‌سازد، پس خودِ عملیات هم شمرده
        // می‌شود. فقط لحظه‌ی ثبت — updated_at با هر همگام‌سازیِ سیستمی عوض می‌شود.
        $iv = DB::table('investment_ops')
            ->selectRaw('contact_id, max(created_at) as at')
            ->whereNotNull('contact_id')
            ->groupBy('contact_id')
            ->pluck('at', 'contact_id');

        $at = fn (array $map, int $id) => ($v = $map[$id] ?? null) ? Carbon::parse($v)->toISOString() : null;

        return $rows->map(function (Contact $c) use ($tx, $st, $iv, $at) {
            $times = array_filter([
                optional($c->created_at)->toISOString(),
                $at($tx->all(), $c->id),
                $at($st->all(), $c->id),
                $at($iv->all(), $c->id),
            ]);
            $c->setAttribute('last_activity', $times ? max($times) : null);

            return $c;
        });
    }
    /**
     * شماره‌ی تکراری جلوی ثبت را نمی‌گیرد — دو نفر می‌توانند یک شماره داشته باشند
     * (شماره‌ی خانه، شماره‌ی همراهِ یکی از بستگان). فقط هشدار داده می‌شود.
     */
    private function phoneWarning(?string $phone, ?int $exceptId = null): ?string
    {
        $phone = self::normalizePhone($phone);
        if ($phone === null) {
            return null;
        }
        $dup = Contact::whereRaw("REPLACE(REPLACE(phone,' ',''),'-','') = ?", [$phone])
            ->when($exceptId, fn ($q) => $q->where('id', '!=', $exceptId))
            ->first();

        return $dup ? "این شماره قبلاً برای «{$dup->name}» ثبت شده است." : null;
    }

    /**
     * کد ملیِ تکراری هم اجازه ندارد — دو مخاطب با یک کد ملی یعنی یک نفر که دوبار
     * ثبت شده و حسابش بینِ دو کارت تقسیم می‌شود.
     */
    private function assertNationalIdFree(?string $nationalId, ?int $exceptId = null): void
    {
        // همان پاک‌سازیِ شماره: ارقامِ فارسی/عربی، فاصله و خط‌تیره
        $nid = self::normalizePhone($nationalId);
        if ($nid === null) {
            return;
        }
        $dup = Contact::whereRaw("REPLACE(REPLACE(national_id,' ',''),'-','') = ?", [$nid])
            ->when($exceptId, fn ($q) => $q->where('id', '!=', $exceptId))
            ->first();
        if ($dup) {
            throw ValidationException::withMessages([
                'national_id' => "این کد ملی قبلاً برای «{$dup->name}» ثبت شده است.",
            ]);
        }
    }

    /**
     * نامِ تکراری در همان بخش (مشتری‌ها یا بازار/پرسنل) فقط هشدار دارد: هم‌نامی
     * واقعاً پیش می‌آید و نباید جلوی ثبت را بگیرد. آنچه اجازه ندارد کد ملی است،
     * چون واقعاً یکتاست.
     *
     * «علی  رضایی» و «علي رضائی» یک نام‌اند: فاصله‌های اضافی یکی می‌شود و حرف‌های
     * هم‌آوا (ی/ي، ک/ك، ه/ة و الف‌ها) یک‌شکل می‌شوند؛ وگرنه یک نفر با دو املا دو
     * بار ثبت می‌شد و حسابش دو تکه می‌ماند.
     */
    private function nameWarning(?string $name, string $scope, ?int $exceptId = null): ?string
    {
        $key = self::nameKey($name);
        if ($key === '') {
            return null;
        }
        $dup = Contact::where('scope', $scope)
            ->when($exceptId, fn ($q) => $q->where('id', '!=', $exceptId))
            ->get()
            ->first(fn (Contact $c) => self::nameKey($c->name) === $key);

        return $dup
            ? "مخاطبِ دیگری با همین نام ثبت شده است: «{$dup->name}»"
                .($dup->phone ? ' — '.$dup->phone : '').'. برای تفکیک، نام را کامل‌تر بنویسید.'
            : null;
    }

    /** شکلِ یکسان‌شده‌ی یک نام، برای مقایسه */
    private static function nameKey(?string $name): string
    {
        return ContactKeys::name($name);
    }

    /** ارقامِ فارسی/عربی → انگلیسی، حذفِ فاصله و خط‌تیره، تا «۰۹۱۲ ۱۲۳» و «09121-23» یکی شمرده شوند. */
    private static function normalizePhone(?string $phone): ?string
    {
        return ContactKeys::phone($phone);
    }

    public function store(Request $r) {
        $data = $r->validate([
            'name' => ['required','string','max:255'],
            'phone' => ['nullable','string','max:32'],
            'national_id' => ['nullable','string','max:32'],
            'scope' => ['nullable','in:dashboard,market'],
            // پرسنل = مخاطبِ بازار با این نشانه (دفترش مثلِ همکار است)
            'is_staff' => ['nullable','boolean'],
            'partner_accounts' => ['nullable','array'],
        ]);
        $data['scope'] = $data['scope'] ?? 'dashboard';
        if (! empty($data['is_staff'])) {
            $data['scope'] = 'market';
        }
        $data['phone'] = self::normalizePhone($data['phone'] ?? null);
        // فقط کد ملی جلوی ثبت را می‌گیرد؛ شماره و نام هشدارند
        $this->assertNationalIdFree($data['national_id'] ?? null);
        $warnings = array_values(array_filter([
            $this->phoneWarning($data['phone']),
            $this->nameWarning($data['name'], $data['scope']),
        ]));

        $contact = Contact::create($data);

        return response()->json($contact->toArray() + ['warnings' => $warnings], 201);
    }
    public function update(Request $r, Contact $contact) {
        $data = $r->validate([
            'name' => ['sometimes','string','max:255'],
            'phone' => ['nullable','string','max:32'],
            'national_id' => ['nullable','string','max:32'],
            'partner_accounts' => ['nullable','array'],
        ]);
        $warnings = [];
        if (array_key_exists('phone', $data)) {
            $data['phone'] = self::normalizePhone($data['phone']);
            $warnings[] = $this->phoneWarning($data['phone'], $contact->id);
        }
        if (array_key_exists('national_id', $data)) {
            $this->assertNationalIdFree($data['national_id'], $contact->id);
        }
        if (array_key_exists('name', $data)) {
            $warnings[] = $this->nameWarning($data['name'], $contact->scope ?? 'dashboard', $contact->id);
        }
        $contact->update($data);

        return response()->json($contact->toArray() + ['warnings' => array_values(array_filter($warnings))]);
    }
    public function destroy(Contact $contact) { $contact->delete(); return response()->noContent(); }
}
