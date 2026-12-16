# AGENTS.md — سند مادر توسعه جامان (Jaman)
نسخه ۵.۲ | معماری مصوب و نقشه توسعه | وضعیت فعلی در README.md ثبت شده است.

## ۰. مرحله صفر و تکمیل زیرساخت
- از Solution و workspace موجود ادامه بده و فایل‌ها و تصاویر کاربر را حفظ کن.
- ابزارها شامل .NET 10 SDK، SQL Server، Node.js 22، npm، Android SDK و JDK هستند. ساخت محلی iOS به macOS و Xcode نیاز دارد.
- سه وب Next.js و سه اپ React Native مستقل با کد مشترک Android و iOS برای هر نقش نگهداری شوند.
- migrationهای EF Core، health، OpenAPI، CI و زیرساخت Redis و ذخیره‌سازی را مرحله‌ای تکمیل کن. نخستین مدیر فقط با فرمان امن یک‌بارمصرف و بدون رمز پیش‌فرض ساخته شود.
- راه‌اندازی طبق README و ثبت نتایج واقعی هر تست الزامی است.
- معیار خروج مرحله صفر اجرای سه وب و API، اتصال واقعی به SQL Server، سلامت سرویس‌ها و ساخت آزمایشی هر سه نقش روی Android و iOS است.
- سپس توسعه مرحله‌ای بخش ۱۴ را آغاز کن. هیچ اتصال پرداخت واقعی، انتشار عمومی یا استفاده از داده شخصی واقعی در مرحله صفر مجاز نیست.

## ۱. دستور اصلی به Codex
نام رسمی فارسی جامان و شناسه پروژه Jaman است. سه نقش مسافر، مالک و مدیر هرکدام وب مستقل و اپ React Native برای Android و iOS دارند. نام نمایشی پیش‌فرض جامان باشد؛ لوگو، دامنه، شناسه بسته اندروید و اطلاعات حقوقی از تنظیمات مرکزی تأمین شوند. برند دیگری اختراع نکن. هر مرحله را با migration، تست، مستندات و گزارش تغییرات تحویل بده. در صورت ابهام مالی، حقوقی، امنیتی یا تغییر مخرب توقف و تأیید بگیر. هیچ داده ساختگی را به عنوان داده واقعی، هیچ دکمه نمایشی را به عنوان قابلیت عملیاتی و هیچ تست اجرا نشده را به عنوان موفق گزارش نکن.

## ۲. محصول و معیار موفقیت
بازار دوطرفه رزرو ویلا، خانه، اقامتگاه بوم‌گردی و سایر انواع مجاز در ایران. مسافر جستجو، مقایسه، رزرو، پرداخت، پیگیری و ثبت نظر انجام می‌دهد؛ مالک اقامتگاه، قیمت، ظرفیت، درخواست‌ها و تسویه را مدیریت می‌کند؛ مدیر بر اعتماد، محتوا، مالی، پشتیبانی و عملیات نظارت می‌کند. مدل درآمد پیشنهادی: کمیسیون قابل نسخه‌بندی به تفکیک قرارداد؛ نرخ و مالیات نیازمند تأیید تجاری و حقوقی. شاخص‌ها: نرخ تبدیل جستجو به رزرو پرداخت‌شده، نرخ لغو، زمان پاسخ مالک، نرخ موفقیت پرداخت، اختلاف مالی، زمان حل تیکت، نرخ اشغال و رضایت. تعریف مخرج، بازه زمانی و منبع هر شاخص در کاتالوگ داده ثبت شود.

## ۳. طراحی و منابع مرجع
۵۰ تصویر در پوشه‌های App و Web مربوط به User، Owner و Manager در Documentation موجود است. پیش از طراحی، آن‌ها را با مسیرهای بخش ۱۶ تطبیق بده و طرح‌های باقی‌مانده را تکمیل کن. خودت design/tokens.json، design/manifest.json، wireframeهای SVG و مستندات کامپوننت‌ها را ایجاد کن. از کد واقعی برای پیش‌نمایش و screenshot استفاده کن. Figma فقط در صورت دسترسی واقعی به ابزار ایجاد فایل بومی، اختیاری است؛ نبود آن مانع توسعه نیست. هیچ لینک یا فایل Figma جعلی تولید نکن.

