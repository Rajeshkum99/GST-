import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { AppSettings, CreditDebitNote, InvoiceWithItems } from '../types/gst';
import { calculateInvoiceItem, applyRounding, round2 } from '../utils/gstEngine';
import { getFinancialYearFromDate } from '../utils/indianStates';
import { formatDateDDMMYYYY, formatINR } from '../utils/numberToWords';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface NotesViewProps {
  settings: AppSettings;
  invoices: InvoiceWithItems[];
  notes: CreditDebitNote[];
  onSaveNote: (note: CreditDebitNote) => Promise<void>;
  onDeleteNote: (id: string, noteType: 'Credit' | 'Debit') => Promise<void>;
}

export const NotesView: React.FC<NotesViewProps> = ({ settings, invoices, notes, onSaveNote, onDeleteNote }) => {
  const [showModal, setShowModal] = useState(false);
  const [noteType, setNoteType] = useState<'Credit' | 'Debit'>('Credit');
  const [noteNo, setNoteNo] = useState('');
  const [noteDate, setNoteDate] = useState(new Date().toISOString().slice(0, 10));
  const [origInvId, setOrigInvId] = useState('');
  const [reason, setReason] = useState('Sales Return / Rate Difference');
  const [amountTaxable, setAmountTaxable] = useState(0);
  const [gstRate, setGstRate] = useState(18);
  const [deleteTarget, setDeleteTarget] = useState<CreditDebitNote | null>(null);

  const activeInvoices = invoices.filter((i) => i.status === 'Active');

  const openNew = (type: 'Credit' | 'Debit') => {
    setNoteType(type);
    const fy = getFinancialYearFromDate(noteDate);
    const seq = notes.filter((n) => n.noteType === type && n.financialYear === fy).length + 1;
    setNoteNo(`${type === 'Credit' ? 'CN' : 'DN'}-${String(seq).padStart(3, '0')}/${fy}`);
    const first = activeInvoices[0];
    if (first) {
      setOrigInvId(first.id);
      setAmountTaxable(first.taxableTotal);
      setGstRate(first.items[0]?.gstRate ?? 18);
    }
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const inv = activeInvoices.find((i) => i.id === origInvId);
    if (!inv || !noteNo.trim()) return;

    const noteId = `note-${Date.now()}`;
    const item = calculateInvoiceItem(
      {
        id: `nitem-${Date.now()}`,
        invoiceId: noteId,
        description: `${noteType} Note against ${inv.invoiceNo} (${reason})`,
        hsnCode: inv.items[0]?.hsnCode || '94051100',
        qty: 1,
        unit: 'Pcs.',
        price: amountTaxable,
        discountPercent: 0,
        gstRate,
        cessRate: 0,
        supplyCategory: 'Taxable',
      },
      inv.isInterState
    );

    const rawTotal = round2(item.taxableAmount + item.cgstAmount + item.sgstAmount + item.igstAmount);
    const { roundOff, grandTotal } = applyRounding(rawTotal, settings.roundingRule);

    const record: CreditDebitNote = {
      id: noteId,
      noteNo: noteNo.trim(),
      noteType,
      financialYear: getFinancialYearFromDate(noteDate),
      sequenceNumber: notes.filter((n) => n.noteType === noteType).length + 1,
      noteDate,
      originalInvoiceId: inv.id,
      originalInvoiceNo: inv.invoiceNo,
      originalInvoiceDate: inv.invoiceDate,
      reason: reason.trim(),
      customerId: inv.customerId,
      customerName: inv.billedTo.name,
      customerGstin: inv.billedTo.gstin,
      customerType: inv.customerType,
      placeOfSupplyCode: inv.placeOfSupplyCode,
      placeOfSupplyName: inv.placeOfSupplyName,
      isInterState: inv.isInterState,
      reverseCharge: inv.reverseCharge,
      items: [item],
      taxableTotal: item.taxableAmount,
      cgstTotal: item.cgstAmount,
      sgstTotal: item.sgstAmount,
      igstTotal: item.igstAmount,
      cessTotal: 0,
      roundOff,
      grandTotal,
      status: 'Active',
      createdAt: new Date().toISOString(),
    };

    await onSaveNote(record);
    setShowModal(false);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Credit &amp; Debit Notes (CGST Section 34)</h2>
          <p className="text-xs text-slate-500">
            Linked directly to original Tax Invoices for accurate GSTR-1 CDNR / CDNUR reporting
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => openNew('Credit')}
            disabled={activeInvoices.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163A66] disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Credit Note</span>
          </button>
          <button
            type="button"
            onClick={() => openNew('Debit')}
            disabled={activeInvoices.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 border border-slate-300 bg-white rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Debit Note</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {notes.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No Credit or Debit Notes issued yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Note No &amp; Date</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Original Invoice</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Reason</th>
                  <th className="py-3 px-4 text-right">Taxable</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {notes.map((n) => (
                  <tr key={n.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono-num">
                      <div className="font-semibold text-slate-900">{n.noteNo}</div>
                      <div className="text-slate-500">{formatDateDDMMYYYY(n.noteDate)}</div>
                    </td>
                    <td className="py-3 px-4 font-semibold">
                      <span className={n.noteType === 'Credit' ? 'text-emerald-700' : 'text-[#0F294A]'}>
                        {n.noteType} Note
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-slate-700">
                      {n.originalInvoiceNo}
                      <div className="text-[11px] text-slate-500">{formatDateDDMMYYYY(n.originalInvoiceDate)}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-800">{n.customerName}</div>
                      <div className="font-mono-num text-slate-500">{n.customerGstin || 'Unregistered'}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{n.reason}</td>
                    <td className="py-3 px-4 text-right font-mono-num">₹{formatINR(n.taxableTotal, 2)}</td>
                    <td className="py-3 px-4 text-right font-mono-num font-bold">₹{formatINR(n.grandTotal, 2)}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(n)}
                        className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">Issue {noteType} Note (CGST Sec 34)</h3>
              <button type="button" onClick={() => setShowModal(false)} className="p-1 text-slate-400 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Note Number *</label>
                  <input
                    type="text"
                    required
                    maxLength={16}
                    value={noteNo}
                    onChange={(e) => setNoteNo(e.target.value)}
                    className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Note Date *</label>
                  <input
                    type="date"
                    required
                    value={noteDate}
                    onChange={(e) => setNoteDate(e.target.value)}
                    className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Original Tax Invoice *</label>
                <select
                  value={origInvId}
                  onChange={(e) => {
                    setOrigInvId(e.target.value);
                    const inv = activeInvoices.find((i) => i.id === e.target.value);
                    if (inv) {
                      setAmountTaxable(inv.taxableTotal);
                      setGstRate(inv.items[0]?.gstRate ?? 18);
                    }
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  {activeInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoiceNo} · {inv.billedTo.name} (₹{formatINR(inv.grandTotal, 2)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Reason *</label>
                <input
                  type="text"
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Adjustment Taxable Value (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amountTaxable}
                    onChange={(e) => setAmountTaxable(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">GST Rate (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={gstRate}
                    onChange={(e) => setGstRate(Number(e.target.value))}
                    className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#0F294A] text-white font-semibold rounded-lg cursor-pointer"
                >
                  Save {noteType} Note
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Note"
        description={`Delete ${deleteTarget?.noteType} Note "${deleteTarget?.noteNo}"?`}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteNote(deleteTarget.id, deleteTarget.noteType);
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
