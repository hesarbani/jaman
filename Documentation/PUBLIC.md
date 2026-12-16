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

۳. سه فرایند Node را از پوشهٔ استخراج‌شده با حساب سرویس و پورت‌های جدا اجرا کنید. در محیط هر فرایند HOSTNAME را روی 127.0.0.1 و PORT را روی پورت آزاد همان سرویس قرار دهید. در IIS درخواست‌های هر دامنه را به فرایند مربوطه بفرستید. هدرهای Origin و Sec-Fetch-Site را حفظ کنید.

| سرویس | فرمان |
| --- | --- |
| مسافر | `node guest-web/jaman/guest-web/server.js` |
| مالک | `node host-web/jaman/host-web/server.js` |
| مدیریت | `node admin-web/jaman/admin-web/server.js` |

برای هر وب JAMAN_API_ORIGIN را روی مبدأ HTTPS سرویس API و JAMAN_PORTAL_ORIGIN را روی مبدأ HTTPS همان وب بدون مسیر یا اسلش پایانی بگذارید. JAMAN_OIDC_AUTHORITY، JAMAN_OIDC_CLIENT_ID و JAMAN_OIDC_SCOPE را مطابق کلاینت عمومی جداگانهٔ هر وب تنظیم کنید. scope شامل openid و مجوز API نقش مربوطه باشد. نشانی بازگشت ریشهٔ همان وب با اسلش پایانی است. تنظیمات عمومی ورود به مرورگر ارسال می‌شوند و نباید شامل رمز باشند.

۴. پیش از بازکردن دسترسی عمومی، پاسخ موفق /api/v1/health/ready و مقدار false برای demo در /api/v1/mode را بررسی کنید. ورود واقعی، خروج، سطح دسترسی نقش‌ها و امکان بازیابی پشتیبان را در مقصد بیازمایید. بسته بدون تنظیمات و سرویس‌های واقعی ورود قابل بهره‌برداری نیست.