### سیستم طراحی
- زبان فارسی، `dir=rtl`، فونت Vazirmatn با مجوز و fallback؛ متن مختلط شماره/ایمیل با جهت LTR ایزوله شود.
- رنگ‌های پایه: forest `#064E3B`، teal `#0D9488`، background `#F7F8F5`، سطح سفید؛ رنگ متن و وضعیت‌ها با آزمون کنتراست WCAG AA. رنگ تنها نشانه وضعیت نباشد.
- شبکه فاصله پیشنهادی 4/8/12/16/24/32؛ گوشه کارت 12–16؛ دکمه‌ها و اهداف لمسی حداقل 48dp اندروید. وب از عرض 360 تا 1440 و بالاتر؛ جدول در موبایل به کارت یا اسکرول کنترل‌شده تبدیل شود.
- پنل مالک و مدیر: سایدبار راست سبز جنگلی، هدر طبیعت، کارت روشن، فیلتر، جدول، صفحه‌بندی؛ مسافر: هدر جستجو، کارت اقامتگاه، گالری، نقشه و CTA رزرو. موبایل: React Native CLI، ناوبری پایین متناسب نقش، bottom sheet فیلتر، back navigation و مدیریت keyboard/insets.
- کامپوننت‌ها: Button, Input, OTP, DateRangePicker, PropertyCard, PriceBreakdown, StatusChip, DataTable, Pagination, Modal, Toast, Skeleton, EmptyState, ErrorState, FileUploader, Map, Calendar, AuditTimeline, ConfirmDialog.
- همه صفحات: loading، empty، error، forbidden، success، offline، retry؛ عملیات غیرقابل برگشت تأیید صریح و دلیل؛ فوکوس و screen reader؛ تصاویر دارای alt. تاریخ شمسی در UI، تاریخ میلادی استاندارد در API؛ اعداد و واحد پول روشن. عکس نمونه و اعداد داشبورد تصویر، داده واقعی نیستند.

## ۴. معماری مصوب (ADR-001)
سه وب مستقل Next.js و TypeScript با SSR برای صفحات عمومی و noindex برای پنل‌ها. سه اپ React Native CLI و TypeScript. بک‌اند یکپارچه ماژولار ASP.NET Core Web API با Clean Architecture و CQRS. SQL Server مرجع داده و ظرفیت است. EF Core برای دسترسی داده و migration، Redis برای کش و صف، S3-compatible برای فایل و OpenAPI برای قراردادها در نظر گرفته شده‌اند. API روی IIS با ASP.NET Core Module V2 میزبانی می‌شود. نشست و audience مدیر مستقل است.

```text
  API/Jaman.sln
  API/src/{Jaman.Api,Jaman.Application,Jaman.Domain,Jaman.Infrastructure}/
  jaman/{guest-web,host-web,admin-web}/
  Mobile/{guest,host,admin}/
  Documentation/
  package.json
  package-lock.json
  README.md
```
Domain مستقل است. Application به Domain وابسته است و Command و Query با Handler جداگانه دارد. Infrastructure قراردادهای Application را با EF Core و SQL Server پیاده می‌کند. Api محل ثبت وابستگی‌ها و نگاشت HTTP به Handlerها است. مرز تراکنش در Command Handler تعیین می‌شود. رخدادهای پایدار با transactional outbox؛ مصرف‌کننده idempotent، retry با backoff و dead-letter queue. فایل‌ها با URL امضاشده کوتاه‌عمر و ACL؛ CDN فقط برای رسانه عمومی.

## ۵. مدل داده و قواعد پایگاه داده
UUID برای شناسه عمومی، foreign key، created_at/updated_at، index متناسب query؛ soft delete فقط در موارد مجاز، ledger و audit حذف یا overwrite نشوند. زمان رویداد UTC، تاریخ شب اقامت `DATE` بر اساس Asia/Tehran؛ بازه ورود شامل و خروج غیرشامل. مبلغ integer bigint ریال IRR؛ تومان = ریال/۱۰ با سیاست گرد کردن صریح و بدون float. API مبلغ بزرگ را رشته عددی ارسال کند.

| موجودیت | فیلدهای کلیدی و قید |
|---|---|
| users, identities, sessions | phone_normalized unique، status، verified_at، session_hash، expires_at |
| roles, permissions, role_assignments | scope، user_id، permission، unique assignment |
| hosts, host_members, bank_accounts | owner_id، verification_status، masked account، approval |
| properties, units, amenities, media | host_id، location_id، capacity، publication_status، version، sort_order |
| locations | province، city، coordinates، slug؛ مختصات دقیق خصوصی |
| inventory_nights | unit_id، stay_date، price_irr، state، hold_id؛ unique(unit_id,stay_date) برای واحد انحصاری |
| quotes, holds | guest_id، price_snapshot، expires_at، policy_version |
| bookings, booking_nights | guest_id، unit_id، checkin، checkout، state، quote_id، unique reference |
| payment_attempts, provider_events | booking_id، idempotency_key، provider_ref unique، amount، status |
| ledger_accounts, ledger_transactions, ledger_entries | currency، debit/credit، reference unique؛ جمع بدهکار و بستانکار برابر |
| refunds, payouts, reconciliation_runs | amount، status، approval، provider_ref، discrepancy |
| reviews, favorites, conversations, messages | booking_id، author_id، moderation، ownership؛ یک نظر معتبر برای هر رزرو/نقش |
| verification_cases, documents | subject، status، encrypted metadata، object_key، reviewer، retention_until |
| tickets, disputes, ticket_events | assignee، priority، SLA، state، evidence |
| campaigns, coupons, redemptions | validity، limits، budget، eligibility؛ شمارش اتمیک |
| notifications, preferences, outbox | channel، template_version، dedupe_key، delivery_status |
| audit_events, feature_flags, settings | actor، action، resource، reason، request_id، version |

