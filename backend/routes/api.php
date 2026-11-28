<?php

/*
 | ریشه‌ی مسیرهای API
 |
 | اینجا هیچ مسیری تعریف نمی‌شود؛ هر ماژول مسیرهای خودش را در
 | app/Modules/<ماژول>/routes.php نگه می‌دارد و این فایل فقط آن‌ها را
 | بارگذاری می‌کند. برای افزودن یک دامنه‌ی جدید کافی است پوشه‌اش را
 | با یک routes.php بسازید — این فایل دست نمی‌خورد.
 */

foreach (glob(app_path('Modules/*/routes.php')) as $moduleRoutes) {
    require $moduleRoutes;
}
