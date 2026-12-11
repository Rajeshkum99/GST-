import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, ExternalLink, FileText, Save, Truck } from 'lucide-react';
import {
  AppSettings,
  CompanyProfile,
  EWayBillRecord,
  EwbTransactionType,
  EwbTransportMode,
  InvoiceWithItems,
} from '../types/gst';
import { INDIAN_STATES } from '../utils/indianStates';
import {
  buildDefaultEWayBillFromInvoice,
  buildNicEwayBillJson,
  generateEwayBillSlipPdf,
  validateEWayBill,
} from '../utils/ewayBillEngine';
import { formatDateDDMMYYYY, formatINR } from '../utils/numberToWords';

interface EwayBillViewProps {
  company: CompanyProfile;
  settings: AppSettings;
  invoices: InvoiceWithItems[];
  ewayBills: EWayBillRecord[];
  onSaveEwayBill: (ewb: EWayBillRecord, invoiceToSync?: InvoiceWithItems) => Promise<void>;
}

export const EwayBillView: React.FC<EwayBillViewProps> = ({
  company,
  settings,
  invoices,
  ewayBills,
  onSaveEwayBill,
}) => {
  const activeInvoices = useMemo(() => invoices.filter((i) => i.status === 'Active'), [invoices]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(
    () =>
      activeInvoices.find((i) => i.grandTotal >= settings.compliance.eWayBillThreshold)?.id ||
      activeInvoices[0]?.id ||
      ''
  );

  const selectedInvoice = useMemo(
    () => activeInvoices.find((i) => i.id === selectedInvoiceId) || null,
    [activeInvoices, selectedInvoiceId]
  );

  const existingEwb = useMemo(
    () => ewayBills.find((e) => e.invoiceId === selectedInvoiceId) || null,
    [ewayBills, selectedInvoiceId]
  );

  const [draft, setDraft] = useState<EWayBillRecord | null>(() => {
    if (!selectedInvoice) return null;
    return existingEwb || buildDefaultEWayBillFromInvoice(selectedInvoice, company);
  });
  const [savedNotice, setSavedNotice] = useState('');

  const handleSelectInvoice = (invId: string) => {
    setSelectedInvoiceId(invId);
    setSavedNotice('');
    const inv = activeInvoices.find((i) => i.id === invId);
    if (!inv) {
      setDraft(null);
      return;
    }
    const found = ewayBills.find((e) => e.invoiceId === invId);
    setDraft(found ? { ...found } : buildDefaultEWayBillFromInvoice(inv, company));
  };

  const validationIssues = useMemo(() => {
    if (!draft || !selectedInvoice) return [];
    return validateEWayBill(draft, selectedInvoice);
  }, [draft, selectedInvoice]);

  const errors = validationIssues.filter((v) => v.severity === 'error');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !selectedInvoice) return;
    const updated: EWayBillRecord = {
      ...draft,
      status: draft.ewbNo?.trim() ? 'Generated on NIC' : 'Draft / JSON Ready',
      updatedAt: new Date().toISOString(),
    };
    const syncedInvoice: InvoiceWithItems = {
      ...selectedInvoice,
      ewayBillNo: updated.ewbNo?.trim() || undefined,
      ewayBillDate: updated.ewbDate || undefined,
      ewayBillValidUpto: updated.validUpto || undefined,
      vehicleNo: updated.vehicleNo || selectedInvoice.vehicleNo,
      updatedAt: new Date().toISOString(),
    };
    await onSaveEwayBill(updated, syncedInvoice);
    setDraft(updated);
    setSavedNotice('E-Way Bill details saved to IndexedDB and synced with the invoice.');
  };

  const handleDownloadNicJson = async () => {
    if (!draft || !selectedInvoice) return;
    if (errors.length > 0) return;
    await onSaveEwayBill({ ...draft, updatedAt: new Date().toISOString() });
    const payload = buildNicEwayBillJson([{ ewb: draft, invoice: selectedInvoice }], settings);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `EWB_${draft.invoiceNo.replace(/[/\\:*?"<>|]/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadBulkJson = () => {
    const readyPairs = ewayBills
      .map((ewb) => {
        const inv = activeInvoices.find((i) => i.id === ewb.invoiceId);
        return inv && validateEWayBill(ewb, inv).every((v) => v.severity !== 'error') ? { ewb, invoice: inv } : null;
      })
      .filter((p): p is { ewb: EWayBillRecord; invoice: InvoiceWithItems } => p !== null);

    if (readyPairs.length === 0) return;
    const payload = buildNicEwayBillJson(readyPairs, settings);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `EWB_Bulk_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">E-Way Bill System (CGST Rule 138)</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Prepare Part-A &amp; Part-B consignment details, validate pincodes/HSN, export NIC E-Way Bill JSON for{' '}
            <span className="font-mono-num font-medium text-slate-700">ewaybillgst.gov.in</span>, and print dispatch slips.
            Threshold: ₹{formatINR(settings.compliance.eWayBillThreshold, 0)}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="https://ewaybillgst.gov.in/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] rounded-lg whitespace-nowrap cursor-pointer"
          >
            <span>Open NIC E-Way Bill Portal</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          {ewayBills.length > 0 && (
            <button
              type="button"
              onClick={handleDownloadBulkJson}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0F294A] bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Export Bulk EWB JSON ({ewayBills.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* Invoice Picker */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Select Active Tax Invoice</label>
            <select
              value={selectedInvoiceId}
              onChange={(e) => handleSelectInvoice(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {activeInvoices.map((inv) => {
                const req = inv.grandTotal >= settings.compliance.eWayBillThreshold;
                return (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNo} · {inv.billedTo.name} · ₹{formatINR(inv.grandTotal, 2)}
                    {req ? ' [EWB Required]' : ''}
                  </option>
                );
              })}
            </select>
          </div>

          {selectedInvoice && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between">
              <div>
                <div className="font-semibold text-slate-800">
                  Consignment Value: ₹{formatINR(selectedInvoice.grandTotal, 2)}
                </div>
                <div className="text-slate-500">
                  {selectedInvoice.originStateName || company.stateName} ({selectedInvoice.originStateCode || company.stateCode}) →{' '}
                  {selectedInvoice.placeOfSupplyName} ({selectedInvoice.placeOfSupplyCode})
                </div>
              </div>
              <div
                className={`font-bold ${
                  selectedInvoice.grandTotal >= settings.compliance.eWayBillThreshold
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                }`}
              >
                {selectedInvoice.grandTotal >= settings.compliance.eWayBillThreshold
                  ? 'Mandatory (>= Limit)'
                  : 'Optional (< Limit)'}
              </div>
            </div>
          )}
        </div>
      </div>

      {draft && selectedInvoice && (
        <form onSubmit={handleSave} className="space-y-5">
          {savedNotice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}

          {/* Validation Summary */}
          {validationIssues.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-amber-600" />
                <span>Rule 138 Pre-Export Checks ({errors.length} errors, {validationIssues.length - errors.length} warnings)</span>
              </div>
              <div className="space-y-1">
                {validationIssues.map((v, i) => (
                  <div
                    key={i}
                    className={`text-xs px-3 py-1.5 rounded ${
                      v.severity === 'error' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    <strong className="uppercase mr-1.5">{v.severity}:</strong>
                    {v.message} ({v.legalRef})
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Part-A Details */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-100">
                Part-A: Supply, Dispatch &amp; Delivery Pincodes
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Transaction Type</label>
                  <select
                    value={draft.transactionType}
                    onChange={(e) => setDraft({ ...draft, transactionType: e.target.value as EwbTransactionType })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="1">1 - Regular</option>
                    <option value="2">2 - Bill To - Ship To</option>
                    <option value="3">3 - Bill From - Dispatch From</option>
                    <option value="4">4 - Combination of 2 &amp; 3</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Sub-Supply Type</label>
                  <select
                    value={draft.subSupplyType}
                    onChange={(e) =>
                      setDraft({ ...draft, subSupplyType: e.target.value as EWayBillRecord['subSupplyType'] })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="1">Supply (Sale)</option>
                    <option value="3">Export</option>
                    <option value="4">Job Work</option>
                    <option value="5">For Own Use</option>
                    <option value="8">Others</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Dispatch From State</label>
                  <select
                    value={draft.actFromStateCode}
                    onChange={(e) => setDraft({ ...draft, actFromStateCode: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {INDIAN_STATES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Dispatch Pincode *</label>
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={draft.fromPincode}
                    onChange={(e) => setDraft({ ...draft, fromPincode: e.target.value })}
                    placeholder="122001"
                    className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Delivery To State</label>
                  <select
                    value={draft.actToStateCode}
                    onChange={(e) => setDraft({ ...draft, actToStateCode: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {INDIAN_STATES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Delivery Pincode *</label>
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={draft.toPincode}
                    onChange={(e) => setDraft({ ...draft, toPincode: e.target.value })}
                    placeholder="122413"
                    className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            {/* Part-B Transport Details & Authentic EWB Record */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-100 flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#0F294A]" />
                <span>Part-B: Transport &amp; NIC EWB Reference</span>
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Transport Mode</label>
                  <select
                    value={draft.transMode}
                    onChange={(e) => setDraft({ ...draft, transMode: e.target.value as EwbTransportMode })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="1">1 - Road</option>
                    <option value="2">2 - Rail</option>
                    <option value="3">3 - Air</option>
                    <option value="4">4 - Ship</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Approx Distance (km)</label>
                  <input
                    type="number"
                    min="0"
                    value={draft.transDistance}
                    onChange={(e) => setDraft({ ...draft, transDistance: Number(e.target.value) })}
                    className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Vehicle Number</label>
                  <input
                    type="text"
                    value={draft.vehicleNo}
                    onChange={(e) => setDraft({ ...draft, vehicleNo: e.target.value.toUpperCase() })}
                    placeholder="HR55AT8841"
                    className="w-full px-3 py-2 font-mono-num uppercase border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Vehicle Type</label>
                  <select
                    value={draft.vehicleType}
                    onChange={(e) => setDraft({ ...draft, vehicleType: e.target.value as 'R' | 'O' })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="R">Regular</option>
                    <option value="O">Over Dimensional Cargo (ODC)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Transporter ID / GSTIN</label>
                  <input
                    type="text"
                    maxLength={15}
                    value={draft.transporterId}
                    onChange={(e) => setDraft({ ...draft, transporterId: e.target.value.toUpperCase() })}
                    placeholder="06AAECS4363H1ZC"
                    className="w-full px-3 py-2 font-mono-num uppercase border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Transporter Name</label>
                  <input
                    type="text"
                    value={draft.transporterName}
                    onChange={(e) => setDraft({ ...draft, transporterName: e.target.value })}
                    placeholder="Safexpress Logistics"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">LR / GR / Transport Doc No</label>
                  <input
                    type="text"
                    value={draft.transDocNo}
                    onChange={(e) => setDraft({ ...draft, transDocNo: e.target.value })}
                    className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">LR / Doc Date</label>
                  <input
                    type="date"
                    value={draft.transDocDate}
                    onChange={(e) => setDraft({ ...draft, transDocDate: e.target.value })}
                    className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2 pt-2 border-t border-slate-100">
                  <div className="text-[11px] font-semibold text-slate-500 mb-2">
                    Record Official NIC Portal E-Way Bill No. (after uploading JSON to ewaybillgst.gov.in)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      maxLength={12}
                      value={draft.ewbNo || ''}
                      onChange={(e) => setDraft({ ...draft, ewbNo: e.target.value })}
                      placeholder="12-digit NIC EWB No."
                      className="px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                    />
                    <input
                      type="date"
                      value={draft.ewbDate || ''}
                      onChange={(e) => setDraft({ ...draft, ewbDate: e.target.value })}
                      title="EWB Generated Date"
                      className="px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      value={draft.validUpto || ''}
                      onChange={(e) => setDraft({ ...draft, validUpto: e.target.value })}
                      placeholder="Valid Upto (e.g. 12-12-2026)"
                      className="px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              NIC Schema Version: <span className="font-mono-num font-semibold">{settings.compliance.ewbSchemaVersion}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer min-h-[42px]"
              >
                <Save className="w-4 h-4" />
                <span>Save E-Way Bill Record</span>
              </button>
              <button
                type="button"
                onClick={() => generateEwayBillSlipPdf(draft, selectedInvoice, company)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-800 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg cursor-pointer min-h-[42px]"
              >
                <FileText className="w-4 h-4" />
                <span>Download Dispatch Slip PDF</span>
              </button>
              <button
                type="button"
                disabled={errors.length > 0}
                onClick={handleDownloadNicJson}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#0F294A] hover:bg-[#163A66] disabled:opacity-50 rounded-lg cursor-pointer min-h-[42px]"
              >
                <Download className="w-4 h-4" />
                <span>Generate NIC E-Way Bill JSON</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Saved E-Way Bills Register */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">E-Way Bill Register</h3>
        </div>
        {ewayBills.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            No E-Way Bills saved yet. Select an invoice above and click Save or Generate NIC E-Way Bill JSON.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-4">Invoice No</th>
                  <th className="py-2.5 px-4">Party</th>
                  <th className="py-2.5 px-4">From → To PIN</th>
                  <th className="py-2.5 px-4">Vehicle / Transporter</th>
                  <th className="py-2.5 px-4">NIC EWB No</th>
                  <th className="py-2.5 px-4 text-right">Value</th>
                  <th className="py-2.5 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ewayBills.map((e) => (
                  <tr
                    key={e.id}
                    onClick={() => handleSelectInvoice(e.invoiceId)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-mono-num font-semibold text-slate-900">
                      {e.invoiceNo}
                      <div className="text-[11px] font-normal text-slate-500">{formatDateDDMMYYYY(e.invoiceDate)}</div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 max-w-[200px] truncate">{e.toTrdName}</td>
                    <td className="py-2.5 px-4 font-mono-num text-slate-700">
                      {e.fromPincode} → {e.toPincode}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num text-slate-700">
                      {e.vehicleNo || e.transporterId || 'Pending Part-B'}
                    </td>
                    <td className="py-2.5 px-4 font-mono-num font-semibold text-[#0F294A]">
                      {e.ewbNo || 'Pending NIC Upload'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                      ₹{formatINR(e.totInvValue, 2)}
                    </td>
                    <td className="py-2.5 px-4 font-semibold">
                      <span className={e.ewbNo ? 'text-emerald-700' : 'text-amber-700'}>{e.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