## ۶. گردش رزرو و مالی
مالک می‌تواند چندین اقامتگاه مستقل داشته باشد. رزرو یک مسافر در چند اقامتگاه طی تاریخ‌های یکسان مجاز است. کنترل تداخل در سطح واحد قابل رزرو و هر شب انجام شود. روز خروج دوباره قابل فروش است. در نسخه اولیه هر آگهی یک واحد اختصاصی است. رزرو در انتظار پاسخ مالک شب‌ها را تا تعیین تکلیف مسدود می‌کند. گردش مالی زیر هدف توسعه بعدی است.
جستجو فقط موجودی قابل فروش را نشان دهد؛ نتیجه جستجو تضمین رزرو نیست. quote سمت سرور شامل قیمت شب‌ها، تخفیف، کارمزد، مالیات در صورت اعمال، مبلغ نهایی و نسخه سیاست لغو. hold پیشنهادی ۱۵ دقیقه قابل تنظیم؛ در تراکنش، ردیف شب‌ها با ترتیب ثابت lock و وضعیت دوباره بررسی شود. برای ظرفیت چندتایی از شمارنده اتمیک با قید عدم منفی شدن استفاده کن. هر درخواست checkout کلید idempotency و hash payload داشته باشد؛ تکرار همان درخواست همان نتیجه، payload متفاوت با همان کلید 409.

حالت رزرو: `HOLD → PENDING_PAYMENT → CONFIRMED → CHECKED_IN → COMPLETED`؛ مسیرهای `EXPIRED`, `CANCELLED`, `PAYMENT_REVIEW` با قواعد مجاز. حالت پرداخت مستقل: `CREATED → PENDING → VERIFIED|FAILED|UNKNOWN`؛ refund و payout ماشین حالت جدا. callback مرورگر به تنهایی سند پرداخت نیست؛ verify server-to-server مبلغ، شناسه، ارز و مرجع را تطبیق دهد. callback تکراری اثر مالی دوباره نداشته باشد. پرداخت موفق پس از انقضای hold: بدون رزرو دوگانه، انتقال به بررسی و استرداد طبق سیاست. job انقضا فقط hold معتبر منقضی را آزاد کند. مالک نمی‌تواند ظرفیت رزرو قطعی را حذف کند.

دفتر مالی دوطرفه: دریافت وجه، بدهی به مالک، درآمد کمیسیون، استرداد و تسویه با سند مستقل و reversal؛ اصلاح با ثبت معکوس نه ویرایش. تسویه پس از تحقق شرایط قرارداد، تأیید حساب بانکی، کنترل ریسک و تأیید دو نفر برای عملیات حساس. تطبیق روزانه با گزارش درگاه و بانک؛ مغایرت در صف بررسی. اطلاعات کارت بانکی و CVV ذخیره نشود. نرخ کمیسیون، سیاست لغو، زمان تسویه و مالیات قبل از production تصویب شوند.

## ۷. API و قراردادها
Base `/api/v1`، JSON، OpenAPI، DTO validation، pagination cursor، sorting allowlist، خطای استاندارد `{code,message,requestId,fieldErrors}`؛ HTTP 400/401/403/404/409/422/429/503 متناسب. شناسه correlation در همه درخواست‌ها. کنترل مالکیت هر resource در سرور؛ فیلتر UI جایگزین مجوز نیست.

| روش و مسیر | رفتار |
|---|---|
| POST /auth/otp/request, /auth/otp/verify | OTP محدود، یکبارمصرف، عدم افشای وجود حساب |
| POST /auth/refresh, /auth/logout | rotation و ابطال session |
| GET /properties, /properties/{id} | جستجو و جزئیات منتشرشده |
| GET /properties/{id}/availability | موجودی و قیمت بازه |
| POST /quotes, /holds, /bookings | قیمت معتبر، قفل ظرفیت، رزرو idempotent |
| POST /bookings/{id}/payments | ایجاد تلاش پرداخت |
| POST /payments/webhooks/{provider} | اعتبارسنجی و ثبت رخداد |
| GET /me/bookings, /me/bookings/{id} | فقط رزرو خود |
| POST /bookings/{id}/cancel, /refunds | محاسبه سیاست و درخواست استرداد |
| POST /bookings/{id}/reviews | فقط اقامت واجد شرایط |
| GET/POST /host/properties | فقط مالک مجاز |
| PATCH /host/properties/{id}, /host/inventory | کنترل نسخه و تداخل |
| GET /host/reservations, /host/earnings | داده scoped مالک |
| POST /verification/cases, /uploads | پرونده و آپلود امن |
| GET/POST /tickets, /conversations | پشتیبانی و پیام |
| GET /admin/{resource} | permission اختصاصی و ممیزی |
| POST /admin/verification/{id}/decision | دلیل، نسخه، reviewer |
| POST /admin/refunds/{id}/approve, /admin/payouts/{id}/approve | تأیید مستقل و idempotency |
| GET /health/live, /health/ready | سلامت بدون افشای secret |

