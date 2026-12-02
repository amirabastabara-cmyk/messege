# هم‌صحبت — پیام‌رسان خصوصی

## اجرای محلی
1. Node.js نسخه 20 یا جدیدتر نصب باشد.
2. فایل `.env.example` را به `.env.local` تغییر نام بده.
3. مقدارهای زیر را در `.env.local` قرار بده:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY` (کلید publishable یا anon؛ هرگز service_role نگذار)
4. در ترمینال:
   ```bash
   npm install
   npm run dev
   ```

## دیپلوی روی Cloudflare Pages
- Framework preset: `Vite`
- Build command: `npm run build`
- Build output directory: `dist`
- Environment variables:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`

## راه‌اندازی حساب‌ها
در Supabase بخش Authentication > Providers > Email، ورود با ایمیل را فعال نگه دار.
اگر تأیید ایمیل روشن است، کاربر باید ایمیلش را تأیید کند.
برای تست می‌توانی دو حساب بسازی. شناسه UUID هر کاربر در صفحه اصلی نمایش داده می‌شود؛ شناسه دوستت را وارد کن تا گفتگوی خصوصی ساخته شود.

## امنیت
- فقط کلید publishable/anon در فرانت‌اند استفاده شود.
- هرگز `service_role` یا کلید secret را داخل مرورگر، GitHub یا فایل‌های عمومی قرار نده.
- دسترسی پیام‌ها با Row Level Security محدود شده است.
