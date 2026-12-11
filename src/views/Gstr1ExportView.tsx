import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Info, ShieldAlert } from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  AppSettings,
  CompanyProfile,
  CreditDebitNote,
  GSTReturnLog,
  InvoiceWithItems,
} from '../types/gst';
import {
  Gstr1Frequency,
  Gstr1QuarterCode,
  generateGstr1Report,
  getQuarterForMonth,
  getQuarterMonths,
} from '../utils/gstr1Generator';
import { AVAILABLE_FINANCIAL_YEARS } from '../utils/indianStates';
import { formatDateDDMMYYYY, formatINR } from '../utils/numberToWords';
import { round2 } from '../utils/gstEngine';

interface Gstr1ExportViewProps {
  company: CompanyProfile;
  settings: AppSettings;
  invoices: InvoiceWithItems[];
  notes: CreditDebitNote[];
  gstReturnsLog: GSTReturnLog[];
  onLogGstReturn: (log: GSTReturnLog) => Promise<void>;
}

type Gstr1Tab = 'validation' | 'b2b' | 'b2cl' | 'b2cs' | 'notes' | 'sez_exp' | 'nil' | 'hsn' | 'doc';

export const Gstr1ExportView: React.FC<Gstr1ExportViewProps> = ({
  company,
  settings,
  invoices,
  notes,
  gstReturnsLog,
  onLogGstReturn,
}) => {
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    invoices.forEach((i) => {
      if (i.invoiceDate && i.invoiceDate.length >= 7) set.add(i.invoiceDate.slice(0, 7));
    });
    notes.forEach((n) => {
      if (n.noteDate && n.noteDate.length >= 7) set.add(n.noteDate.slice(0, 7));
    });
    set.add('2026-12');
    return Array.from(set).sort().reverse();
  }, [invoices, notes]);

  const [selectedMonth, setSelectedMonth] = useState<string>(availableMonths[0] || '2026-12');
  const defaultQuarter = useMemo(
    () => getQuarterForMonth(availableMonths[0] || '2026-12'),
    [availableMonths]
  );
  const [frequency, setFrequency] = useState<Gstr1Frequency>('Monthly');
  const [selectedQuarterFY, setSelectedQuarterFY] = useState<string>(defaultQuarter.fy);
  const [selectedQuarter, setSelectedQuarter] = useState<Gstr1QuarterCode>(defaultQuarter.quarter);
  const branches = company.stateBranches && company.stateBranches.length > 0
    ? company.stateBranches
    : [
        {
          id: 'default',
          branchLabel: company.stateName,
          stateName: company.stateName,
          stateCode: company.stateCode,
          gstin: company.gstin,
          address: company.address,
        },
      ];
  const [selectedBranchId, setSelectedBranchId] = useState<string>(branches[0].id);
  const activeBranch = branches.find((b) => b.id === selectedBranchId) || branches[0];

  const [activeTab, setActiveTab] = useState<Gstr1Tab>('validation');
  const [jsonNotice, setJsonNotice] = useState('');

  const branchInvoices = useMemo(
    () =>
      invoices.filter((i) => {
        const origin = i.originGstin || company.gstin;
        return origin === activeBranch.gstin;
      }),
    [invoices, activeBranch.gstin, company.gstin]
  );

  const branchCompanySnapshot: CompanyProfile = useMemo(
    () => ({
      ...company,
      gstin: activeBranch.gstin,
      stateCode: activeBranch.stateCode,
      stateName: activeBranch.stateName,
      address: activeBranch.address,
    }),
    [company, activeBranch]
  );

  const filterKey =
    frequency === 'Quarterly' ? `QUARTER:${selectedQuarterFY}:${selectedQuarter}` : selectedMonth;

  const quarterDetails = useMemo(
    () => getQuarterMonths(selectedQuarterFY, selectedQuarter),
    [selectedQuarterFY, selectedQuarter]
  );

  const report = useMemo(
    () => generateGstr1Report(branchCompanySnapshot, settings, branchInvoices, notes, filterKey),
    [branchCompanySnapshot, settings, branchInvoices, notes, filterKey]
  );

  const fileSuffix =
    frequency === 'Quarterly'
      ? `${selectedQuarter}_${selectedQuarterFY}_${report.periodMMYYYY}`
      : report.periodMMYYYY;

  const handleDownloadJson = async () => {
    if (report.errorCount > 0) {
      setActiveTab('validation');
      return;
    }
    const filename = `GSTR1_${branchCompanySnapshot.gstin}_${fileSuffix}.json`;
    const blob = new Blob([JSON.stringify(report.jsonPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);

    await onLogGstReturn({
      id: `gstr1-${Date.now()}`,
      period: frequency === 'Quarterly' ? `${selectedQuarter} (${report.periodMMYYYY})` : report.periodMMYYYY,
      periodLabel: report.periodDescription,
      financialYear: frequency === 'Quarterly' ? selectedQuarterFY : settings.activeFinancialYear,
      returnType: 'GSTR-1',
      schemaVersion: report.schemaVersion,
      generatedAt: new Date().toISOString(),
      invoiceCount: report.totals.invoiceCount,
      noteCount: report.totals.noteCount,
      totalTaxable: report.totals.taxableValue,
      totalTax: report.totals.totalTax,
      errorCount: report.errorCount,
      warningCount: report.warningCount,
      jsonFilename: filename,
      status: report.warningCount > 0 ? 'Prepared with Warnings' : 'Prepared',
    });

    setJsonNotice(
      `Prepared and downloaded ${filename} (${frequency === 'Quarterly' ? `Quarterly QRMP · ${quarterDetails.label}, FP ${report.periodMMYYYY}` : `Monthly FP ${report.periodMMYYYY}`}) for GST Portal Offline Utility import.`
    );
  };

  const handleDownloadGstr1Excel = () => {
    const wb = XLSX.utils.book_new();
    const toSheet = (rows: Array<Record<string, string | number>>, name: string) => {
      const ws = rows.length > 0 ? XLSX.utils.json_to_sheet(rows) : XLSX.utils.aoa_to_sheet([['No entries']]);
      XLSX.utils.book_append_sheet(wb, ws, name);
    };

    toSheet(
      [
        {
          GSTIN: branchCompanySnapshot.gstin,
          FilingFrequency: frequency === 'Quarterly' ? 'Quarterly (QRMP)' : 'Monthly',
          Period: report.periodDescription,
          PortalFilingPeriod_FP: report.periodMMYYYY,
          SchemaVersion: report.schemaVersion,
          ActiveInvoices: report.totals.invoiceCount,
          CancelledInvoices: report.totals.cancelledCount,
          CreditDebitNotes: report.totals.noteCount,
          TotalTaxable: report.totals.taxableValue,
          CGST: report.totals.cgst,
          SGST: report.totals.sgst,
          IGST: report.totals.igst,
          TotalTax: report.totals.totalTax,
          TotalInvoiceValue: report.totals.invoiceValue,
        },
      ],
      'Return Summary'
    );

    toSheet(
      report.sections.b2b.map((i) => ({
        GSTIN: i.billedTo.gstin,
        Receiver: i.billedTo.name,
        InvoiceNo: i.invoiceNo,
        Date: formatDateDDMMYYYY(i.invoiceDate),
        PoS: `${i.placeOfSupplyCode}-${i.placeOfSupplyName}`,
        Taxable: i.taxableTotal,
        CGST: i.cgstTotal,
        SGST: i.sgstTotal,
        IGST: i.igstTotal,
        Total: i.grandTotal,
      })),
      'B2B'
    );
    toSheet(
      report.sections.b2cl.map((i) => ({
        InvoiceNo: i.invoiceNo,
        Date: formatDateDDMMYYYY(i.invoiceDate),
        PoS: `${i.placeOfSupplyCode}-${i.placeOfSupplyName}`,
        Taxable: i.taxableTotal,
        IGST: i.igstTotal,
        Total: i.grandTotal,
      })),
      'B2C Large'
    );
    toSheet(
      report.sections.b2cs.map((i) => ({
        InvoiceNo: i.invoiceNo,
        Date: formatDateDDMMYYYY(i.invoiceDate),
        PoS: `${i.placeOfSupplyCode}-${i.placeOfSupplyName}`,
        SupplyType: i.isInterState ? 'INTER' : 'INTRA',
        Taxable: i.taxableTotal,
        CGST: i.cgstTotal,
        SGST: i.sgstTotal,
        IGST: i.igstTotal,
        Total: i.grandTotal,
      })),
      'B2C Small'
    );
    toSheet(
      [...report.sections.cdnr, ...report.sections.cdnur].map((n) => ({
        Type: n.noteType,
        NoteNo: n.noteNo,
        Date: formatDateDDMMYYYY(n.noteDate),
        OrigInvoice: n.originalInvoiceNo,
        GSTIN: n.customerGstin || 'Unregistered',
        Taxable: n.taxableTotal,
        Tax: round2(n.cgstTotal + n.sgstTotal + n.igstTotal),
        Total: n.grandTotal,
      })),
      'Credit Debit Notes'
    );
    toSheet(
      report.sections.hsn.map((h) => ({
        HSN: h.hsnCode,
        Description: h.description,
        UQC: h.uqc,
        Qty: h.qty,
        Rate: h.gstRate,
        Taxable: h.taxableAmount,
        CGST: h.cgstAmount,
        SGST: h.sgstAmount,
        IGST: h.igstAmount,
        TotalValue: h.totalValue,
      })),
      'HSN Summary'
    );

    XLSX.writeFile(wb, `GSTR1_Review_Report_${branchCompanySnapshot.gstin}_${fileSuffix}.xlsx`);
  };

  const tabs: Array<{ id: Gstr1Tab; label: string }> = [
    { id: 'validation', label: `Validation (${report.errorCount}E / ${report.warningCount}W)` },
    { id: 'b2b', label: `B2B (${report.sections.b2b.length})` },
    { id: 'b2cl', label: `B2C Large (${report.sections.b2cl.length})` },
    { id: 'b2cs', label: `B2C Small (${report.sections.b2cs.length})` },
    { id: 'notes', label: `CDNR/CDNUR (${report.sections.cdnr.length + report.sections.cdnur.length})` },
    { id: 'sez_exp', label: `SEZ & Export (${report.sections.sez.length + report.sections.exp.length})` },
    { id: 'nil', label: `Nil/Exempt (${report.sections.nil.length})` },
    { id: 'hsn', label: `HSN (${report.sections.hsn.length})` },
    { id: 'doc', label: 'Doc Summary' },
  ];

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">GSTR-1 Return Preparation &amp; Portal JSON Export</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Schema <span className="font-mono-num font-semibold">{report.schemaVersion}</span> ·{' '}
            {frequency === 'Quarterly' ? (
              <>
                Quarterly (QRMP) · <span className="font-semibold text-slate-700">{quarterDetails.label}</span> · Portal FP{' '}
                <span className="font-mono-num font-semibold">{report.periodMMYYYY}</span> · Due by 13th of month following quarter
              </>
            ) : (
              <>
                Monthly Period <span className="font-mono-num font-semibold">{report.periodMMYYYY}</span> · Due by{' '}
                {settings.compliance.gstr1DueDay}th of next month
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Monthly vs Quarterly (QRMP) Switcher */}
          <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setFrequency('Monthly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                frequency === 'Monthly' ? 'bg-white text-[#0F294A] shadow-sm' : 'text-slate-600'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setFrequency('Quarterly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                frequency === 'Quarterly' ? 'bg-white text-[#0F294A] shadow-sm' : 'text-slate-600'
              }`}
            >
              Quarterly (QRMP)
            </button>
          </div>

          {branches.length > 1 && (
            <select
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.stateName} ({b.gstin})
                </option>
              ))}
            </select>
          )}

          {frequency === 'Monthly' ? (
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white font-mono-num"
            >
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  Month: {m}
                </option>
              ))}
              <option value="ALL">All Periods (Combined Review)</option>
            </select>
          ) : (
            <div className="flex items-center gap-2">
              <select
                value={selectedQuarterFY}
                onChange={(e) => setSelectedQuarterFY(e.target.value)}
                className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white font-mono-num"
              >
                {AVAILABLE_FINANCIAL_YEARS.map((fy) => (
                  <option key={fy} value={fy}>
                    FY {fy}
                  </option>
                ))}
              </select>
              <select
                value={selectedQuarter}
                onChange={(e) => setSelectedQuarter(e.target.value as Gstr1QuarterCode)}
                className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
              >
                {(['Q1', 'Q2', 'Q3', 'Q4'] as Gstr1QuarterCode[]).map((q) => {
                  const info = getQuarterMonths(selectedQuarterFY, q);
                  return (
                    <option key={q} value={q}>
                      {info.label}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={handleDownloadGstr1Excel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer min-h-[40px]"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
            <span>GSTR-1 Excel Report</span>
          </button>

          <button
            type="button"
            disabled={report.errorCount > 0}
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163A66] disabled:opacity-50 cursor-pointer min-h-[40px]"
          >
            <Download className="w-4 h-4" />
            <span>Download GSTR-1 Portal JSON</span>
          </button>
        </div>
      </div>

      {/* Portal Disclaimer Banner */}
      <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-700 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-[#0F294A] shrink-0 mt-0.5" />
        <div>
          <strong>Important GST Portal Note:</strong> The Excel export is for offline review and reconciliation only. Use the{' '}
          <strong>Download GSTR-1 Portal JSON</strong> button to generate the official JSON file for upload into the GSTN GSTR-1
          Offline Utility / GST Portal (<span className="font-mono-num">gst.gov.in</span>). This software prepares and validates files;
          it does not auto-file returns.
        </div>
      </div>

      {jsonNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{jsonNotice}</span>
        </div>
      )}

      {/* Period Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500">Active Invoices</div>
          <div className="text-lg font-bold text-slate-900 font-mono-num mt-0.5">
            {report.totals.invoiceCount}
            {report.totals.cancelledCount > 0 && (
              <span className="text-xs font-normal text-red-700 ml-1">({report.totals.cancelledCount} canc.)</span>
            )}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500">Total Taxable Value</div>
          <div className="text-lg font-bold text-slate-900 font-mono-num mt-0.5">
            ₹{formatINR(report.totals.taxableValue, 2)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500">CGST + SGST</div>
          <div className="text-lg font-bold text-slate-900 font-mono-num mt-0.5">
            ₹{formatINR(report.totals.cgst + report.totals.sgst, 2)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500">IGST</div>
          <div className="text-lg font-bold text-[#0F294A] font-mono-num mt-0.5">
            ₹{formatINR(report.totals.igst, 2)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500">Export Readiness</div>
          <div
            className={`text-sm font-bold mt-1 ${
              report.errorCount > 0 ? 'text-red-700' : report.warningCount > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {report.errorCount > 0
              ? `${report.errorCount} Blocking Errors`
              : report.warningCount > 0
              ? `Ready (${report.warningCount} Warnings)`
              : 'Validated & Ready'}
          </div>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center gap-1 p-2 border-b border-slate-200 overflow-x-auto bg-slate-50">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === t.id ? 'bg-[#0F294A] text-white' : 'text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-4">
          {activeTab === 'validation' && (
            <div className="space-y-2.5">
              {report.validationIssues.length === 0 ? (
                <div className="p-6 text-center text-emerald-700 text-sm font-medium flex flex-col items-center gap-2">
                  <CheckCircle2 className="w-6 h-6" />
                  <span>All GSTINs, HSN codes, tax calculations, and invoice numbers passed CGST Rule 46 validation!</span>
                </div>
              ) : (
                report.validationIssues.map((iss, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-lg border text-xs flex items-start justify-between gap-3 ${
                      iss.severity === 'error'
                        ? 'bg-red-50 border-red-200 text-red-900'
                        : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {iss.severity === 'error' ? (
                        <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div className="font-bold">
                          {iss.documentNo ? `Doc ${iss.documentNo} · ` : ''}
                          {iss.field || iss.code}
                        </div>
                        <div>{iss.message}</div>
                      </div>
                    </div>
                    {iss.legalRef && <span className="text-[11px] font-mono-num shrink-0">{iss.legalRef}</span>}
                  </div>
                ))
              )}
            </div>
          )}

          {(activeTab === 'b2b' || activeTab === 'b2cl' || activeTab === 'b2cs' || activeTab === 'sez_exp' || activeTab === 'nil') && (
            <div className="overflow-x-auto">
              {(() => {
                const list =
                  activeTab === 'b2b'
                    ? report.sections.b2b
                    : activeTab === 'b2cl'
                    ? report.sections.b2cl
                    : activeTab === 'b2cs'
                    ? report.sections.b2cs
                    : activeTab === 'sez_exp'
                    ? [...report.sections.sez, ...report.sections.exp]
                    : report.sections.nil;
                if (list.length === 0) {
                  return (
                    <p className="text-xs text-slate-500 py-6 text-center">
                      No invoices in this GSTR-1 table for {report.periodDescription}.
                    </p>
                  );
                }
                return (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-600 font-semibold">
                        <th className="py-2 px-3">Invoice No</th>
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Customer / GSTIN</th>
                        <th className="py-2 px-3">PoS</th>
                        <th className="py-2 px-3">Table</th>
                        <th className="py-2 px-3 text-right">Taxable</th>
                        <th className="py-2 px-3 text-right">CGST</th>
                        <th className="py-2 px-3 text-right">SGST</th>
                        <th className="py-2 px-3 text-right">IGST</th>
                        <th className="py-2 px-3 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono-num">
                      {list.map((inv) => (
                        <tr key={inv.id}>
                          <td className="py-2 px-3 font-semibold">{inv.invoiceNo}</td>
                          <td className="py-2 px-3">{formatDateDDMMYYYY(inv.invoiceDate)}</td>
                          <td className="py-2 px-3 font-sans">
                            <div className="font-medium">{inv.billedTo.name}</div>
                            <div className="font-mono-num text-[11px] text-slate-500">
                              {inv.billedTo.gstin || 'Unregistered'}
                            </div>
                          </td>
                          <td className="py-2 px-3">{inv.placeOfSupplyCode}</td>
                          <td className="py-2 px-3">{inv.supplyType}</td>
                          <td className="py-2 px-3 text-right">₹{formatINR(inv.taxableTotal, 2)}</td>
                          <td className="py-2 px-3 text-right">₹{formatINR(inv.cgstTotal, 2)}</td>
                          <td className="py-2 px-3 text-right">₹{formatINR(inv.sgstTotal, 2)}</td>
                          <td className="py-2 px-3 text-right">₹{formatINR(inv.igstTotal, 2)}</td>
                          <td className="py-2 px-3 text-right font-bold">₹{formatINR(inv.grandTotal, 2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          )}

          {activeTab === 'notes' && (
            <div className="overflow-x-auto">
              {[...report.sections.cdnr, ...report.sections.cdnur].length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No Credit/Debit Notes in this period.</p>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2 px-3">Table</th>
                      <th className="py-2 px-3">Note No</th>
                      <th className="py-2 px-3">Type</th>
                      <th className="py-2 px-3">Orig. Invoice</th>
                      <th className="py-2 px-3">Customer</th>
                      <th className="py-2 px-3 text-right">Taxable</th>
                      <th className="py-2 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono-num">
                    {[...report.sections.cdnr, ...report.sections.cdnur].map((n) => (
                      <tr key={n.id}>
                        <td className="py-2 px-3">
                          {n.customerType === 'Registered' || n.customerType === 'SEZ' ? 'CDNR' : 'CDNUR'}
                        </td>
                        <td className="py-2 px-3 font-semibold">{n.noteNo}</td>
                        <td className="py-2 px-3">{n.noteType}</td>
                        <td className="py-2 px-3">{n.originalInvoiceNo}</td>
                        <td className="py-2 px-3 font-sans">{n.customerName}</td>
                        <td className="py-2 px-3 text-right">₹{formatINR(n.taxableTotal, 2)}</td>
                        <td className="py-2 px-3 text-right font-bold">₹{formatINR(n.grandTotal, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'hsn' && (
            <div className="overflow-x-auto">
              {report.sections.hsn.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">No HSN entries for this period.</p>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-600 font-semibold">
                      <th className="py-2 px-3">HSN/SAC</th>
                      <th className="py-2 px-3">UQC</th>
                      <th className="py-2 px-3 text-right">Qty</th>
                      <th className="py-2 px-3 text-right">Rate</th>
                      <th className="py-2 px-3 text-right">Taxable</th>
                      <th className="py-2 px-3 text-right">CGST</th>
                      <th className="py-2 px-3 text-right">SGST</th>
                      <th className="py-2 px-3 text-right">IGST</th>
                      <th className="py-2 px-3 text-right">Total Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono-num">
                    {report.sections.hsn.map((h) => (
                      <tr key={`${h.hsnCode}-${h.gstRate}-${h.uqc}`}>
                        <td className="py-2 px-3 font-semibold">{h.hsnCode}</td>
                        <td className="py-2 px-3">{h.uqc}</td>
                        <td className="py-2 px-3 text-right">{formatINR(h.qty, 2)}</td>
                        <td className="py-2 px-3 text-right">{h.gstRate}%</td>
                        <td className="py-2 px-3 text-right">₹{formatINR(h.taxableAmount, 2)}</td>
                        <td className="py-2 px-3 text-right">₹{formatINR(h.cgstAmount, 2)}</td>
                        <td className="py-2 px-3 text-right">₹{formatINR(h.sgstAmount, 2)}</td>
                        <td className="py-2 px-3 text-right">₹{formatINR(h.igstAmount, 2)}</td>
                        <td className="py-2 px-3 text-right font-bold">₹{formatINR(h.totalValue, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'doc' && (
            <div className="space-y-3 text-xs">
              <div className="font-semibold text-slate-800">Table 13 — Documents Issued Summary</div>
              <pre className="p-3 rounded-lg bg-slate-900 text-slate-100 overflow-x-auto font-mono-num text-[11px]">
                {JSON.stringify((report.jsonPayload.doc_issue as unknown) || { doc_det: [] }, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </div>

      {/* History of Prepared GSTR-1 Files */}
      {gstReturnsLog.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 text-sm font-bold text-slate-900">
            Prepared GSTR-1 Export Log
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4">Prepared At</th>
                  <th className="py-2.5 px-4">Period</th>
                  <th className="py-2.5 px-4">Filename</th>
                  <th className="py-2.5 px-4 text-right">Invoices</th>
                  <th className="py-2.5 px-4 text-right">Total Tax</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono-num">
                {gstReturnsLog.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4">{new Date(log.generatedAt).toLocaleString()}</td>
                    <td className="py-2.5 px-4">{log.period}</td>
                    <td className="py-2.5 px-4">{log.jsonFilename}</td>
                    <td className="py-2.5 px-4 text-right">{log.invoiceCount}</td>
                    <td className="py-2.5 px-4 text-right">₹{formatINR(log.totalTax, 2)}</td>
                    <td className="py-2.5 px-4 font-sans font-semibold text-emerald-700">{log.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