این جدول قرارداد اولیه است؛ schema کامل request/response و error examples در OpenAPI قبل از ساخت client تکمیل و contract test شود. مسیرهای UI با مسیر API یکسان فرض نشوند.

## ۸. نقش‌ها و امنیت
Guest: فقط داده عمومی و منابع خود. Host: فقط منابع مالک/تیم با scope مشخص. Admin: نقش‌های support، content، verification، finance، security، super-admin با least privilege؛ super-admin روزمره استفاده نشود. تغییر نقش، استرداد، تسویه، بازیابی backup و دسترسی به مدرک حساس نیازمند مجوز جدا، دلیل، audit و در موارد مالی تأیید مستقل. MFA مدیر اجباری (TOTP یا WebAuthn)، step-up برای عملیات حساس. OTP کوتاه‌عمر، محدودیت تلاش و resend، hash سمت سرور؛ session وب cookie HttpOnly/Secure/SameSite و CSRF؛ موبایل token کوتاه‌عمر و refresh با Android Keystore یا iOS Keychain. CORS allowlist، CSP، TLS، secret manager، rotation، dependency scan، SAST/DAST، جلوگیری از IDOR، SQL injection، XSS، SSRF و upload مخرب. فایل خصوصی quarantine، MIME واقعی، محدودیت حجم، malware scan، حذف EXIF و لینک امضاشده؛ مدرک هویتی در log، analytics، export عمومی یا AI ارسال نشود. اطلاعات حساس رمزنگاری و retention قابل تنظیم با بررسی حقوقی. export Excel محدود، ممیزی و جلوگیری از formula injection. گزارش فعالیت append-only و هشدار رفتار مشکوک؛ IP و دستگاه فقط در حد ضرورت و سیاست حریم خصوصی.

## ۹. قابلیت‌های نقش‌ها
مسافر: خانه و پیشنهاد مقصد، جستجوی تاریخ/ظرفیت/قیمت/امکانات، نقشه با موقعیت تقریبی، گالری، قوانین و هزینه شفاف، علاقه‌مندی، مقایسه، ورود OTP، checkout، نتیجه پرداخت قابل بازیابی، سفرها، پیام، تیکت، استرداد، نظر، تنظیمات، هشدار قیمت و وفاداری. مالک: onboarding و مدارک، افزودن/ویرایش اقامتگاه چندمرحله‌ای، پیش‌نمایش و ارسال برای بررسی، تقویم و قیمت گروهی، رزرو و ورود/خروج، درآمد و تسویه، حساب بانکی، تیم، پیام، گزارش، کمپین و اختلاف. مدیر: داشبورد KPI، کاربران/مالکان، بررسی اقامتگاه و مدارک، رزرو، مالی، محتوا، نظرات، کمپین، مناطق، اعلان، نقش‌ها، تیکت و اختلاف، امنیت، یکپارچه‌سازی، مانیتورینگ، backup، تقلب، استرداد و تسویه. هر صفحه جزئیات دارای شناسه، وضعیت، تاریخچه، عملیات مجاز، دلیل تغییر و تأیید است.

## ۱۰. سرویس‌های بیرونی و AI
Adapter برای SMS، درگاه پرداخت، نقشه/مسیریابی، storage، push و ایمیل؛ mock فقط dev/test، timeout، circuit breaker، retry فقط عملیات امن، webhook verification و sandbox. ارائه‌دهنده ایرانی، قرارداد، دسترسی شبکه و الزامات انتشار هنوز تعیین نشده‌اند. AI پیشنهادی: برنامه سفر، پیشنهاد قیمت با حداقل/حداکثر و توضیح، خلاصه تیکت، تشخیص اولیه ریسک. AI حق تأیید مدرک، مسدودی، پرداخت یا تغییر قیمت بدون مجوز و تأیید انسانی ندارد؛ داده خصوصی redact، خروجی ساختاریافته validate، prompt injection کنترل، هزینه و latency محدود، fallback بدون AI. داده رقبا فقط از منابع مجاز، بدون جمع‌آوری ناقض شرایط سرویس.

## ۱۱. راه‌اندازی و دستورات
دستورهای نصب، migration، اجرای وب و موبایل و انتشار IIS در [راهنمای ریشه](../README.md) آمده‌اند. متغیرهای سرویس‌های آینده به‌تدریج اضافه می‌شوند.

