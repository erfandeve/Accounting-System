<?php

namespace App\Modules\Shared\Support;

/**
 * انواع پایه محصولات و فرمول محاسبه‌ی هر ریزمعامله (بخش ۶ اسپک).
 * سمت سرور، امبلغ و مقدار همیشه دوباره محاسبه می‌شوند (به مقدار کلاینت اعتماد نمی‌کنیم).
 */
class ProductType
{
    public const MODE_RECEIVE = 'دریافت';
    public const MODE_PAY = 'پرداخت';
    public const MODE_BUY = 'خرید';
    public const MODE_SELL = 'فروش';

    public const ALL_MODES = [self::MODE_RECEIVE, self::MODE_PAY, self::MODE_BUY, self::MODE_SELL];

    /** واحد سنجش هر نوع پایه: weight | count | amount */
    public const BASE_TYPES = [
        'new_gold'     => ['label' => 'طلای نو',      'measure' => 'weight', 'is_cash' => false],
        'misc_gold'    => ['label' => 'طلای متفرقه',  'measure' => 'weight', 'is_cash' => false],
        'used_gold'    => ['label' => 'طلای مستعمل',  'measure' => 'weight', 'is_cash' => false],
        'broken_gold'  => ['label' => 'طلای شکسته',   'measure' => 'weight', 'is_cash' => false],
        'repair_gold'  => ['label' => 'تعمیرات',      'measure' => 'weight', 'is_cash' => false],
        'parsian'      => ['label' => 'پارسیان',      'measure' => 'weight', 'is_cash' => false],
        'bullion'      => ['label' => 'شمش',          'measure' => 'weight', 'is_cash' => false],
        'melted_gold'  => ['label' => 'طلای آبشده',   'measure' => 'weight', 'is_cash' => false],
        'coin'         => ['label' => 'سکه',          'measure' => 'count',  'is_cash' => false],
        'currency'     => ['label' => 'ارز',          'measure' => 'amount', 'is_cash' => false],
        'new_silver'   => ['label' => 'نقره نو',      'measure' => 'weight', 'is_cash' => false],
        'used_silver'  => ['label' => 'نقره مستعمل',  'measure' => 'weight', 'is_cash' => false],
        'silver_shot'  => ['label' => 'ساچمه نقره',   'measure' => 'weight', 'is_cash' => false],
        'saffron'      => ['label' => 'زعفران',       'measure' => 'weight', 'is_cash' => false],
        'cash'         => ['label' => 'پول نقد',      'measure' => 'amount', 'is_cash' => true],
    ];

    /** انواع پایه‌ی «طلا» که فرمول ویژه‌ی مالیات را دارند */
    public const GOLD_BASE_TYPES = ['new_gold', 'misc_gold', 'used_gold', 'broken_gold', 'repair_gold', 'parsian', 'bullion', 'melted_gold'];

    /** درصد مالیات بر ارزش افزوده */
    public const VAT_RATE = 10;

    /** حالت‌های ورود اجرت/سود — پیش‌فرض درصدی است */
    public const MODE_PERCENT = 'percent';
    public const MODE_RIAL = 'rial';

    public static function isGold(?string $baseType): bool
    {
        return in_array($baseType, self::GOLD_BASE_TYPES, true);
    }

    /**
     * فرمول طلا:
     *   ارزش طلا   = قیمت پایه × وزن
     *   سود        = ارزش طلا × درصد سود
     *   مالیات     = (اجرت + سود) × ۹٪
     *   قیمت نهایی = ارزش طلا + مالیات
     * (اجرت و سود فقط مبنای مالیات‌اند و جداگانه اضافه نمی‌شوند)
     *
     * @return array{goldValue:float, profit:float, taxable:float, tax:float, total:float}
     */
    public static function goldBreakdown(array $v): array
    {
        return self::goldFormula(self::n($v, 'basePrice'), $v);
    }

    /**
     * فرمولِ جدیدِ طلایی — همه‌چیز «هرگرم» است و در پایان × وزن می‌شود:
     *   A = پایه + اجرت (٪ از پایه یا ریالی) ؛ B = A + سود (٪ از A یا ریالی)
     *   مالیات = (B − پایه) × ۹٪ ؛ هرگرم = B + مالیات ؛ نهایی = هرگرم × وزن
     */
    public static function goldFormula(float $basePerGram, array $v): array
    {
        $P = $basePerGram;
        $wage = self::dualValue($v['wage'] ?? null, $v['wageMode'] ?? null, $P);
        $afterWage = $P + $wage;
        // سازگاری با رکوردهای قدیمی که کلید profitPercent داشتند
        $rawProfit = (isset($v['profit']) && $v['profit'] !== '') ? $v['profit'] : ($v['profitPercent'] ?? null);
        $profit = self::dualValue($rawProfit, $v['profitMode'] ?? null, $afterWage);
        $afterProfit = $afterWage + $profit;
        $diff = $afterProfit - $P;
        $tax = $diff * (self::VAT_RATE / 100);
        $perGram = $afterProfit + $tax;
        $weight = self::n($v, 'weight');

        return [
            'basePrice' => $P,
            'wageAmt' => $wage,
            'afterWage' => $afterWage,
            'profitAmt' => $profit,
            'afterProfit' => $afterProfit,
            'tax' => $tax,
            'perGram' => $perGram,
            // برای سازگاری
            'goldValue' => $P * $weight,
            'wage' => $wage,
            'profit' => $profit,
            'taxable' => $diff,
            'total' => $perGram * $weight,
        ];
    }

