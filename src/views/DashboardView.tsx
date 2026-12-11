import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  FilePlus2,
  FileText,
  IndianRupee,
  MapPin,
  Receipt,
  TrendingUp,
} from 'lucide-react';
import { CompanyProfile, InvoiceWithItems } from '../types/gst';
import { AVAILABLE_FINANCIAL_YEARS, formatStateLabel } from '../utils/indianStates';
import { formatDateDDMMYYYY, formatINR } from '../utils/numberToWords';
import { round2 } from '../utils/gstEngine';

interface DashboardViewProps {
  company: CompanyProfile;
  invoices: InvoiceWithItems[];
  activeFY: string;
  onChangeFY: (fy: string) => void;
  onCreateInvoice: () => void;
  onPreviewInvoice: (inv: InvoiceWithItems) => void;
  onNavigate: (tab: string) => void;
}

const FY_MONTHS = [
  { monthNum: '04', label: 'Apr' },
  { monthNum: '05', label: 'May' },
  { monthNum: '06', label: 'Jun' },
  { monthNum: '07', label: 'Jul' },
  { monthNum: '08', label: 'Aug' },
  { monthNum: '09', label: 'Sep' },
  { monthNum: '10', label: 'Oct' },
  { monthNum: '11', label: 'Nov' },
  { monthNum: '12', label: 'Dec' },
  { monthNum: '01', label: 'Jan' },
  { monthNum: '02', label: 'Feb' },
  { monthNum: '03', label: 'Mar' },
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  company,
  invoices,
  activeFY,
  onChangeFY,
  onCreateInvoice,
  onPreviewInvoice,
  onNavigate,
}) => {
  const [originStateFilter, setOriginStateFilter] = useState<string>('ALL');
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  const fyInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (inv.financialYear !== activeFY) return false;
      if (originStateFilter !== 'ALL') {
        const invOrigin = inv.originStateCode || company.stateCode;
        if (invOrigin !== originStateFilter) return false;
      }
      return true;
    });
  }, [invoices, activeFY, originStateFilter, company.stateCode]);

  const activeInvoices = useMemo(() => fyInvoices.filter((i) => i.status === 'Active'), [fyInvoices]);

  const metrics = useMemo(() => {
    let totalSales = 0;
    let totalTaxable = 0;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    let cess = 0;
    let pending = 0;
    let intraCount = 0;
    let interCount = 0;

    for (const inv of activeInvoices) {
      totalSales += inv.grandTotal;
      totalTaxable += inv.taxableTotal;
      cgst += inv.cgstTotal;
      sgst += inv.sgstTotal;
      igst += inv.igstTotal;
      cess += inv.cessTotal;
      pending += Math.max(0, inv.grandTotal - inv.amountPaid);
      if (inv.isInterState) interCount++;
      else intraCount++;
    }

    return {
      totalSales: round2(totalSales),
      totalTaxable: round2(totalTaxable),
      totalGst: round2(cgst + sgst + igst + cess),
      cgst: round2(cgst),
      sgst: round2(sgst),
      igst: round2(igst),
      totalInvoices: fyInvoices.length,
      activeCount: activeInvoices.length,
      cancelledCount: fyInvoices.length - activeInvoices.length,
      pendingPayments: round2(pending),
      intraCount,
      interCount,
    };
  }, [activeInvoices, fyInvoices]);

  // Monthly Sales Report across Apr-Mar of selected FY
  const monthlyData = useMemo(() => {
    const startYear = Number(activeFY.split('-')[0]) || 2026;
    return FY_MONTHS.map((m) => {
      const mInt = Number(m.monthNum);
      const calYear = mInt >= 4 ? startYear : startYear + 1;
      const prefix = `${calYear}-${m.monthNum}`;
      const rows = activeInvoices.filter((i) => i.invoiceDate.startsWith(prefix));
      const sales = round2(rows.reduce((s, i) => s + i.grandTotal, 0));
      const gst = round2(rows.reduce((s, i) => s + i.cgstTotal + i.sgstTotal + i.igstTotal, 0));
      return {
        ...m,
        prefix,
        count: rows.length,
        sales,
        gst,
        taxable: round2(sales - gst),
      };
    });
  }, [activeInvoices, activeFY]);

  const maxMonthlySales = Math.max(1000, ...monthlyData.map((d) => d.sales));

  // Financial Year comparison
  const fyComparison = useMemo(() => {
    return AVAILABLE_FINANCIAL_YEARS.map((fy) => {
      const list = invoices.filter((i) => i.financialYear === fy && i.status === 'Active');
      return {
        fy,
        count: list.length,
        sales: round2(list.reduce((s, i) => s + i.grandTotal, 0)),
        gst: round2(list.reduce((s, i) => s + i.cgstTotal + i.sgstTotal + i.igstTotal, 0)),
      };
    });
  }, [invoices]);

  // Multi-State Place-of-Supply Summary
  const stateBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { code: string; name: string; count: number; sales: number; gst: number; isInter: boolean }
    >();
    for (const inv of activeInvoices) {
      const code = inv.placeOfSupplyCode;
      const prev = map.get(code) || {
        code,
        name: inv.placeOfSupplyName,
        count: 0,
        sales: 0,
        gst: 0,
        isInter: inv.isInterState,
      };
      prev.count += 1;
      prev.sales = round2(prev.sales + inv.grandTotal);
      prev.gst = round2(prev.gst + inv.cgstTotal + inv.sgstTotal + inv.igstTotal);
      map.set(code, prev);
    }
    return Array.from(map.values()).sort((a, b) => b.sales - a.sales);
  }, [activeInvoices]);

  const recentInvoices = fyInvoices.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* Top Toolbar: FY & Multi-State Branch Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{company.name} — Business Overview</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            GSTIN <span className="font-mono-num font-medium text-slate-700">{company.gstin}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            {formatStateLabel(company.stateCode)}
            <span className="mx-1.5" aria-hidden="true">·</span>
            FY {activeFY}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {company.stateBranches && company.stateBranches.length > 1 && (
            <select
              value={originStateFilter}
              onChange={(e) => setOriginStateFilter(e.target.value)}
              aria-label="Filter by Billing State Branch"
              className="px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0F294A] min-h-[40px]"
            >
              <option value="ALL">All Origin States ({company.stateBranches.length})</option>
              {company.stateBranches.map((b) => (
                <option key={b.id} value={b.stateCode}>
                  {b.stateName} ({b.stateCode}) — {b.gstin}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {AVAILABLE_FINANCIAL_YEARS.map((fy) => (
              <button
                key={fy}
                type="button"
                onClick={() => onChangeFY(fy)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeFY === fy
                    ? 'bg-[#0F294A] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {fy}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onCreateInvoice}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163A66] transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>New Tax Invoice</span>
          </button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Sales (Gross)</span>
            <IndianRupee className="w-4 h-4 text-[#0F294A]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono-num">
            ₹{formatINR(metrics.totalSales, 2)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono-num">
            Taxable: ₹{formatINR(metrics.totalTaxable, 2)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total GST Collected</span>
            <TrendingUp className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700 font-mono-num">
            ₹{formatINR(metrics.totalGst, 2)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 font-mono-num">
            CGST ₹{formatINR(metrics.cgst, 0)} · SGST ₹{formatINR(metrics.sgst, 0)} · IGST ₹{formatINR(metrics.igst, 0)}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Total Invoices (FY {activeFY})</span>
            <Receipt className="w-4 h-4 text-[#0F294A]" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono-num">{metrics.totalInvoices}</div>
          <div className="mt-1.5 text-xs text-slate-500">
            {metrics.intraCount} Intra-State · {metrics.interCount} Inter-State
            {metrics.cancelledCount > 0 ? ` · ${metrics.cancelledCount} Cancelled` : ''}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pending Payments</span>
            <FileText className="w-4 h-4 text-red-700" />
          </div>
          <div
            className={`mt-2 text-2xl font-bold font-mono-num ${
              metrics.pendingPayments > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            ₹{formatINR(metrics.pendingPayments, 2)}
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            {metrics.pendingPayments > 0 ? 'Receivables outstanding' : 'All active invoices settled'}
          </div>
        </div>
      </div>

      {/* GST Component Split Strip (CGST / SGST / IGST) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">CGST Collected (Intra-State)</div>
            <div className="text-lg font-bold text-slate-900 font-mono-num mt-1">₹{formatINR(metrics.cgst, 2)}</div>
          </div>
          <span className="text-xs font-medium text-slate-500">Central Tax</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">SGST / UTGST Collected</div>
            <div className="text-lg font-bold text-slate-900 font-mono-num mt-1">₹{formatINR(metrics.sgst, 2)}</div>
          </div>
          <span className="text-xs font-medium text-slate-500">State Tax</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-slate-500">IGST Collected (Inter-State / SEZ)</div>
            <div className="text-lg font-bold text-[#0F294A] font-mono-num mt-1">₹{formatINR(metrics.igst, 2)}</div>
          </div>
          <span className="text-xs font-medium text-slate-500">Integrated Tax</span>
        </div>
      </div>

      {/* Charts & Multi-State Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Monthly Sales Bar Chart */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Monthly Sales Report (FY {activeFY})</h3>
              <p className="text-xs text-slate-500">Taxable Value vs GST Tax across April–March</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#0F294A]" /> Taxable Value
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> GST Collected
              </span>
            </div>
          </div>

          <div className="h-56 flex items-end gap-2 pt-6 pb-2 border-b border-slate-200">
            {monthlyData.map((d) => {
              const totalH = Math.round((d.sales / maxMonthlySales) * 165);
              const gstH = d.sales > 0 ? Math.max(2, Math.round((d.gst / d.sales) * totalH)) : 0;
              const taxH = Math.max(0, totalH - gstH);
              const isHovered = hoveredMonth === d.monthNum;

              return (
                <div
                  key={d.monthNum}
                  onMouseEnter={() => setHoveredMonth(d.monthNum)}
                  onMouseLeave={() => setHoveredMonth(null)}
                  className="flex-1 flex flex-col items-center justify-end h-full relative group"
                >
                  {isHovered && d.sales > 0 && (
                    <div className="absolute -top-2 z-10 bg-slate-900 text-white text-[11px] px-2.5 py-1.5 rounded-lg shadow-md whitespace-nowrap pointer-events-none font-mono-num">
                      {d.label}: ₹{formatINR(d.sales, 0)} ({d.count} inv)
                    </div>
                  )}
                  <div className="w-full max-w-[28px] flex flex-col justify-end rounded-t-md overflow-hidden transition-opacity">
                    {gstH > 0 && <div style={{ height: `${gstH}px` }} className="w-full bg-emerald-600" />}
                    {taxH > 0 && <div style={{ height: `${taxH}px` }} className="w-full bg-[#0F294A]" />}
                    {d.sales === 0 && <div className="w-full h-[2px] bg-slate-200" />}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-2 pt-2">
            {monthlyData.map((d) => (
              <div key={d.monthNum} className="flex-1 text-center text-[11px] font-medium text-slate-500">
                {d.label}
              </div>
            ))}
          </div>
        </div>

        {/* Multi-State Place-of-Supply & FY Summary */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-5">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-900">Multi-State Sales Breakdown</h3>
              <MapPin className="w-4 h-4 text-[#0F294A]" />
            </div>
            {stateBreakdown.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No active invoices recorded for FY {activeFY} yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {stateBreakdown.slice(0, 5).map((st) => (
                  <div key={st.code} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-semibold text-slate-800">
                        {st.name} ({st.code})
                      </div>
                      <div className="text-slate-500">
                        {st.count} invoice{st.count > 1 ? 's' : ''} · {st.isInter ? 'Inter-State IGST' : 'Intra-State CGST+SGST'}
                      </div>
                    </div>
                    <div className="text-right font-mono-num">
                      <div className="font-bold text-slate-900">₹{formatINR(st.sales, 0)}</div>
                      <div className="text-emerald-700">Tax ₹{formatINR(st.gst, 0)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200">
            <h4 className="text-xs font-bold text-slate-700 mb-2">Financial Year Comparison</h4>
            <div className="space-y-1.5">
              {fyComparison.map((row) => (
                <div
                  key={row.fy}
                  className={`flex items-center justify-between text-xs px-2 py-1 rounded ${
                    row.fy === activeFY ? 'bg-slate-100 font-semibold text-slate-900' : 'text-slate-600'
                  }`}
                >
                  <span>FY {row.fy}</span>
                  <span className="font-mono-num">
                    {row.count} inv · ₹{formatINR(row.sales, 0)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Recent Invoices Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Recent Tax Invoices</h3>
            <p className="text-xs text-slate-500">Latest billing activity for FY {activeFY}</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('register')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F294A] hover:underline cursor-pointer"
          >
            <span>View Full Register</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentInvoices.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-slate-600">No invoices found in FY {activeFY}.</p>
            <button
              type="button"
              onClick={onCreateInvoice}
              className="mt-3 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163A66] cursor-pointer"
            >
              Create First GST Invoice
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Invoice No</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Place of Supply</th>
                  <th className="py-3 px-4 text-right">Taxable</th>
                  <th className="py-3 px-4 text-right">GST</th>
                  <th className="py-3 px-4 text-right">Grand Total</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentInvoices.map((inv) => {
                  const gstAmt = round2(inv.cgstTotal + inv.sgstTotal + inv.igstTotal);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                        {inv.invoiceNo}
                        {inv.isSample && (
                          <span className="ml-1.5 text-[10px] font-normal text-slate-400">(Sample)</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono-num text-slate-600 whitespace-nowrap">
                        {formatDateDDMMYYYY(inv.invoiceDate)}
                      </td>
                      <td className="py-3 px-4 text-slate-800 max-w-[220px] truncate">{inv.billedTo.name}</td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {inv.placeOfSupplyName} ({inv.placeOfSupplyCode}) ·{' '}
                        <span className="font-medium text-slate-700">{inv.isInterState ? 'IGST' : 'CGST+SGST'}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                        ₹{formatINR(inv.taxableTotal, 2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-slate-700">₹{formatINR(gstAmt, 2)}</td>
                      <td className="py-3 px-4 text-right font-mono-num font-bold text-slate-900">
                        ₹{formatINR(inv.grandTotal, 2)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {inv.status === 'Cancelled' ? (
                          <span className="text-red-700 font-semibold">Cancelled</span>
                        ) : inv.paymentStatus === 'Paid' ? (
                          <span className="text-emerald-700 font-semibold">Paid</span>
                        ) : inv.paymentStatus === 'Partial' ? (
                          <span className="text-amber-700 font-semibold">Partial</span>
                        ) : (
                          <span className="text-red-700 font-semibold">Unpaid</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onPreviewInvoice(inv)}
                          className="text-xs font-semibold text-[#0F294A] hover:underline cursor-pointer"
                        >
                          View / PDF
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