پورت پیشنهادی: guest 3000، host 3001، admin 3002، API 4000؛ قابل تنظیم. متغیرها: ConnectionStrings__Jaman, REDIS_URL, STORAGE_ENDPOINT, STORAGE_BUCKET, STORAGE_ACCESS_KEY, STORAGE_SECRET_KEY, SESSION_SECRET, OTP_PROVIDER, PAYMENT_PROVIDER, PAYMENT_WEBHOOK_SECRET, MAP_API_KEY, APP_ENV, BRAND_DISPLAY_NAME (پیش‌فرض جامان), PUBLIC_BASE_URL. `.env.example` بدون secret واقعی؛ startup در production با secret ناقص fail شود. شناسه نهایی اپ و signing key پس از تأیید دامنه و کانال انتشار؛ کلیدهای امضا در secret manager نه Git.

## ۱۲. تست و معیار پذیرش
Unit: قیمت، تاریخ شمسی/میلادی، سیاست لغو، RBAC، state machine، rounding. Integration با SQL Server واقعی: ۱۰۰ درخواست همزمان برای یک واحد فقط یک رزرو معتبر؛ callback تکراری فقط یک سند مالی؛ پرداخت دیرهنگام بدون double booking؛ rollback، انقضا و outbox. E2E: مسافر از جستجو تا پرداخت sandbox و نظر؛ مالک از ثبت تا انتشار و تقویم؛ مدیر از MFA تا بررسی مدارک، تیکت و تأیید مالی. تست منفی دسترسی بین کاربران و مالکان، privilege escalation، OTP brute force، upload مخرب، CSRF و export. UI visual regression در RTL و اندازه‌های مختلف، TalkBack و VoiceOver، keyboard و contrast؛ Android و iOS، توقف فرایند و offline. Load test با اهداف پیشنهادی p95 جستجو کمتر از ۸۰۰ms و API داخلی کمتر از ۵۰۰ms در بار توافق‌شده؛ خطای مالی و رزرو دوگانه صفر. اهداف پس از اندازه‌گیری ظرفیت واقعی نهایی شوند.

## ۱۳. انتشار و عملیات
CI: lint/typecheck/unit → integration → build → scan → staging → E2E → تأیید release → production. migration سازگار با نسخه قبلی (expand/contract)، rollback برنامه و forward-fix داده؛ migration مخرب بدون backup و تأیید ممنوع. محیط‌ها و کلیدها جدا. health/readiness، log ساختاریافته بدون PII، trace، metrics نرخ خطا/latency/queue lag/پرداخت نامشخص/مغایرت؛ هشدار و runbook. backup رمزنگاری‌شده SQL Server با بازیابی نقطه‌ای و پشتیبان لاگ تراکنش، نسخه فایل‌ها، restore آزمایشی؛ RPO پیشنهادی ۱۵ دقیقه و RTO چهار ساعت، نیازمند آزمون و تأیید. Android release امضاشده AAB/APK و iOS با امضای معتبر مطابق کانال توزیع منتخب؛ مدیر ترجیحاً توزیع محدود سازمانی. وب TLS، SEO عمومی، sitemap، canonical و robots؛ صفحات حساب و مدیر noindex. سیاست حریم خصوصی، شرایط استفاده، لغو، شکایت، مجوز اقامتگاه، مالیات و نگهداری داده با متخصص حقوقی ایران قبل از انتشار بررسی شود.

## ۱۴. ترتیب توسعه و Definition of Done
1. ترتیب تحویل رابط‌ها ابتدا وب مدیریت، وب مالک و وب مسافر و سپس اندروید مدیریت، اندروید مالک و اندروید مسافر است. قرارداد و منطق بک‌اند همراه با نیاز هر مرحله توسعه داده شوند. تصاویر هر نقش در Documentation مبنای مقایسه بصری هستند.
2. auth، RBAC، MFA، schema و API contracts.
3. اقامتگاه، مدارک، انتشار، جستجو و تقویم.
4. quote/hold/booking/payment/ledger/refund و تست همزمانی.
5. ابتدا وب مدیریت، سپس مالک و مسافر با مسیرهای مرتبط ثبت، بررسی و رزرو.
6. پس از وب، توسعه Android به ترتیب مدیریت، مالک و مسافر با React Native CLI و کد مشترک iOS.
7. کمپین، وفاداری، AI و قابلیت‌های پیشرفته با feature flag.
8. hardening، backup/restore، UAT، انتشار مرحله‌ای.
هر قابلیت زمانی Done است که UI مستقل، API واقعی، مجوز سرور، migration، حالات خطا، تست، مستندات، accessibility و پذیرش محصول داشته باشد. گزارش هر مرحله: فایل‌های تغییرکرده، تصمیم‌ها، دستورات اجراشده و نتیجه واقعی، ریسک‌ها و کار باقی‌مانده. هیچ انتشار یا اتصال درگاه واقعی بدون تأیید مالک پروژه.

