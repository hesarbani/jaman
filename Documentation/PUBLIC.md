# استقرار جامان برای آزمون عمومی

این خروجی برای ویندوز، IIS، SQL Server و Node.js 22.13 یا جدیدتر تهیه شده است. کل بسته را در مسیر عمومی وب قرار ندهید. فایل SQL، راهنما و پوشه‌های سرویس‌ها را بیرون از ریشهٔ عمومی وب نگه دارید.

۱. یک دیتابیس خالی و اختصاصی SQL Server ایجاد کنید. در همان دیتابیس با دسترسی اجرای مهاجرت، database.sql را با SSMS یا sqlcmd اجرا کنید. فایل شامل ساختار و مهاجرت‌هاست. اتصال برنامه به دیتابیس با حساب سرویس کم‌اختیار، رمزنگاری و گواهی معتبر انجام شود. اطلاعات نسخهٔ محلی را به این دیتابیس منتقل نکنید.

۲. روی IIS با Hosting Bundle دات‌نت ۱۰ سایت API را به پوشهٔ api متصل کنید. برای هر سرویس دامنه و HTTPS تنظیم کنید. در تنظیمات محیط API این مقادیر را تعریف کنید. کلیدها و رمزها را در فایل تحویل یا Git ذخیره نکنید.

- ASPNETCORE_ENVIRONMENT برابر Production، متغیر ConnectionStrings__Jaman برای اتصال SQL و Booking__ResponseMinutes برای مهلت پاسخ
- Identity__Authority و دو مخاطب مستقل Identity__Audience و Identity__AdminAudience. برای مدیر، ورود دومرحله‌ای و ادعای amr شامل mfa ضروری است.
- Accounts__0__Id، Accounts__0__Name، Accounts__0__Role برابر admin و Accounts__0__Subject مطابق sub مدیر واقعی. Management__SuperAdmins__0 برابر شناسهٔ داخلی همین مدیر
- WebOrigins__0 تا WebOrigins__2 برای سه مبدأ HTTPS بدون اسلش پایانی
- Otp__Endpoint و Otp__ApiKey برای پیامک و دو کلید تصادفی مستقل و پایدار Otp__HashKey و HostVerification__HashKey هرکدام حداقل ۳۲ نویسه. ذخیره و پشتیبان‌گیری امن کلیدهای Data Protection را پیش از دریافت مدارک بررسی کنید.
- برای ثبت‌نام مالک Identity__HostRegistration را فعال و دریافت شمارهٔ تأییدشده را در سرویس هویت تنظیم کنید. در آزمون عمومی Payments__Enabled را false نگه دارید تا انتقال وجه واقعی انجام نشود.

۳. برای هر سه فرانت باید Node.js نسخهٔ ۶۴ بیتی، iisnode و URL Rewrite روی سرور نصب باشند. مسیر Node در هر `web.config` برابر `C:\Program Files\nodejs\node.exe` است. در صورت تفاوت، مقدار `nodeProcessCommandLine` را اصلاح کنید. برای بررسی ماژول‌ها از Windows PowerShell مدیریتی استفاده کنید.

```powershell
Import-Module WebAdministration
Get-WebGlobalModule | Where-Object Name -in 'iisnode','RewriteModule'
Test-Path 'C:\Program Files\nodejs\node.exe'
```

برای ساخت محلی در ریشهٔ مخزن روی ویندوز، `npm ci --include=dev` و سپس `npm run build` را اجرا کنید. برای ساخت فقط یک سایت از فرمانی مانند `npm run build --workspace=guest-web` استفاده کنید. در بستهٔ کامل GitHub نیز همین سه پوشه در کنار پوشهٔ api قرار دارند.

| سایت | خروجی محلی | ریشهٔ سایت IIS |
|---|---|---|
| jaman.ir | `artifacts\iis-web\guest-web` | `C:\inetpub\Jaman.ir` |
| host.jaman.ir | `artifacts\iis-web\host-web` | `C:\inetpub\host.jaman.ir` |
| admin.jaman.ir | `artifacts\iis-web\admin-web` | `C:\inetpub\admin.jaman.ir` |

برای تست خروجی در ویندوز، در ریشهٔ مخزن `node tests/iisnode.cjs` را اجرا کنید. این تست با Named Pipe ویندوز هر سه برنامه را اجرا می‌کند و بدون نیاز به IIS، پاسخ صفحه و فایل JavaScript را بررسی می‌کند.

