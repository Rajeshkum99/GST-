import React, { useMemo, useState } from 'react';
import { Check, FileSpreadsheet } from 'lucide-react';
import { CreditDebitNote, Customer, InvoiceWithItems, PaymentRecord, Product, PurchaseBill } from '../types/gst';
import { AVAILABLE_FINANCIAL_YEARS } from '../utils/indianStates';
import { exportFullAccountingWorkbook } from '../utils/excelExporter';

interface ExcelExportViewProps {
  invoices: InvoiceWithItems[];
  purchases: PurchaseBill[];
  notes: CreditDebitNote[];
  customers: Customer[];
  products: Product[];
  payments: PaymentRecord[];
}

const WORKSHEET_LIST = [
  '1. Sales Register',
  '2. Purchase Register',
  '3. GSTR-1 B2B',
  '4. GSTR-1 B2C',
  '5. Credit/Debit Notes',
  '6. HSN Summary',
  '7. GST Summary (Output vs ITC)',
  '8. CGST Register',
  '9. SGST Register',
  '10. IGST Register',
  '11. Customer Ledger',
  '12. Product Sales Report',
  '13. Invoice Register (Active + Cancelled)',
  '14. Outstanding Payments',
];

export const ExcelExportView: React.FC<ExcelExportViewProps> = ({
  invoices,
  purchases,
  notes,
  customers,
  products,
  payments,
}) => {
  const [fy, setFy] = useState<string>('ALL');
  const [month, setMonth] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  const filteredData = useMemo(() => {
    const filterDate = (d: string, docFy: string) => {
      if (fy !== 'ALL' && docFy !== fy) return false;
      if (month && !d.startsWith(month)) return false;
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    };

    return {
      invoices: invoices.filter((i) => filterDate(i.invoiceDate, i.financialYear)),
      purchases: purchases.filter((p) => filterDate(p.billDate, p.financialYear)),
      notes: notes.filter((n) => filterDate(n.noteDate, n.financialYear)),
      customers,
      products,
      payments,
    };
  }, [invoices, purchases, notes, customers, products, payments, fy, month, fromDate, toDate]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">14-Sheet Accounting &amp; GST Excel Workbook Export</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Download complete multi-worksheet `.xlsx` reports filtered by Financial Year, Month, or custom Date Range.
          </p>
        </div>

        <button
          type="button"
          onClick={() => exportFullAccountingWorkbook(filteredData, 'AK_Enterprises_GST_Workbook')}
          className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap cursor-pointer min-h-[44px]"
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Download 14-Sheet Excel (.xlsx)</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Financial Year</label>
          <select
            value={fy}
            onChange={(e) => setFy(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">All Financial Years</option>
            {AVAILABLE_FINANCIAL_YEARS.map((f) => (
              <option key={f} value={f}>
                FY {f}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Month-wise Filter</label>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">From Date</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label className="block font-semibold text-slate-700 mb-1">To Date</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {/* Included Worksheets Preview */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-slate-900">Included Excel Worksheets (14 Tabs)</h3>
          <span className="text-xs text-slate-500 font-mono-num">
            Matching: {filteredData.invoices.length} invoices · {filteredData.purchases.length} purchases ·{' '}
            {filteredData.notes.length} notes
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          {WORKSHEET_LIST.map((ws) => (
            <div key={ws} className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-800">
              <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span className="font-medium">{ws}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
