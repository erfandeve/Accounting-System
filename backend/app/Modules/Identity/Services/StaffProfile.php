<?php

namespace App\Modules\Identity\Services;

use App\Modules\Contacts\Models\Contact;
use App\Modules\Contacts\Support\ContactKeys;
use App\Modules\Identity\Models\User;

/**
 * کاربرِ پنل و «پرسنل» یک نفرند.
 *
 * تا پیش از این دو فهرستِ جدا بودند: کسی که در «مدیریت پرسنل» ثبت می‌شد فقط یک
 * حسابِ ورود داشت و هیچ کارتی در صفحه‌ی «پرسنل» نداشت — برای همین در فهرستِ
 * «این حساب مالِ کیست؟» هم پیدایش نمی‌شد و فقط همکارها دیده می‌شدند.
 *
 * حالا با ساخت یا ویرایشِ هر کاربر، کارتِ پرسنلی‌اش هم ساخته/به‌روز می‌شود.
 * مطابقت با همان قاعده‌ای است که مخاطبِ تکراری را تشخیص می‌دهد: اول شماره،
 * بعد نام. اگر آن شماره پیشتر برای یک مشتریِ عادی ثبت شده باشد، کارتِ پرسنل
 * بدونِ شماره ساخته می‌شود تا یک شماره برای دو نفر ثبت نشود.
 */
class StaffProfile
{
    public static function sync(User $user): ?Contact
    {
        $name = trim((string) $user->name);
        if ($name === '') {
            return null;
        }
        $phone = ContactKeys::phone($user->phone);

        $contact = self::findMarketContact($name, $phone);
        if ($contact) {
            // کارتی که از قبل هست فقط نشانِ پرسنل می‌گیرد؛ به دفتر و نامش دست نمی‌زنیم
            if (! $contact->is_staff) {
                $contact->forceFill(['is_staff' => true])->save();
            }

            return $contact;
        }

        return Contact::create([
            'name' => $name,
            // شماره‌ای که مالِ یک مخاطبِ دیگر است اینجا تکرار نمی‌شود
            'phone' => $phone && self::phoneTaken($phone) ? null : $phone,
            'scope' => 'market',
            'is_staff' => true,
        ]);
    }

    /** کارتِ همین نفر در بازار/پرسنل: اول با شماره، بعد با نام */
    private static function findMarketContact(string $name, ?string $phone): ?Contact
    {
        $market = Contact::where('scope', 'market')->get();

        if ($phone) {
            $byPhone = $market->first(fn (Contact $c) => ContactKeys::phone($c->phone) === $phone);
            if ($byPhone) {
                return $byPhone;
            }
        }

        $key = ContactKeys::name($name);

        return $market->first(fn (Contact $c) => ContactKeys::name($c->name) === $key);
    }

    private static function phoneTaken(string $phone): bool
    {
        return Contact::all()->contains(fn (Contact $c) => ContactKeys::phone($c->phone) === $phone);
    }
}
