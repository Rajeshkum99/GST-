import React, { useMemo, useState } from 'react';
import { Ban, CheckCircle, Eye, FileUp, Pencil, Search, Trash2, Wallet, X } from 'lucide-react';
import { Invoice, InvoiceWithItems, PaymentRecord } from '../types/gst';
import { AVAILABLE_FINANCIAL_YEARS } from '../utils/indianStates';
import { formatDateDDMMYYYY, formatINR } from '../utils/numberToWords';
import { round2 } from '../utils/gstEngine';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ExtractedInvoiceData } from '../utils/aiAssistant';
import { InvoiceImportModal } from '../components/InvoiceImportModal';

interface InvoiceRegisterViewProps {
  invoices: InvoiceWithItems[];
  onPreviewInvoice: (inv: InvoiceWithItems) => void;
  onEditInvoice: (inv: InvoiceWithItems) => void;
  onImportInvoice?: (data: ExtractedInvoiceData, targetType: 'sales' | 'purchase') => void;
  onCancelInvoice: (invoiceId: string, reason: string) => Promise<void>;
  onDeleteInvoice: (invoiceId: string) => Promise<void>;
  onRecordPayment: (invoice: Invoice, payment: PaymentRecord) => Promise<void>;
}

export const InvoiceRegisterView: React.FC<InvoiceRegisterViewProps> = ({
  invoices,
  onPreviewInvoice,
  onEditInvoice,
  onImportInvoice,
  onCancelInvoice,
  onDeleteInvoice,
  onRecordPayment,
}) => {
  const [search, setSearch] = useState('');
  const [fyFilter, setFyFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Cancelled' | 'Unpaid'>('ALL');

  const [cancelTarget, setCancelTarget] = useState<InvoiceWithItems | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<InvoiceWithItems | null>(null);

  const [payTarget, setPayTarget] = useState<InvoiceWithItems | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMode, setPayMode] = useState<PaymentRecord['mode']>('NEFT/RTGS');
  const [payRef, setPayRef] = useState('');
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [showImportModal, setShowImportModal] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (fyFilter !== 'ALL' && inv.financialYear !== fyFilter) return false;
      if (statusFilter === 'Active' && inv.status !== 'Active') return false;
      if (statusFilter === 'Cancelled' && inv.status !== 'Cancelled') return false;
      if (statusFilter === 'Unpaid' && (inv.status === 'Cancelled' || inv.paymentStatus === 'Paid')) return false;
      if (!q) return true;
      return (
        inv.invoiceNo.toLowerCase().includes(q) ||
        inv.billedTo.name.toLowerCase().includes(q) ||
        inv.billedTo.gstin.toLowerCase().includes(q) ||
        inv.poNumber.toLowerCase().includes(q) ||
        inv.placeOfSupplyName.toLowerCase().includes(q)
      );
    });
  }, [invoices, search, fyFilter, statusFilter]);

  const openPayment = (inv: InvoiceWithItems) => {
    setPayTarget(inv);
    setPayAmount(round2(Math.max(0, inv.grandTotal - inv.amountPaid)));
    setPayRef('');
    setPayDate(new Date().toISOString().slice(0, 10));
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || payAmount <= 0) return;
    await onRecordPayment(payTarget, {
      id: `pay-${Date.now()}`,
      partyType: 'Customer',
      partyId: payTarget.customerId,
      partyName: payTarget.billedTo.name,
      documentId: payTarget.id,
      documentNo: payTarget.invoiceNo,
      paymentDate: payDate,
      amount: payAmount,
      mode: payMode,
      referenceNo: payRef.trim(),
      createdAt: new Date().toISOString(),
    });
    setPayTarget(null);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice no, customer, GSTIN, PO, state..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
            />
          </div>

          <select
            value={fyFilter}
            onChange={(e) => setFyFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg"
          >
            <option value="ALL">All Financial Years</option>
            {AVAILABLE_FINANCIAL_YEARS.map((fy) => (
              <option key={fy} value={fy}>
                FY {fy}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'Active', 'Unpaid', 'Cancelled'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {st === 'ALL' ? `All (${invoices.length})` : st}
              </button>
            ))}
          </div>
        </div>

        {onImportInvoice && (
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F294A] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg shrink-0 cursor-pointer"
          >
            <FileUp className="w-4 h-4" />
            <span>Import PDF / JPG / Excel</span>
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No invoices match your filter criteria.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Invoice No &amp; Date</th>
                  <th className="py-3 px-4">Customer &amp; GSTIN</th>
                  <th className="py-3 px-4">Origin → PoS</th>
                  <th className="py-3 px-4 text-right">Taxable</th>
                  <th className="py-3 px-4 text-right">GST</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((inv) => {
                  const gstAmt = round2(inv.cgstTotal + inv.sgstTotal + inv.igstTotal);
                  const balance = round2(Math.max(0, inv.grandTotal - inv.amountPaid));
                  return (
                    <tr
                      key={inv.id}
                      onClick={() => onPreviewInvoice(inv)}
                      className={`hover:bg-blue-50/50 cursor-pointer transition-colors ${
                        inv.status === 'Cancelled' ? 'opacity-65' : ''
                      }`}
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPreviewInvoice(inv);
                          }}
                          className="font-mono-num font-bold text-[#0F294A] hover:underline text-left cursor-pointer"
                          title="Open invoice"
                        >
                          {inv.invoiceNo}
                          {inv.isSample && (
                            <span className="ml-1.5 text-[10px] font-normal text-slate-400">(Sample)</span>
                          )}
                        </button>
                        <div className="font-mono-num text-slate-500">{formatDateDDMMYYYY(inv.invoiceDate)}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800 max-w-[220px] truncate">{inv.billedTo.name}</div>
                        <div className="font-mono-num text-slate-500">
                          {inv.billedTo.gstin || 'Unregistered'} · {inv.supplyType}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                        <div>
                          {(inv.originStateCode || '06')} → {inv.placeOfSupplyName} ({inv.placeOfSupplyCode})
                        </div>
                        <div className="text-slate-500">{inv.isInterState ? 'IGST' : 'CGST + SGST'}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                        ₹{formatINR(inv.taxableTotal, 2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-slate-700">₹{formatINR(gstAmt, 2)}</td>
                      <td className="py-3 px-4 text-right font-mono-num">
                        <div className="font-bold text-slate-900">₹{formatINR(inv.grandTotal, 2)}</div>
                        {inv.status === 'Active' && balance > 0 && (
                          <div className="text-red-700 text-[11px]">Due: ₹{formatINR(balance, 2)}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {inv.status === 'Cancelled' ? (
                          <span className="text-red-700 font-semibold">Cancelled</span>
                        ) : inv.paymentStatus === 'Paid' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <CheckCircle className="w-3.5 h-3.5" /> Paid
                          </span>
                        ) : inv.paymentStatus === 'Partial' ? (
                          <span className="text-amber-700 font-semibold">Partial</span>
                        ) : (
                          <span className="text-red-700 font-semibold">Unpaid</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onPreviewInvoice(inv)}
                            className="p-1.5 text-slate-600 hover:text-[#0F294A] hover:bg-slate-100 rounded-lg cursor-pointer"
                            title="Open & Preview Invoice"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {inv.status === 'Active' && (
                            <>
                              <button
                                type="button"
                                onClick={() => onEditInvoice(inv)}
                                className="p-1.5 text-slate-600 hover:text-[#0F294A] hover:bg-slate-100 rounded-lg cursor-pointer"
                                title="Edit Invoice"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              {balance > 0 && (
                                <button
                                  type="button"
                                  onClick={() => openPayment(inv)}
                                  className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-lg cursor-pointer"
                                  title="Record Payment"
                                >
                                  <Wallet className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelTarget(inv);
                                  setCancelReason('');
                                }}
                                className="p-1.5 text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer"
                                title="Cancel Invoice (Preserves number history)"
                              >
                                <Ban className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(inv)}
                            className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                            title="Delete permanently"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Record Payment Modal */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-xl p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">Record Payment — {payTarget.invoiceNo}</h3>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="p-1 text-slate-400 hover:bg-slate-100 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmPayment} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Amount Received (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  min="0.01"
                  max={round2(payTarget.grandTotal - payTarget.amountPaid)}
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Payment Date</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mode</label>
                  <select
                    value={payMode}
                    onChange={(e) => setPayMode(e.target.value as PaymentRecord['mode'])}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="NEFT/RTGS">NEFT/RTGS</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">UTR / Reference No.</label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Transaction reference"
                  className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-700 text-white font-semibold rounded-lg hover:bg-emerald-800 cursor-pointer"
                >
                  Save Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Invoice Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-xl p-5">
            <h3 className="text-base font-bold text-slate-900">Cancel Invoice {cancelTarget.invoiceNo}</h3>
            <p className="mt-1.5 text-xs text-slate-600">
              Cancelling preserves the invoice number in GSTR-1 Document Summary (Cancelled count) while excluding its tax liability.
            </p>
            <textarea
              rows={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason for cancellation (e.g. Order cancelled by party)"
              className="mt-3 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="px-4 py-2 text-xs border border-slate-300 rounded-lg cursor-pointer"
              >
                Keep Active
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onCancelInvoice(cancelTarget.id, cancelReason || 'Cancelled by user');
                  setCancelTarget(null);
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer"
              >
                Confirm Cancel Invoice
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Invoice Permanently"
        description={`Deleting "${deleteTarget?.invoiceNo}" removes it permanently instead of marking it cancelled for GSTR-1 Document Summary. Continue?`}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteInvoice(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      <InvoiceImportModal
        open={showImportModal}
        defaultTargetType="sales"
        allowSwitchTarget={true}
        onClose={() => setShowImportModal(false)}
        onImport={(data, targetType) => {
          setShowImportModal(false);
          onImportInvoice?.(data, targetType);
        }}
      />
    </div>
  );
};