    /** وزن با اجرت — فقط اجرتِ درصدی (اجرتِ ریالی در جابه‌جاییِ کالا معنا ندارد) */
    public static function withWage(float $weight, array $v): float
    {
        $mode = $v['wageMode'] ?? self::MODE_PERCENT;
        $wage = isset($v['wage']) && is_numeric($v['wage']) ? (float) $v['wage'] : 0.0;
        if ($mode !== self::MODE_PERCENT || $wage === 0.0) {
            return $weight;
        }

        return $weight * (1 + $wage / 100);
    }

    /**
     * مقدار ریالیِ یک فیلد دوحالته (اجرت/سود).
     * پیش‌فرض «درصد» است؛ درصدی از ارزش طلا حساب می‌شود.
     */
    private static function dualValue(mixed $raw, ?string $mode, float $base): float
    {
        $num = is_numeric($raw) ? (float) $raw : 0.0;

        return ($mode ?? self::MODE_PERCENT) === self::MODE_PERCENT
            ? $base * ($num / 100)
            : $num;
    }

    private static function n(array $v, string $k): float
    {
        return isset($v[$k]) && is_numeric($v[$k]) ? (float) $v[$k] : 0.0;
    }

    public static function isCash(?string $baseType): bool
    {
        return (bool) (self::BASE_TYPES[$baseType]['is_cash'] ?? false);
    }

    public static function measure(?string $baseType): string
    {
        return self::BASE_TYPES[$baseType]['measure'] ?? 'amount';
    }

