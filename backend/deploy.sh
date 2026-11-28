#!/usr/bin/env bash
#
# استقرار روی سرور — بعد از هر بار گرفتنِ کدِ جدید این را اجرا کنید.
#
# نکته‌ی مهم: با config:cache دیگر تابعِ env() بیرون از پوشه‌ی config کار نمی‌کند.
# هر تنظیمِ جدیدی که از .env می‌آید باید اول در config/goldshop.php تعریف شود.
#
set -euo pipefail
cd "$(dirname "$0")"

echo "▸ نصبِ وابستگی‌ها (بهینه، بدونِ بسته‌های توسعه)"
composer install --no-dev --optimize-autoloader --classmap-authoritative --no-interaction

echo "▸ مهاجرت‌های دیتابیس"
php artisan migrate --force

echo "▸ پاک‌کردنِ کشِ قبلی"
php artisan config:clear
php artisan route:clear
php artisan event:clear
php artisan view:clear

echo "▸ ساختنِ کشِ تازه"
php artisan config:cache
php artisan route:cache
php artisan event:cache

echo "▸ راه‌اندازیِ دوباره‌ی کارگرها (اگر صف فعال است)"
php artisan queue:restart || true

echo
echo "✅ استقرار تمام شد."
echo
echo "یادآوری‌های یک‌باره روی سرورِ تازه:"
echo "  • در php.ini:  opcache.enable=1  opcache.jit=tracing  opcache.jit_buffer_size=64M"
echo "                 memory_limit=256M   post_max_size=16M   upload_max_filesize=16M"
echo "  • php-fpm باشد، نه «php artisan serve» — serve تک‌کاره است و درخواست‌ها صف می‌شوند."
echo "  • در crontab:  * * * * * cd $(pwd) && php artisan schedule:run >> /dev/null 2>&1"
echo "  • APP_URL باید همان آدرسی باشد که کاربر با آن به پنل می‌رسد —"
echo "    نشانیِ عکس‌ها از رویش ساخته و در ردیف‌ها ذخیره می‌شود."
echo "  • ATTACHMENTS_DISK=s3 و مقادیر AWS_* را پر کنید (docs/فضای-ابری.md)."
echo "  • یک بار: php artisan attachments:import-inline"
echo "  • بکاپ دیگر فقط دامپِ دیتابیس نیست؛ باکتِ عکس‌ها هم باید بکاپ شود."
echo "  • CACHE_STORE=redis روی سرور بهتر از database است."
