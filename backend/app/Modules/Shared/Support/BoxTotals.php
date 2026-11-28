<?php

namespace App\Modules\Shared\Support;

/**
 * جمعِ ورود و خروجِ پول به تفکیکِ «صندوق» — واحدی که ماژول‌ها با آن به خزانه
 * گزارش می‌دهند، بدونِ اینکه لازم باشد ساختارِ داخلیِ همدیگر را بشناسند.
 *
 * پیش از این هر ماژول فهرستی از تک‌تکِ جابه‌جایی‌ها می‌داد؛ با ۳۰۰ فیش در روز آن
 * فهرست سالی صدها هزار عضو می‌شد و همه‌اش به رم می‌آمد. حالا هر ماژول خودش جمع
 * می‌زند (ترجیحاً در SQL) و فقط چند عدد برمی‌گرداند — یکی برای صندوقِ نقد و یکی
 * برای هر حسابِ بانکی. مصرفِ حافظه دیگر با تعدادِ فیش‌ها رشد نمی‌کند.
 */
final class BoxTotals
{
    public const CASH = 'cash';

    /** @var array<int|string, float> صندوق => جمعِ خالص */
    private array $totals = [];

    /** @param iterable<array{0: int|string|null, 1: float|int|string}> $pairs */
    public static function from(iterable $pairs): self
    {
        $totals = new self;
        foreach ($pairs as [$box, $delta]) {
            $totals->add($box, (float) $delta);
        }

        return $totals;
    }

    /** شناسه‌ی خالی یعنی پول در صندوقِ نقد نشسته است. */
    public function add(int|string|null $box, float $delta): self
    {
        $box = $box ?: self::CASH;
        $this->totals[$box] = ($this->totals[$box] ?? 0.0) + $delta;

        return $this;
    }

    public function merge(self $other): self
    {
        foreach ($other->all() as $box => $delta) {
            $this->add($box, $delta);
        }

        return $this;
    }

    /** @return array<int|string, float> */
    public function all(): array
    {
        return $this->totals;
    }

    public function get(int|string $box): float
    {
        return $this->totals[$box] ?? 0.0;
    }
}
