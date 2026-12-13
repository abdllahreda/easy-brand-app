# التقارير (للمطوّر)

كل تقرير مجلد داخل `reports/` باسم إنجليزي قصير (حروف صغيرة وأرقام و `_` فقط)، مثل `reports/sales_by_hour/`، وفيه ملفان:

## 1. `query.sql`: استعلام قراءة من ICP
- **قراءة فقط**: يبدأ بـ `SELECT` أو `WITH`، استعلام واحد. يرفض جهاز الإدارة أي استعلام فيه `INSERT` / `UPDATE` / `DELETE` / `MERGE` / `EXEC` / `CREATE` / `ALTER` / `DROP` / `TRUNCATE` / `SELECT … INTO` / `OPENROWSET` / `xp_` أو أكثر من استعلام.
- متغيّران جاهزان: `@from` (اليوم ناقص `days`) و `@to` (وقت التشغيل). مثال: `WHERE s.InvoiceDate >= @from AND s.InvoiceDate < @to`.
- جرّبه أولًا على ICP عندك، وراعِ السرعة: له مهلة (`timeout`، أقصاها 120 ثانية) وحد للأسطر (`max_rows`، أقصاه 50,000).
- **يحتاج اعتماد المالك**: أي استعلام جديد أو معدّل يتوقف حتى يضغط المالك Merge (يصله إيميل فيه نص الاستعلام). بعد الاعتماد يعمل وحده كل نصف ساعة.

## 2. `report.json`: بطاقة التقرير
```json
{
  "title": "اسم التقرير بالعربي",
  "description": "سطر يشرح التقرير",
  "audience": "branch",
  "branch_column": "BranchId",
  "cost": false,
  "days": 30,
  "timeout": 60,
  "max_rows": 5000,
  "screen": false,
  "totals": ["invoices"],
  "columns": { "BranchId": "الفرع", "invoices": "عدد الفواتير" }
}
```
- `audience`: `"admin"` = الإدارة فقط، أو `"branch"` = الإدارة ترى كل الفروع وكل فرع يرى **سطوره فقط** (حسب عمود `branch_column`، ويُعرض اسم الفرع بدل رقمه).
- `cost`: اجعله `true` إذا كان في النتيجة تكلفة أو ربح؛ يُشفَّر التقرير عندها لكلمة مرور الإدارة الكاملة فقط (لا المديرين ولا الفروع)، ولا يصح مع `"branch"`.
- `totals`: الأعمدة التي يُعرض مجموعها في سطر «الإجمالي» (اختياري).
- `columns`: أسماء الأعمدة بالعربي بنفس ترتيب العرض؛ الأعمدة غير المذكورة لا تُرفع.
- `screen`: `true` إذا كتبت شاشة خاصة `public/reports/<اسم التقرير>.js` (وإلا يظهر جدول فيه بحث وترتيب وExcel وطباعة).

## 3. (اختياري) شاشة خاصة: `public/reports/<اسم التقرير>.js`
```js
export function render(el, report, h) {
  // report = { id, title, description, data_time, columns: [[key, label]], rows: [[...]] }
  // h = { esc, fmt, toast, nrm, excel(columns, rows, report) }
  el.innerHTML = `<div class="card"><h2>${h.esc(report.title)}</h2>…</div>`;
}
```
تعديلات الشاشة (ملفات `public/`) تُنشر فورًا حسب قواعد الاعتماد؛ لا تستعمل فيها `fetch` ولا مواقع خارجية.

## للتجربة
- التقرير يظهر في البرنامج في أيقونة **التقارير** بعد أول تحديث على جهاز الإدارة (خلال نصف ساعة من الاعتماد).
- للنسخة التجريبية `?demo=1` تقرير تجريبي ثابت (`tools/make_demo.mjs`).