## ۱۵. فرمان اجرایی
از ساختار فعلی ادامه بده و سند مادر را کامل حفظ کن. مراحل بخش ۱۴ را به‌ترتیب انجام بده. پس از هر مرحله تست واقعی، خروجی فرمان‌ها، خطاها و گام بعدی را ثبت کن. اگر محدودیت نشست یا ابزار مانع ادامه شد، نقطه ادامه دقیق را در PROGRESS.md ذخیره کن. در نشست بعدی از همان نقطه ادامه بده. تصمیم‌های فنی قابل برگشت را خودت بگیر و ثبت کن. برای اسرار، پرداخت واقعی، هزینه، انتشار عمومی و عملیات مخرب تأیید بگیر. نبود اعتبارنامه سرویس خارجی فقط همان اتصال واقعی را مسدود می‌کند؛ با adapter آزمایشی مشخص سایر کارها را ادامه بده. هیچ ادعای تکمیل بدون شواهد نکن.

## ۱۶. فهرست مسیرها و کامپوننت‌ها
۷۸ مسیر مفهومی شامل ۲۴ مسیر مسافر، ۲۴ مسیر مالک و ۳۰ مسیر مدیر تعریف شده‌اند. هر مسیر یک صفحه وب و یک صفحه مشترک React Native دارد. ۱۵۶ ورودی طراحی باید روی وب، Android و iOS جداگانه آزموده شوند. مسیر موبایل شناسه ناوبری منطقی است.

### Guest

| مسیر | Web | React Native (Android و iOS) | نیازمندی اولیه |
|---|---|---|---|
| `/` | `HomePage` | `HomeScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Home |
| `/search` | `SearchPage` | `SearchScreen` | جست‌وجو، فیلتر، نقشه، مرتب‌سازی، صفحه‌بندی |
| `/properties/:id` | `PropertyDetailsPage` | `PropertyDetailsScreen` | گالری، امکانات، قوانین، نظرات، ظرفیت، قیمت و رزرو |
| `/checkout` | `CheckoutPage` | `CheckoutScreen` | خلاصه هزینه، تاریخ، مهمان، قوانین، پرداخت و انقضای نگهداری ظرفیت |
| `/booking/success` | `BookingSuccessPage` | `BookingSuccessScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با BookingSuccess |
| `/account` | `ProfilePage` | `ProfileScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Profile |
| `/account/bookings/:id` | `BookingDetailsPage` | `BookingDetailsScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با BookingDetails |
| `/account/favorites` | `FavoritesPage` | `FavoritesScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Favorites |
| `/auth/login` | `LoginPage` | `LoginScreen` | ورود امن، MFA، بازیابی، محدودیت تلاش و خطای عمومی |
| `/auth/otp` | `OTPPage` | `OTPScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با OTP |
| `/account/bookings` | `TripsPage` | `TripsScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Trips |
| `/account/wallet` | `WalletPage` | `WalletScreen` | مانده، تراکنش‌ها، وضعیت و رسید |
| `/account/messages` | `InboxPage` | `InboxScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Inbox |
| `/account/messages/:id` | `ChatPage` | `ChatScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Chat |
| `/account/notifications` | `NotificationsPage` | `NotificationsScreen` | کانال، مخاطب، قالب، زمان‌بندی، پیش‌نمایش و گزارش ارسال |
| `/account/settings` | `SettingsPage` | `SettingsScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Settings |
| `/support` | `SupportPage` | `SupportScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Support |
| `/account/verification` | `VerificationPage` | `VerificationScreen` | صف بررسی مدارک، پیش‌نمایش امن، وضعیت، دلیل رد، درخواست اصلاح؛ ثبت تصمیم و تاریخچه |
| `/account/bookings/:id/review` | `ReviewPage` | `ReviewScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Review |
| `/compare` | `ComparePage` | `CompareScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Compare |
| `/account/price-alerts` | `PriceAlertsPage` | `PriceAlertsScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با PriceAlerts |
| `/account/loyalty` | `LoyaltyPage` | `LoyaltyScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Loyalty |
| `/trip-planner` | `AITripPlannerPage` | `AITripPlannerScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با AITripPlanner |
| `/account/bookings/:id/refund` | `RefundPage` | `RefundScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Refund |

### Host

| مسیر | Web | React Native (Android و iOS) | نیازمندی اولیه |
|---|---|---|---|
| `/host/dashboard` | `HostDashboardPage` | `HostDashboardScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Dashboard |
| `/host/properties` | `HostPropertiesPage` | `HostPropertiesScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Properties |
| `/host/properties/new` | `HostAddPropertyPage` | `HostAddPropertyScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با AddProperty |
| `/host/properties/:id/edit` | `HostEditPropertyPage` | `HostEditPropertyScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با EditProperty |
| `/host/reservations` | `HostReservationsPage` | `HostReservationsScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Reservations |
| `/host/reservations/:id` | `HostReservationDetailsPage` | `HostReservationDetailsScreen` | اطلاعات طرفین، اقامتگاه، تاریخ، مبلغ، وضعیت، خط زمانی، لغو با دلیل |
| `/host/calendar` | `HostCalendarPage` | `HostCalendarScreen` | تقویم شمسی، ظرفیت، قیمت، مسدودی، ویرایش گروهی و کنترل تداخل |
| `/host/pricing` | `HostSmartPricingPage` | `HostSmartPricingScreen` | پیشنهاد قیمت، بازه، دلیل پیشنهاد، حداقل و حداکثر، تأیید مالک |
| `/host/campaigns` | `HostCampaignsPage` | `HostCampaignsScreen` | بودجه، بازه، شرایط، سقف مصرف، پیش‌نمایش و توقف کمپین |
| `/host/earnings` | `HostEarningsPage` | `HostEarningsScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Earnings |
| `/host/bank-accounts` | `HostBankAccountsPage` | `HostBankAccountsScreen` | شبای ماسک‌شده، مالک حساب، تأیید و تغییر امن |
| `/host/messages` | `HostMessagesPage` | `HostMessagesScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Messages |
| `/host/reviews` | `HostReviewsPage` | `HostReviewsScreen` | فیلتر امتیاز و گزارش، متن نظر، پاسخ، بررسی تخلف و امکان اعتراض |
| `/host/reports` | `HostAnalyticsPage` | `HostAnalyticsScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Analytics |
| `/host/verification` | `HostVerificationPage` | `HostVerificationScreen` | صف بررسی مدارک، پیش‌نمایش امن، وضعیت، دلیل رد، درخواست اصلاح؛ ثبت تصمیم و تاریخچه |
| `/host/documents` | `HostDocumentsPage` | `HostDocumentsScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Documents |
| `/host/team` | `HostTeamPage` | `HostTeamScreen` | دعوت، نقش، محدوده اقامتگاه و لغو دسترسی |
| `/host/checkin` | `HostCheckinPage` | `HostCheckinScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Checkin |
| `/host/disputes` | `HostDisputesPage` | `HostDisputesScreen` | صف پرونده، شواهد، خط زمانی، ارتباط طرفین، تصمیم مستدل و ارجاع مالی |
| `/host/ai` | `HostAIPage` | `HostAIScreen` | مدل و هزینه، محدودیت مصرف، ارزیابی، گزارش خطا، تأیید انسانی |
| `/host/notifications` | `HostNotificationsPage` | `HostNotificationsScreen` | کانال، مخاطب، قالب، زمان‌بندی، پیش‌نمایش و گزارش ارسال |
| `/host/support` | `HostSupportPage` | `HostSupportScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Support |
| `/host/settings` | `HostSettingsPage` | `HostSettingsScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Settings |
| `/host/competitors` | `HostCompetitorsPage` | `HostCompetitorsScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Competitors |

