# The Top Trend — thetoptrend.com

The site (`public/`) and its data team (`scripts/`), updated automatically every 3 hours by GitHub Actions.

## The team
| Role | File | What it does |
| --- | --- | --- |
| Data employee | `scripts/collect.mjs` | Pulls YouTube's official trending charts, Apple Music's most-played charts and Wikipedia page views; keeps history; writes `public/data/`. No AI guessing — numbers come straight from the sources. |
| Writer | inside `collect.mjs` | Writes each "Why it's trending" line from the data itself (English and Arabic), so it never states anything the data doesn't show. |
| Manager (auditor) | `scripts/audit.mjs` | Checks every list before publishing: approved sources only, no duplicates, valid numbers, correct order, blocked words, no broken or stale sources. If anything serious fails, nothing is published, the site keeps the last approved data, and GitHub emails the owner. |

## Secrets
- `YT_API_KEY` — YouTube Data API key (Settings → Secrets and variables → Actions). Never commit it.

## Manual run
Actions → "Update rankings" → Run workflow. The first run also fills 30 days of Wikipedia history and can take 10–20 minutes.

## Before public launch
Remove `<meta name="robots" content="noindex, nofollow">` from `public/index.html` and change `public/robots.txt` to allow crawling.

---

# الترند الأول — دليل الإعداد

1. **GitHub:** أنشئ حساباً، ثم مستودعاً خاصاً باسم `thetoptrend`، وارفع كل الملفات كما هي (مع مجلد `.github`).
2. **المفتاح السري:** Settings ← Secrets and variables ← Actions ← New repository secret ← الاسم `YT_API_KEY` والقيمة مفتاح يوتيوب.
3. **أول تشغيل:** Actions ← Update rankings ← Run workflow. أول مرة تأخذ 10–20 دقيقة.
4. **Cloudflare Pages:** مشروع جديد ← Connect to Git ← اختر المستودع ← Build command فارغ ← Build output directory: `public`.
5. **الدومين:** انقل thetoptrend.com من المشروع القديم إلى المشروع الجديد (Custom domains).

إذا رفض المدقق أي تحديث، يبقى الموقع على آخر نسخة سليمة، ويصلك إيميل من GitHub بالسبب.
