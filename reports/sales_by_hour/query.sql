-- مبيعات كل فرع حسب ساعة إنشاء الفاتورة، آخر 30 يومًا (قراءة فقط)
-- @from = اليوم ناقص "days" من report.json، و @to = وقت التشغيل
SELECT s.BranchId,
       DATEPART(hour, s.CreationDate) AS hour_of_day,
       COUNT(*) AS invoices,
       SUM(s.NetWithVAT) AS net_with_vat,
       SUM(s.NetWithVAT) / NULLIF(COUNT(*), 0) AS avg_invoice
FROM Sales.SalesInvoice s
WHERE s.InvoiceDate >= @from AND s.InvoiceDate < @to
GROUP BY s.BranchId, DATEPART(hour, s.CreationDate)
ORDER BY s.BranchId, hour_of_day