### Admin

| مسیر | Web | React Native (Android و iOS) | نیازمندی اولیه |
|---|---|---|---|
| `/admin/dashboard` | `AdminDashboardPage` | `AdminDashboardScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Dashboard |
| `/admin/users` | `AdminUsersPage` | `AdminUsersScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Users |
| `/admin/properties` | `AdminPropertiesPage` | `AdminPropertiesScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Properties |
| `/admin/reservations` | `AdminReservationsPage` | `AdminReservationsScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Reservations |
| `/admin/finance` | `AdminFinancePage` | `AdminFinanceScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Finance |
| `/admin/analytics` | `AdminAnalyticsPage` | `AdminAnalyticsScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Analytics |
| `/admin/content` | `AdminContentPage` | `AdminContentScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Content |
| `/admin/settings` | `AdminSettingsPage` | `AdminSettingsScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Settings |
| `/admin/support` | `AdminSupportPage` | `AdminSupportScreen` | نمایش اطلاعات واقعی، عملیات مجاز، اعتبارسنجی، وضعیت و تاریخچه مرتبط با Support |
| `/admin/hosts` | `AdminHostsPage` | `AdminHostsScreen` | فهرست مالکان، وضعیت احراز، تعداد اقامتگاه، عملکرد، جزئیات و تعلیق |
| `/admin/verification` | `AdminVerificationPage` | `AdminVerificationScreen` | صف بررسی مدارک، پیش‌نمایش امن، وضعیت، دلیل رد، درخواست اصلاح؛ ثبت تصمیم و تاریخچه |
| `/admin/roles` | `AdminRolesPage` | `AdminRolesScreen` | جدول مدیران، ماتریس مجوزها، دعوت، لغو نشست؛ جلوگیری از افزایش دسترسی توسط خود کاربر |
| `/admin/disputes` | `AdminDisputesPage` | `AdminDisputesScreen` | صف پرونده، شواهد، خط زمانی، ارتباط طرفین، تصمیم مستدل و ارجاع مالی |
| `/admin/reviews` | `AdminReviewsPage` | `AdminReviewsScreen` | فیلتر امتیاز و گزارش، متن نظر، پاسخ، بررسی تخلف و امکان اعتراض |
| `/admin/campaigns` | `AdminCampaignsPage` | `AdminCampaignsScreen` | بودجه، بازه، شرایط، سقف مصرف، پیش‌نمایش و توقف کمپین |
| `/admin/locations` | `AdminLocationsPage` | `AdminLocationsScreen` | درخت استان و شهر، مختصات، نام فارسی، وضعیت انتشار |
| `/admin/notifications` | `AdminNotificationsPage` | `AdminNotificationsScreen` | کانال، مخاطب، قالب، زمان‌بندی، پیش‌نمایش و گزارش ارسال |
| `/admin/ai` | `AdminAIPage` | `AdminAIScreen` | مدل و هزینه، محدودیت مصرف، ارزیابی، گزارش خطا، تأیید انسانی |
| `/admin/security` | `AdminSecurityPage` | `AdminSecurityScreen` | نشست‌ها، رخدادهای امنیتی، فیلتر گزارش ممیزی، لغو نشست |
| `/admin/integrations` | `AdminIntegrationsPage` | `AdminIntegrationsScreen` | وضعیت اتصال، محیط آزمایشی، تست اتصال، چرخش کلید بدون نمایش راز |
| `/admin/monitoring` | `AdminMonitoringPage` | `AdminMonitoringScreen` | سلامت سرویس، خطا، تأخیر، صف، هشدار و زمان آخرین بررسی |
| `/admin/backup` | `AdminBackupPage` | `AdminBackupScreen` | فهرست نسخه‌ها، وضعیت، آزمون بازیابی، تأیید دومرحله‌ای عملیات |
| `/admin/login` | `AdminLoginPage` | `AdminLoginScreen` | ورود امن، MFA، بازیابی، محدودیت تلاش و خطای عمومی |
| `/admin/reservations/:id` | `AdminReservationDetailsPage` | `AdminReservationDetailsScreen` | اطلاعات طرفین، اقامتگاه، تاریخ، مبلغ، وضعیت، خط زمانی، لغو با دلیل |
| `/admin/properties/:id/review` | `AdminPropertyReviewPage` | `AdminPropertyReviewScreen` | گالری، مدارک، امکانات، نقشه، چک‌لیست بررسی، تأیید یا رد مستدل |
| `/admin/users/:id` | `AdminUserDetailsPage` | `AdminUserDetailsScreen` | پروفایل، نقش، وضعیت، رزروها، گزارش‌ها، تاریخچه و داده حساس ماسک‌شده |
| `/admin/support/:id` | `AdminTicketDetailsPage` | `AdminTicketDetailsScreen` | گفت‌وگو، پیوست، یادداشت داخلی، ارجاع، اولویت و SLA |
| `/admin/fraud` | `AdminFraudPage` | `AdminFraudScreen` | هشدار ریسک، شواهد، بررسی انسانی، تصمیم و اعتراض |
| `/admin/finance/refunds` | `AdminRefundsPage` | `AdminRefundsScreen` | درخواست استرداد، مبلغ مجاز، علت، تأیید و وضعیت درگاه |
| `/admin/finance/payouts` | `AdminPayoutsPage` | `AdminPayoutsScreen` | درخواست تسویه، مانده قابل پرداخت، تطبیق بانکی، تأیید مستقل |

