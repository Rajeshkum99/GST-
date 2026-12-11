import React, { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Scale } from 'lucide-react';
import { AppSettings, CreditDebitNote, InvoiceWithItems, PurchaseBill } from '../types/gst';
import { buildHsnSummary, round2 } from '../utils/gstEngine';
import { formatDateDDMMYYYY, formatINR } from '../utils/numberToWords';

interface Gstr1ReportsViewProps {
  settings: AppSettings;
  invoices: InvoiceWithItems[];
  purchases: PurchaseBill[];
  notes: CreditDebitNote[];
}

export const GstReportsView: React.FC<Gstr1ReportsViewProps> = ({ settings, invoices, purchases, notes }) => {
  const [regTab, setRegTab] = useState<'summary' | 'cgst' | 'sgst' | 'igst' | 'hsn' | 'compliance'>('summary');

  const activeInvoices = useMemo(() => invoices.filter((i) => i.status === 'Active'), [invoices]);
  const activeNotes = useMemo(() => notes.filter((n) => n.status === 'Active'), [notes]);

  const outTotals = useMemo(() => {
    const invCgst = activeInvoices.reduce((s, i) => s + i.cgstTotal, 0);
    const invSgst = activeInvoices.reduce((s, i) => s + i.sgstTotal, 0);
    const invIgst = activeInvoices.reduce((s, i) => s + i.igstTotal, 0);
    const invTaxable = activeInvoices.reduce((s, i) => s + i.taxableTotal, 0);

    let noteAdjCgst = 0;
    let noteAdjSgst = 0;
    let noteAdjIgst = 0;
    let noteAdjTaxable = 0;
    for (const n of activeNotes) {
      const sign = n.noteType === 'Credit' ? -1 : 1;
      noteAdjCgst += sign * n.cgstTotal;
      noteAdjSgst += sign * n.sgstTotal;
      noteAdjIgst += sign * n.igstTotal;
      noteAdjTaxable += sign * n.taxableTotal;
    }

    return {
      taxable: round2(invTaxable + noteAdjTaxable),
      cgst: round2(invCgst + noteAdjCgst),
      sgst: round2(invSgst + noteAdjSgst),
      igst: round2(invIgst + noteAdjIgst),
    };
  }, [activeInvoices, activeNotes]);

  const itcTotals = useMemo(() => {
    const elig = purchases.filter((p) => p.itcEligible);
    return {
      taxable: round2(elig.reduce((s, p) => s + p.taxableTotal, 0)),
      cgst: round2(elig.reduce((s, p) => s + p.cgstTotal, 0)),
      sgst: round2(elig.reduce((s, p) => s + p.sgstTotal, 0)),
      igst: round2(elig.reduce((s, p) => s + p.igstTotal, 0)),
    };
  }, [purchases]);

  const hsnSummary = useMemo(() => buildHsnSummary(activeInvoices.flatMap((i) => i.items)), [activeInvoices]);

  const legalProvisions = [
    {
      section: 'CGST Section 15',
      title: 'Value of Taxable Supply',
      rule: 'Transaction value excludes GST, includes incidental expenses/packing, and deducts permissible trade discounts recorded on the invoice.',
      status: 'Enforced automatically on all line-item discounts & taxable totals',
    },
    {
      section: 'CGST Section 16',
      title: 'Eligibility & Conditions for Input Tax Credit (ITC)',
      rule: 'Tracks eligible supplier GSTIN purchase bills separately from ineligible supplies to compute net CGST/SGST/IGST payable.',
      status: `₹${formatINR(itcTotals.cgst + itcTotals.sgst + itcTotals.igst, 2)} eligible ITC tracked`,
    },
    {
      section: 'CGST Section 31 & Rule 46',
      title: 'Tax Invoice & Mandatory Particulars',
      rule: 'Sequential invoice numbering (≤16 chars), Supplier & Recipient GSTIN, HSN/SAC, Place of Supply, Taxable Value, Rate & Tax split, and Signature.',
      status: `HSN min ${settings.compliance.hsnMinDigitsUnder5Cr} digits (<₹5Cr) / ${settings.compliance.hsnMinDigitsAbove5Cr} digits (≥₹5Cr)`,
    },
    {
      section: 'CGST Section 34',
      title: 'Credit and Debit Notes',
      rule: 'Every Credit/Debit Note links to original invoice number & date and adjusts outward tax liability in GSTR-1 CDNR/CDNUR.',
      status: `${activeNotes.length} linked notes recorded`,
    },
    {
      section: 'CGST Rule 48(4)',
      title: 'E-Invoicing (IRN & Signed QR)',
      rule: `Mandatory for taxpayers with AATO exceeding configurable threshold (currently ₹${settings.compliance.eInvoiceTurnoverCrores} Crore). Authentic IRN & QR displayed only when entered.`,
      status: 'Zero synthetic IRN/QR generation enforced',
    },
    {
      section: 'CGST Rule 138',
      title: 'E-Way Bill Movement',
      rule: `Required for movement of goods exceeding configurable consignment threshold (currently ₹${formatINR(settings.compliance.eWayBillThreshold, 0)}).`,
      status: 'NIC E-Way Bill JSON & Part-A/Part-B integrated',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">GST Registers, Liability &amp; Statutory Compliance</h2>
          <p className="text-xs text-slate-500">
            Compliance Rules Effective Date: <span className="font-mono-num font-semibold">{settings.compliance.effectiveDate}</span>
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {[
            { id: 'summary', label: 'GST Liability & ITC' },
            { id: 'cgst', label: 'CGST Register' },
            { id: 'sgst', label: 'SGST Register' },
            { id: 'igst', label: 'IGST Register' },
            { id: 'hsn', label: 'HSN Summary' },
            { id: 'compliance', label: 'CGST Law & Rules' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setRegTab(t.id as typeof regTab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                regTab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {regTab === 'summary' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">GST Component Ledger</th>
                  <th className="py-3 px-4 text-right">Taxable Value</th>
                  <th className="py-3 px-4 text-right">CGST</th>
                  <th className="py-3 px-4 text-right">SGST</th>
                  <th className="py-3 px-4 text-right">IGST</th>
                  <th className="py-3 px-4 text-right">Total GST</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono-num">
                <tr>
                  <td className="py-3 px-4 font-sans font-semibold text-slate-900">
                    Output Liability (Sales + Debit Notes − Credit Notes)
                  </td>
                  <td className="py-3 px-4 text-right">₹{formatINR(outTotals.taxable, 2)}</td>
                  <td className="py-3 px-4 text-right">₹{formatINR(outTotals.cgst, 2)}</td>
                  <td className="py-3 px-4 text-right">₹{formatINR(outTotals.sgst, 2)}</td>
                  <td className="py-3 px-4 text-right">₹{formatINR(outTotals.igst, 2)}</td>
                  <td className="py-3 px-4 text-right font-bold">
                    ₹{formatINR(outTotals.cgst + outTotals.sgst + outTotals.igst, 2)}
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-sans font-semibold text-emerald-700">
                    Eligible Input Tax Credit (CGST Sec 16 Purchases)
                  </td>
                  <td className="py-3 px-4 text-right">₹{formatINR(itcTotals.taxable, 2)}</td>
                  <td className="py-3 px-4 text-right text-emerald-700">₹{formatINR(itcTotals.cgst, 2)}</td>
                  <td className="py-3 px-4 text-right text-emerald-700">₹{formatINR(itcTotals.sgst, 2)}</td>
                  <td className="py-3 px-4 text-right text-emerald-700">₹{formatINR(itcTotals.igst, 2)}</td>
                  <td className="py-3 px-4 text-right font-bold text-emerald-700">
                    ₹{formatINR(itcTotals.cgst + itcTotals.sgst + itcTotals.igst, 2)}
                  </td>
                </tr>
                <tr className="bg-slate-50 font-bold">
                  <td className="py-3 px-4 font-sans text-slate-900">Net GST Payable / (ITC Carry Forward)</td>
                  <td className="py-3 px-4 text-right">-</td>
                  <td className="py-3 px-4 text-right">₹{formatINR(round2(outTotals.cgst - itcTotals.cgst), 2)}</td>
                  <td className="py-3 px-4 text-right">₹{formatINR(round2(outTotals.sgst - itcTotals.sgst), 2)}</td>
                  <td className="py-3 px-4 text-right">₹{formatINR(round2(outTotals.igst - itcTotals.igst), 2)}</td>
                  <td className="py-3 px-4 text-right text-[#0F294A]">
                    ₹
                    {formatINR(
                      round2(
                        outTotals.cgst +
                          outTotals.sgst +
                          outTotals.igst -
                          (itcTotals.cgst + itcTotals.sgst + itcTotals.igst)
                      ),
                      2
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(regTab === 'cgst' || regTab === 'sgst' || regTab === 'igst') && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Invoice No</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">GSTIN</th>
                  <th className="py-3 px-4 text-right">Taxable Value</th>
                  <th className="py-3 px-4 text-right">{regTab.toUpperCase()} Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono-num">
                {activeInvoices
                  .filter((i) =>
                    regTab === 'cgst' ? i.cgstTotal > 0 : regTab === 'sgst' ? i.sgstTotal > 0 : i.igstTotal > 0
                  )
                  .map((i) => (
                    <tr key={i.id}>
                      <td className="py-2.5 px-4 font-semibold">{i.invoiceNo}</td>
                      <td className="py-2.5 px-4">{formatDateDDMMYYYY(i.invoiceDate)}</td>
                      <td className="py-2.5 px-4 font-sans">{i.billedTo.name}</td>
                      <td className="py-2.5 px-4">{i.billedTo.gstin || 'Unregistered'}</td>
                      <td className="py-2.5 px-4 text-right">₹{formatINR(i.taxableTotal, 2)}</td>
                      <td className="py-2.5 px-4 text-right font-bold">
                        ₹
                        {formatINR(
                          regTab === 'cgst' ? i.cgstTotal : regTab === 'sgst' ? i.sgstTotal : i.igstTotal,
                          2
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {regTab === 'hsn' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">HSN/SAC</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">UQC</th>
                  <th className="py-3 px-4 text-right">Qty</th>
                  <th className="py-3 px-4 text-right">Rate</th>
                  <th className="py-3 px-4 text-right">Taxable</th>
                  <th className="py-3 px-4 text-right">Total Tax</th>
                  <th className="py-3 px-4 text-right">Total Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono-num">
                {hsnSummary.map((h) => (
                  <tr key={`${h.hsnCode}-${h.gstRate}`}>
                    <td className="py-2.5 px-4 font-semibold">{h.hsnCode}</td>
                    <td className="py-2.5 px-4 font-sans">{h.description}</td>
                    <td className="py-2.5 px-4">{h.uqc}</td>
                    <td className="py-2.5 px-4 text-right">{formatINR(h.qty, 2)}</td>
                    <td className="py-2.5 px-4 text-right">{h.gstRate}%</td>
                    <td className="py-2.5 px-4 text-right">₹{formatINR(h.taxableAmount, 2)}</td>
                    <td className="py-2.5 px-4 text-right">₹{formatINR(h.totalTax, 2)}</td>
                    <td className="py-2.5 px-4 text-right font-bold">₹{formatINR(h.totalValue, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {regTab === 'compliance' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {legalProvisions.map((p) => (
            <div key={p.section} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F294A]">
                  <Scale className="w-3.5 h-3.5" />
                  {p.section}
                </span>
                <BookOpen className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="text-sm font-bold text-slate-900">{p.title}</div>
              <p className="text-xs text-slate-600 leading-relaxed">{p.rule}</p>
              <div className="pt-1 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{p.status}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