از تنظیمات قبلی سایت نسخهٔ پشتیبان بگیرید. محتوای کامل خروجی هر فرانت را به یک پوشهٔ خالی منتقل کنید. فایل‌های `server.js`، `web.config`، `package.json` و پوشه‌های `.next` و `node_modules` باید مستقیماً در ریشه باشند. پوشهٔ `public` را هم در صورت وجود کپی کنید. از ترکیب فایل‌های پروژهٔ قبلی یا تنظیمات HttpPlatformHandler و ARR با خروجی جدید خودداری کنید. تنظیمات سایر سایت‌ها را تغییر ندهید. حساب Application Pool اختصاصی هر سایت به مجوز خواندن و اجرای فایل‌های همان سایت نیاز دارد.

برای انتشار، فقط Application Pool همان سایت را متوقف کنید، Physical Path را به پوشهٔ جدید وصل کنید و Pool را شروع کنید. اولین درخواست، فرایند Node را از طریق iisnode اجرا می‌کند. متغیر `PORT` را خود iisnode برای ارتباط داخلی تعیین می‌کند. روی سرور اجرا نیازی به نصب وابستگی‌ها با npm یا باز کردن پورت عمومی Node ندارید. برای عیب‌یابی در پوشهٔ خروجی، `node server.js` را بدون متغیر PORT اجرا کنید و پس از بررسی با Ctrl+C ببندید. برای بازگشت، مسیر و تنظیمات سایت قبلی را بازیابی کنید.

در محیط Production هر سه وب و وبلاگ به‌طور پیش‌فرض از `https://api.jaman.ir:1725` استفاده می‌کنند. مبدأ هر وب مطابق دامنهٔ جدول بالاست. متغیرهای محیطی فرایند Node بر `Web/portal-origins.json` اولویت دارند. آدرس‌ها را بدون مسیر یا اسلش پایانی وارد کنید و پس از تغییر، فرایند را مجدداً راه‌اندازی کنید. `JAMAN_PORTAL_ORIGIN` باید مبدأ HTTPS خود سایت باشد.

برای استفاده از دو اتصال، متغیرها را طبق Binding واقعی سایت API در IIS انتخاب کنید.

| اتصال در IIS | JAMAN_API_ORIGIN برای وبلاگ، محتوای عمومی و mode | JAMAN_SECURE_API_ORIGIN برای نشست و سایر عملیات |
|---|---|---|
| HTTPS روی ۱۷۲۵ و HTTP روی ۸۰ | `http://api.jaman.ir` | `https://api.jaman.ir:1725` |
| HTTP روی ۱۷۲۵ و HTTPS روی ۴۴۳ | `http://api.jaman.ir:1725` | `https://api.jaman.ir` |

اگر متغیر اول HTTPS باشد، برای همهٔ درخواست‌ها کافی است. در صورت استفاده از HTTP، بدون آدرس دوم، درخواست‌های خصوصی با کد ۵۰۳ متوقف می‌شوند. در صورت خطای HTTPS هیچ درخواست خصوصی به HTTP منتقل نمی‌شود. گواهی و اتصال را با مسیر `/api/v1/health/ready` روی مبدأ HTTPS بررسی کنید. برای استفاده از HTTP، نسخهٔ جدید API را نیز منتشر کنید.

JAMAN_OIDC_AUTHORITY، JAMAN_OIDC_CLIENT_ID و JAMAN_OIDC_SCOPE را مطابق کلاینت عمومی جداگانهٔ هر وب تنظیم کنید. scope شامل openid و مجوز API نقش مربوطه باشد. نشانی بازگشت ریشهٔ همان وب با اسلش پایانی است. تنظیمات عمومی ورود به مرورگر ارسال می‌شوند و نباید شامل رمز باشند.

۴. پیش از بازکردن دسترسی عمومی، پاسخ موفق /api/v1/health/ready و مقدار false برای demo در /api/v1/mode را بررسی کنید. ورود واقعی، خروج، سطح دسترسی نقش‌ها و امکان بازیابی پشتیبان را در مقصد بیازمایید. بسته بدون تنظیمات و سرویس‌های واقعی ورود قابل بهره‌برداری نیست.