    /**
     * محاسبه‌ی ['amount' => ارزش پولی (خرید/فروش)، 'quantity' => جابه‌جایی موجودی].
     */
    public static function compute(?string $baseType, string $mode, array $v): array
    {
        $amount = 0.0;
        $quantity = 0.0;

        // محصولِ «ریالی» (پول نقد) در دریافت/پرداخت: مقدار = همان مبلغِ ریالی
        if (self::isCash($baseType)) {
            return ['amount' => 0.0, 'quantity' => self::n($v, 'amount')];
        }

        // شمش (طلایی): تبدیل عیاری قیمت = قیمت واحد × ۹۹۵ ÷ ۷۵۰
        //   ارزش = وزن × تبدیل | مالیات = (اجرت + سود) × ۹٪ | نهایی = ارزش + مالیات
        // (قبل از بررسیِ طلا، چون شمش هم جزو GOLD_BASE_TYPES است)
        // شمش «طلایی»: فرمولِ طلا روی پایه‌ی «تبدیل عیاری قیمت» (= قیمت واحد × ۹۹۵ ÷ ۷۵۰) — با اجرت/سود/مالیات.
        if ($baseType === 'bullion' && in_array($mode, [self::MODE_BUY, self::MODE_SELL], true)) {
            $converted = (self::n($v, 'unitPrice') * 995) / 750;
            $b = self::goldFormula($converted, $v);

            return ['amount' => $b['total'], 'quantity' => self::n($v, 'weight')];
        }

        // فروش طلا: فرمول ویژه با مالیات ۹٪ (مبنای مالیات = اجرت + سود)
        if (self::isGold($baseType) && $mode === self::MODE_SELL) {
            $b = self::goldBreakdown($v);

            return ['amount' => $b['total'], 'quantity' => self::n($v, 'weight')];
        }

        // خرید طلا: فقط قیمت‌پایه × وزن — بدون اجرت، سود و مالیات
        if (self::isGold($baseType) && $mode === self::MODE_BUY) {
            return [
                'amount' => self::n($v, 'basePrice') * self::n($v, 'weight'),
                'quantity' => self::n($v, 'weight'),
            ];
        }

        switch ($baseType) {
            case 'new_gold':
                // دریافت/پرداختِ بازار: جابه‌جاییِ کالا، با اجرت.
                // اجرت روی خودِ وزن می‌نشیند: ۵ گرمِ نو با اجرتِ ۷٪ یعنی ۵٫۳۵ گرم
                // طلا در حسابِ همکار و در موجودی. اجرتِ ریالی در این حالت معنا
                // ندارد (قیمتی در کار نیست) و نادیده گرفته می‌شود.
                if ($mode === self::MODE_RECEIVE || $mode === self::MODE_PAY) {
                    $quantity = self::withWage(self::n($v, 'weight'), $v);
                } elseif ($mode === self::MODE_SELL) {
                    // ((فروش تابلو + درصد اجرت) + درصد سود) × وزن + مالیات
                    $perGram = self::n($v, 'sellBoard') * (1 + (self::n($v, 'ojrat') + self::n($v, 'sood')) / 100);
                    $amount = $perGram * self::n($v, 'weight') + self::n($v, 'tax');
                    $quantity = self::n($v, 'weight');
                }
                break;

            case 'misc_gold':
                $quantity = self::n($v, 'weight');
                if ($mode === self::MODE_BUY) {
                    $amount = self::n($v, 'buyBoard') * self::n($v, 'weight');
                } elseif ($mode === self::MODE_SELL) {
                    $amount = self::n($v, 'sellBoard') * self::n($v, 'weight');
                }
                break;

            case 'broken_gold':
            case 'repair_gold':
            case 'used_gold':
                $quantity = self::n($v, 'weight');
                if ($mode === self::MODE_SELL) {
                    // (فروش تابلو + درصد سود) × وزن + مالیات
                    $perGram = self::n($v, 'sellBoard') * (1 + self::n($v, 'sood') / 100);
                    $amount = $perGram * self::n($v, 'weight') + self::n($v, 'tax');
                }
                break;

            case 'parsian':
                $quantity = self::n($v, 'weight');
                if ($mode === self::MODE_BUY) {
                    $amount = self::n($v, 'buyBoard') * self::n($v, 'weight');
                } elseif ($mode === self::MODE_SELL) {
                    $perGram = self::n($v, 'sellBoard') * (1 + self::n($v, 'sood') / 100);
                    $amount = $perGram * self::n($v, 'weight');
                }
                break;

            case 'bullion':
                // شمش: تبدیل عیاری قیمت = قیمت واحد × ۹۹۵ ÷ ۷۵۰ ؛ قیمت نهایی = وزن × آن
                $quantity = self::n($v, 'weight');
                if ($mode === self::MODE_BUY || $mode === self::MODE_SELL) {
                    $converted = (self::n($v, 'unitPrice') * 995) / 750;
                    $amount = $converted * self::n($v, 'weight');
                }
                break;

            case 'melted_gold':
                $quantity = self::n($v, 'weight');
                if ($mode === self::MODE_BUY) {
                    $amount = self::n($v, 'buyRate') * self::n($v, 'weight');
                } elseif ($mode === self::MODE_SELL) {
                    $amount = self::n($v, 'sellRate') * self::n($v, 'weight');
                }
                break;

            case 'coin':
                $quantity = self::n($v, 'count');
                if ($mode === self::MODE_BUY) {
                    $amount = self::n($v, 'buyPrice') * self::n($v, 'count');
                } elseif ($mode === self::MODE_SELL) {
                    $amount = self::n($v, 'sellPrice') * self::n($v, 'count');
                }
                break;

            case 'currency':
                $quantity = self::n($v, 'amount');
                if ($mode === self::MODE_BUY) {
                    $amount = self::n($v, 'buyPrice') * self::n($v, 'amount');
                } elseif ($mode === self::MODE_SELL) {
                    $amount = self::n($v, 'sellPrice') * self::n($v, 'amount');
                }
                break;

            case 'new_silver':
                $quantity = self::n($v, 'weight');
                if ($mode === self::MODE_SELL) {
                    // (قیمت فروش + درصد اجرت) × وزن
                    $perGram = self::n($v, 'sellPrice') * (1 + self::n($v, 'ojrat') / 100);
                    $amount = $perGram * self::n($v, 'weight');
                }
                break;

            case 'used_silver':
            case 'silver_shot':
                $quantity = self::n($v, 'weight');
                if ($mode === self::MODE_BUY) {
                    $amount = self::n($v, 'buyPrice') * self::n($v, 'weight');
                } elseif ($mode === self::MODE_SELL) {
                    $amount = self::n($v, 'sellPrice') * self::n($v, 'weight');
                }
                break;

            case 'saffron':
                $quantity = self::n($v, 'weight');
                if ($mode === self::MODE_BUY) {
                    $amount = self::n($v, 'weight') * self::n($v, 'buyPrice');
                } elseif ($mode === self::MODE_SELL) {
                    $amount = self::n($v, 'weight') * self::n($v, 'sellPrice');
                }
                break;
        }

        return ['amount' => $amount, 'quantity' => $quantity];
    }
}