## ۱۷. تحویل طراحی از صفر
تمام مسیرها ابتدا planned هستند. برای هر مسیر نقش، پلتفرم، کامپوننت، وضعیت طراحی، پیاده‌سازی، تست و مسیر screenshot را در manifest ثبت کن. از هیچ آرشیو خارجی به عنوان پیش‌نیاز استفاده نکن. تصاویر طبیعت با مجوز روشن یا SVG تولیدی محلی؛ اطلاعات نمونه فقط در محیط توسعه.

## ۱۸. تصمیم‌های باز قبل از انتشار
تأیید لوگو، دامنه و شناسه اپ، ارائه‌دهنده پرداخت/SMS/نقشه، قرارداد کمیسیون، سیاست لغو و تسویه، نوع رزرو فوری یا درخواست مالک، مدارک الزامی، نگهداری داده، بودجه و ظرفیت زیرساخت، کانال انتشار Android و iOS، اهداف SLA و تأیید طراحی‌های باقی‌مانده. تا تصویب، از تنظیمات sandbox و feature flag استفاده شود.

## ۱۹. فیلتر فهرست‌های مدیریت و مالکان
در وب مدیریت کل و مالکان هر فهرست جدولی باید فیلتر متناسب با داده‌هایش داشته باشد. در فهرست‌های دارای اقامتگاه، جست‌وجو با نام ویلا را در خود فهرست در دسترس قرار بده. وضعیت، تاریخ، مبلغ یا دسته را در صورت ارتباط با داده‌ها اضافه کن. جست‌وجو و فیلتر را پیش از صفحه‌بندی اجرا کن و با تغییر فیلتر به صفحهٔ اول برگرد. برای داده‌های صفحه‌بندی‌شدهٔ سرور، فیلتر باید در API و در محدودهٔ دسترسی همان کاربر اجرا شود. برای الگوهای تکراری از Web/ListFilters.tsx استفاده کن.
