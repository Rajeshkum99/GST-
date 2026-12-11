import React, { useMemo, useState } from 'react';
import { Customer, InvoiceWithItems } from '../types/gst';
import { AVAILABLE_FINANCIAL_YEARS } from '../utils/indianStates';
import { formatDateDDMMYYYY, formatINR } from '../utils/numberToWords';
import { round2 } from '../utils/gstEngine';

interface SalesReportsViewProps {
  invoices: InvoiceWithItems[];
  customers: Customer[];
}

export const SalesReportsView: React.FC<SalesReportsViewProps> = ({ invoices, customers }) => {
  const [fy, setFy] = useState<string>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [subTab, setSubTab] = useState<'sales' | 'customers' | 'products' | 'outstanding'>('sales');

  const filtered = useMemo(() => {
    return invoices.filter((inv) => {
      if (inv.status !== 'Active') return false;
      if (fy !== 'ALL' && inv.financialYear !== fy) return false;
      if (fromDate && inv.invoiceDate < fromDate) return false;
      if (toDate && inv.invoiceDate > toDate) return false;
      return true;
    });
  }, [invoices, fy, fromDate, toDate]);

  const customerLedger = useMemo(() => {
    return customers.map((c) => {
      const list = filtered.filter((i) => i.customerId === c.id);
      const billed = round2(list.reduce((s, i) => s + i.grandTotal, 0));
      const paid = round2(list.reduce((s, i) => s + i.amountPaid, 0));
      return {
        customer: c,
        count: list.length,
        billed,
        paid,
        balance: round2(billed - paid),
      };
    });
  }, [customers, filtered]);

  const productSales = useMemo(() => {
    const map = new Map<string, { name: string; hsn: string; qty: number; taxable: number; gst: number; total: number }>();
    for (const inv of filtered) {
      for (const item of inv.items) {
        const key = item.productId || item.description;
        const prev = map.get(key) || { name: item.description, hsn: item.hsnCode, qty: 0, taxable: 0, gst: 0, total: 0 };
        prev.qty = round2(prev.qty + item.qty);
        prev.taxable = round2(prev.taxable + item.taxableAmount);
        prev.gst = round2(prev.gst + item.cgstAmount + item.sgstAmount + item.igstAmount);
        prev.total = round2(prev.total + item.lineTotal);
        map.set(key, prev);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filtered]);

  const outstanding = useMemo(
    () => filtered.filter((i) => round2(i.grandTotal - i.amountPaid) > 0),
    [filtered]
  );

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={fy}
            onChange={(e) => setFy(e.target.value)}
            className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">All Financial Years</option>
            {AVAILABLE_FINANCIAL_YEARS.map((f) => (
              <option key={f} value={f}>
                FY {f}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg"
            title="From Date"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg"
            title="To Date"
          />
          {(fromDate || toDate || fy !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setFy('ALL');
                setFromDate('');
                setToDate('');
              }}
              className="text-xs font-semibold text-[#0F294A] hover:underline px-2 cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {[
            { id: 'sales', label: 'Sales Register' },
            { id: 'customers', label: 'Customer Ledger' },
            { id: 'products', label: 'Product Sales' },
            { id: 'outstanding', label: `Outstanding (${outstanding.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                subTab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {subTab === 'sales' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Invoice No</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">PoS</th>
                  <th className="py-3 px-4 text-right">Taxable</th>
                  <th className="py-3 px-4 text-right">GST</th>
                  <th className="py-3 px-4 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono-num">
                {filtered.map((i) => (
                  <tr key={i.id}>
                    <td className="py-2.5 px-4 font-semibold">{i.invoiceNo}</td>
                    <td className="py-2.5 px-4">{formatDateDDMMYYYY(i.invoiceDate)}</td>
                    <td className="py-2.5 px-4 font-sans">{i.billedTo.name}</td>
                    <td className="py-2.5 px-4 font-sans">{i.placeOfSupplyName}</td>
                    <td className="py-2.5 px-4 text-right">₹{formatINR(i.taxableTotal, 2)}</td>
                    <td className="py-2.5 px-4 text-right">
                      ₹{formatINR(i.cgstTotal + i.sgstTotal + i.igstTotal, 2)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-bold">₹{formatINR(i.grandTotal, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {subTab === 'customers' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">GSTIN</th>
                  <th className="py-3 px-4 text-right">Invoices</th>
                  <th className="py-3 px-4 text-right">Total Billed</th>
                  <th className="py-3 px-4 text-right">Received</th>
                  <th className="py-3 px-4 text-right">Balance Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono-num">
                {customerLedger.map((r) => (
                  <tr key={r.customer.id}>
                    <td className="py-2.5 px-4 font-sans font-semibold">{r.customer.name}</td>
                    <td className="py-2.5 px-4">{r.customer.gstin || 'Unregistered'}</td>
                    <td className="py-2.5 px-4 text-right">{r.count}</td>
                    <td className="py-2.5 px-4 text-right">₹{formatINR(r.billed, 2)}</td>
                    <td className="py-2.5 px-4 text-right text-emerald-700">₹{formatINR(r.paid, 2)}</td>
                    <td className={`py-2.5 px-4 text-right font-bold ${r.balance > 0 ? 'text-red-700' : 'text-slate-700'}`}>
                      ₹{formatINR(r.balance, 2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {subTab === 'products' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">HSN/SAC</th>
                  <th className="py-3 px-4 text-right">Qty Sold</th>
                  <th className="py-3 px-4 text-right">Taxable</th>
                  <th className="py-3 px-4 text-right">GST</th>
                  <th className="py-3 px-4 text-right">Gross Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono-num">
                {productSales.map((p) => (
                  <tr key={p.name}>
                    <td className="py-2.5 px-4 font-sans font-semibold">{p.name}</td>
                    <td className="py-2.5 px-4">{p.hsn}</td>
                    <td className="py-2.5 px-4 text-right">{formatINR(p.qty, 2)}</td>
                    <td className="py-2.5 px-4 text-right">₹{formatINR(p.taxable, 2)}</td>
                    <td className="py-2.5 px-4 text-right">₹{formatINR(p.gst, 2)}</td>
                    <td className="py-2.5 px-4 text-right font-bold">₹{formatINR(p.total, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {subTab === 'outstanding' && (
          <div className="overflow-x-auto">
            {outstanding.length === 0 ? (
              <div className="p-8 text-center text-xs text-emerald-700 font-medium">
                Zero pending receivables for the selected filter.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-3 px-4">Invoice No</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Paid</th>
                    <th className="py-3 px-4 text-right">Pending Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono-num">
                  {outstanding.map((i) => (
                    <tr key={i.id}>
                      <td className="py-2.5 px-4 font-semibold">{i.invoiceNo}</td>
                      <td className="py-2.5 px-4">{formatDateDDMMYYYY(i.invoiceDate)}</td>
                      <td className="py-2.5 px-4 font-sans font-medium">{i.billedTo.name}</td>
                      <td className="py-2.5 px-4 text-right">₹{formatINR(i.grandTotal, 2)}</td>
                      <td className="py-2.5 px-4 text-right text-emerald-700">₹{formatINR(i.amountPaid, 2)}</td>
                      <td className="py-2.5 px-4 text-right font-bold text-red-700">
                        ₹{formatINR(round2(i.grandTotal - i.amountPaid), 2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
