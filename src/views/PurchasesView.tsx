import React, { useEffect, useMemo, useState } from 'react';
import { FileUp, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import { CompanyProfile, PurchaseBill, PurchaseItem } from '../types/gst';
import { GST_RATES, INDIAN_STATES, STANDARD_UNITS, getFinancialYearFromDate, getStateByCode } from '../utils/indianStates';
import { round2 } from '../utils/gstEngine';
import { formatDateDDMMYYYY, formatINR } from '../utils/numberToWords';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ExtractedInvoiceData, fetchGstinDetails, fetchHsnWithAi } from '../utils/aiAssistant';
import { InvoiceImportModal } from '../components/InvoiceImportModal';

interface PurchasesViewProps {
  company: CompanyProfile;
  purchases: PurchaseBill[];
  importedDraft?: ExtractedInvoiceData | null;
  onClearImportedDraft?: () => void;
  onSavePurchase: (bill: PurchaseBill) => Promise<void>;
  onDeletePurchase: (id: string) => Promise<void>;
}

interface DraftPurchaseItem {
  id: string;
  description: string;
  hsnCode: string;
  qty: number;
  unit: string;
  price: number;
  gstRate: number;
}

function makeEmptyPurchaseItem(): DraftPurchaseItem {
  return {
    id: `pitem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    description: '',
    hsnCode: '',
    qty: 1,
    unit: 'Pcs.',
    price: 0,
    gstRate: 18,
  };
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  company,
  purchases,
  importedDraft,
  onClearImportedDraft,
  onSavePurchase,
  onDeletePurchase,
}) => {
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PurchaseBill | null>(null);

  const [billNo, setBillNo] = useState('');
  const [billDate, setBillDate] = useState(new Date().toISOString().slice(0, 10));
  const [supplierName, setSupplierName] = useState('');
  const [supplierGstin, setSupplierGstin] = useState('');
  const [supplierStateCode, setSupplierStateCode] = useState(company.stateCode);
  const [itcEligible, setItcEligible] = useState(true);
  const [reverseCharge, setReverseCharge] = useState<'Y' | 'N'>('N');
  const [paymentStatus, setPaymentStatus] = useState<'Paid' | 'Partial' | 'Unpaid'>('Paid');

  const [itemsDraft, setItemsDraft] = useState<DraftPurchaseItem[]>([makeEmptyPurchaseItem()]);
  const [aiError, setAiError] = useState('');
  const [aiMsg, setAiMsg] = useState('');
  const [gstinLoading, setGstinLoading] = useState(false);
  const [hsnLoadingId, setHsnLoadingId] = useState<string | null>(null);

  const resetForm = () => {
    setBillNo('');
    setBillDate(new Date().toISOString().slice(0, 10));
    setSupplierName('');
    setSupplierGstin('');
    setSupplierStateCode(company.stateCode);
    setItcEligible(true);
    setReverseCharge('N');
    setPaymentStatus('Paid');
    setItemsDraft([makeEmptyPurchaseItem()]);
    setAiError('');
    setAiMsg('');
  };

  const applyExtractedPurchase = (data: ExtractedInvoiceData) => {
    setAiError('');
    const supplier = data.seller?.name ? data.seller : data.billedTo;
    const gstin = (supplier?.gstin || '').trim().toUpperCase();
    const stateFromGstin = gstin.length >= 2 ? getStateByCode(gstin.slice(0, 2))?.code : undefined;
    const resolvedState =
      getStateByCode(supplier?.stateCode || '')?.code || stateFromGstin || company.stateCode;

    setBillNo(data.invoiceNo?.trim() || '');
    if (data.invoiceDate && /^\d{4}-\d{2}-\d{2}$/.test(data.invoiceDate)) {
      setBillDate(data.invoiceDate);
    }
    setSupplierName(supplier?.name || '');
    setSupplierGstin(gstin);
    setSupplierStateCode(resolvedState);
    setReverseCharge(data.reverseCharge === 'Y' ? 'Y' : 'N');

    if (data.items && data.items.length > 0) {
      setItemsDraft(
        data.items.map((it, idx) => {
          const cleanUnit = (it.unit || '').trim().toLowerCase();
          const matchedUnit =
            STANDARD_UNITS.find((u) => u.toLowerCase() === cleanUnit) ||
            STANDARD_UNITS.find((u) => u.toLowerCase().replace('.', '') === cleanUnit.replace('.', '')) ||
            'Pcs.';
          const rawRate = Number(it.gstRate);
          const gstRate = GST_RATES.includes(rawRate) ? rawRate : 18;
          return {
            id: `pitem-imp-${Date.now()}-${idx}`,
            description: it.description || 'Inward Goods',
            hsnCode: it.hsnCode || '',
            qty: Number(it.qty) > 0 ? Number(it.qty) : 1,
            unit: matchedUnit,
            price: Number(it.price) >= 0 ? Number(it.price) : 0,
            gstRate,
          };
        })
      );
    } else {
      setItemsDraft([makeEmptyPurchaseItem()]);
    }

    setAiMsg(`Imported ${data.items?.length || 0} item(s) from ${supplier?.name || 'supplier bill'}. Review and save.`);
    setShowModal(true);
  };

  useEffect(() => {
    if (importedDraft) {
      applyExtractedPurchase(importedDraft);
      onClearImportedDraft?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importedDraft]);

  const handleFetchSupplierGstin = async () => {
    setAiError('');
    setAiMsg('');
    if (supplierGstin.trim().length < 15) {
      setAiError('Enter a 15-character Supplier GSTIN first.');
      return;
    }
    setGstinLoading(true);
    try {
      const res = await fetchGstinDetails(supplierGstin);
      const st = getStateByCode(res.stateCode);
      if (st) setSupplierStateCode(st.code);
      if (res.foundPublicRecord && (res.tradeName || res.legalName)) {
        setSupplierName(res.tradeName || res.legalName);
      }
      setAiMsg(
        res.foundPublicRecord
          ? `Fetched ${res.tradeName || res.legalName} (${res.stateName}).`
          : `Decoded ${res.entityCategory} in ${res.stateName} (PAN: ${res.pan}).`
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to fetch supplier GSTIN.');
    } finally {
      setGstinLoading(false);
    }
  };

  const updateItem = (id: string, patch: Partial<DraftPurchaseItem>) => {
    setItemsDraft((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const handleFetchPurchaseHsn = async (item: DraftPurchaseItem) => {
    setAiError('');
    setAiMsg('');
    if (!item.description.trim()) {
      setAiError('Enter Item Description first to fetch HSN/SAC.');
      return;
    }
    setHsnLoadingId(item.id);
    try {
      const res = await fetchHsnWithAi({
        itemName: item.description,
        currentHsn: item.hsnCode,
        currentGstRate: item.gstRate,
      });
      updateItem(item.id, {
        hsnCode: res.hsnCode,
        gstRate: GST_RATES.includes(res.suggestedGstRate) ? res.suggestedGstRate : item.gstRate,
      });
      setAiMsg(`Fetched ${res.isService ? 'SAC' : 'HSN'} ${res.hsnCode} (${res.suggestedGstRate}% GST).`);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to fetch HSN/SAC.');
    } finally {
      setHsnLoadingId(null);
    }
  };

  const computedItems = useMemo(() => {
    const isInter = supplierStateCode !== company.stateCode;
    return itemsDraft.map((it) => {
      const taxable = round2(it.qty * it.price);
      const cgst = isInter ? 0 : round2((taxable * (it.gstRate / 2)) / 100);
      const sgst = isInter ? 0 : round2((taxable * (it.gstRate / 2)) / 100);
      const igst = isInter ? round2((taxable * it.gstRate) / 100) : 0;
      const lineTotal = round2(taxable + cgst + sgst + igst);
      const record: PurchaseItem = {
        id: it.id,
        description: it.description.trim() || 'Inward Goods',
        hsnCode: it.hsnCode.trim(),
        qty: it.qty,
        unit: it.unit,
        price: it.price,
        taxableAmount: taxable,
        gstRate: it.gstRate,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        cessAmount: 0,
        lineTotal,
      };
      return record;
    });
  }, [itemsDraft, supplierStateCode, company.stateCode]);

  const draftTotals = useMemo(() => {
    const taxableTotal = round2(computedItems.reduce((s, i) => s + i.taxableAmount, 0));
    const cgstTotal = round2(computedItems.reduce((s, i) => s + i.cgstAmount, 0));
    const sgstTotal = round2(computedItems.reduce((s, i) => s + i.sgstAmount, 0));
    const igstTotal = round2(computedItems.reduce((s, i) => s + i.igstAmount, 0));
    const grandTotal = round2(taxableTotal + cgstTotal + sgstTotal + igstTotal);
    return { taxableTotal, cgstTotal, sgstTotal, igstTotal, grandTotal };
  }, [computedItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter(
      (p) =>
        !q ||
        p.billNo.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        p.supplierGstin.toLowerCase().includes(q)
    );
  }, [purchases, search]);

  const totalItcAvailable = useMemo(
    () =>
      round2(
        purchases
          .filter((p) => p.itcEligible)
          .reduce((s, p) => s + p.cgstTotal + p.sgstTotal + p.igstTotal, 0)
      ),
    [purchases]
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billNo.trim() || !supplierName.trim()) return;

    const validItems = computedItems.filter((it) => it.description.trim() && it.qty > 0);
    if (validItems.length === 0) {
      setAiError('Add at least one item with description and quantity.');
      return;
    }

    const isInter = supplierStateCode !== company.stateCode;
    const bill: PurchaseBill = {
      id: `pur-${Date.now()}`,
      billNo: billNo.trim(),
      billDate,
      financialYear: getFinancialYearFromDate(billDate),
      supplierName: supplierName.trim(),
      supplierGstin: supplierGstin.trim().toUpperCase(),
      supplierStateCode,
      placeOfSupplyCode: company.stateCode,
      isInterState: isInter,
      reverseCharge,
      itcEligible,
      items: validItems,
      taxableTotal: draftTotals.taxableTotal,
      cgstTotal: draftTotals.cgstTotal,
      sgstTotal: draftTotals.sgstTotal,
      igstTotal: draftTotals.igstTotal,
      cessTotal: 0,
      grandTotal: draftTotals.grandTotal,
      paymentStatus,
      amountPaid: paymentStatus === 'Paid' ? draftTotals.grandTotal : 0,
      createdAt: new Date().toISOString(),
    };

    await onSavePurchase(bill);
    setShowModal(false);
    resetForm();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search supplier, bill no, GSTIN..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="text-xs text-slate-600">
            Eligible Input Tax Credit (CGST Sec 16):{' '}
            <span className="font-mono-num font-bold text-emerald-700">₹{formatINR(totalItcAvailable, 2)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowImportModal(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0F294A] bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer min-h-[42px]"
          >
            <FileUp className="w-4 h-4" />
            <span>Extract &amp; Import Bill</span>
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowModal(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163A66] cursor-pointer min-h-[42px]"
          >
            <Plus className="w-4 h-4" />
            <span>Add Purchase Bill</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">No purchase bills recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Bill No &amp; Date</th>
                  <th className="py-3 px-4">Supplier &amp; GSTIN</th>
                  <th className="py-3 px-4">ITC Sec 16</th>
                  <th className="py-3 px-4 text-right">Taxable</th>
                  <th className="py-3 px-4 text-right">Input GST</th>
                  <th className="py-3 px-4 text-right">Grand Total</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const tax = round2(p.cgstTotal + p.sgstTotal + p.igstTotal);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono-num">
                        <div className="font-semibold text-slate-900">
                          {p.billNo}
                          {p.isSample && <span className="ml-1 text-[10px] font-normal text-slate-400">(Sample)</span>}
                        </div>
                        <div className="text-slate-500">{formatDateDDMMYYYY(p.billDate)}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{p.supplierName}</div>
                        <div className="font-mono-num text-slate-500">{p.supplierGstin || 'Unregistered'}</div>
                      </td>
                      <td className="py-3 px-4 font-semibold">
                        <span className={p.itcEligible ? 'text-emerald-700' : 'text-slate-500'}>
                          {p.itcEligible ? 'Eligible' : 'Ineligible'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">₹{formatINR(p.taxableTotal, 2)}</td>
                      <td className="py-3 px-4 text-right font-mono-num text-emerald-700">₹{formatINR(tax, 2)}</td>
                      <td className="py-3 px-4 text-right font-mono-num font-bold">₹{formatINR(p.grandTotal, 2)}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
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

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-2xl bg-white rounded-xl border border-slate-200 shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 gap-2">
              <h3 className="text-base font-bold text-slate-900">Record Purchase Bill (Input Tax Credit)</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#0F294A] bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>Import File</span>
                </button>
                <button type="button" onClick={() => setShowModal(false)} className="p-1 text-slate-400 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3 text-xs max-h-[82vh] overflow-y-auto">
              {aiError && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 font-medium">{aiError}</div>
              )}
              {aiMsg && (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">
                  {aiMsg}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Supplier Bill No *</label>
                  <input
                    type="text"
                    required
                    value={billNo}
                    onChange={(e) => setBillNo(e.target.value)}
                    className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bill Date *</label>
                  <input
                    type="date"
                    required
                    value={billDate}
                    onChange={(e) => setBillDate(e.target.value)}
                    className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Supplier Name *</label>
                  <input
                    type="text"
                    required
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold text-slate-700">Supplier GSTIN</label>
                    <button
                      type="button"
                      disabled={gstinLoading || supplierGstin.trim().length < 15}
                      onClick={handleFetchSupplierGstin}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F294A] hover:underline disabled:opacity-45 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{gstinLoading ? 'Fetching...' : 'Fetch GSTIN'}</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={15}
                    value={supplierGstin}
                    onChange={(e) => setSupplierGstin(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 font-mono-num uppercase border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Supplier State</label>
                  <select
                    value={supplierStateCode}
                    onChange={(e) => setSupplierStateCode(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {INDIAN_STATES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Line Items Section */}
              <div className="pt-2 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">Purchase Line Items ({itemsDraft.length})</span>
                  <button
                    type="button"
                    onClick={() => setItemsDraft((prev) => [...prev, makeEmptyPurchaseItem()])}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0F294A] bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Item</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {itemsDraft.map((item, idx) => (
                    <div key={item.id} className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-700">Item #{idx + 1}</span>
                        {itemsDraft.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setItemsDraft((prev) => prev.filter((x) => x.id !== item.id))}
                            className="text-slate-400 hover:text-red-700 p-1 cursor-pointer"
                            title="Remove item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="sm:col-span-2">
                          <label className="block font-semibold text-slate-700 mb-1">Item Description *</label>
                          <input
                            type="text"
                            required
                            value={item.description}
                            onChange={(e) => updateItem(item.id, { description: e.target.value })}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block font-semibold text-slate-700">HSN/SAC</label>
                            <button
                              type="button"
                              disabled={hsnLoadingId === item.id}
                              onClick={() => handleFetchPurchaseHsn(item)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F294A] hover:underline disabled:opacity-45 cursor-pointer"
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>{hsnLoadingId === item.id ? 'Fetching...' : 'AI HSN/GST'}</span>
                            </button>
                          </div>
                          <input
                            type="text"
                            value={item.hsnCode}
                            onChange={(e) => updateItem(item.id, { hsnCode: e.target.value })}
                            className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Qty &amp; Unit</label>
                          <div className="flex gap-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={item.qty}
                              onChange={(e) => updateItem(item.id, { qty: Number(e.target.value) })}
                              className="w-1/2 px-2 py-2 font-mono-num border border-slate-300 rounded-lg bg-white"
                            />
                            <select
                              value={item.unit}
                              onChange={(e) => updateItem(item.id, { unit: e.target.value })}
                              className="w-1/2 px-2 py-2 border border-slate-300 rounded-lg bg-white"
                            >
                              {STANDARD_UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Unit Purchase Price (₹)</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.price}
                            onChange={(e) => updateItem(item.id, { price: Number(e.target.value) })}
                            className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">GST Rate (%)</label>
                          <select
                            value={item.gstRate}
                            onChange={(e) => updateItem(item.id, { gstRate: Number(e.target.value) })}
                            className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg bg-white"
                          >
                            {GST_RATES.map((r) => (
                              <option key={r} value={r}>
                                {r}%
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Payment Status</label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as 'Paid' | 'Partial' | 'Unpaid')}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Paid">Paid</option>
                    <option value="Unpaid">Unpaid</option>
                  </select>
                </div>
                <div className="flex items-center gap-4 pt-4">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={itcEligible} onChange={(e) => setItcEligible(e.target.checked)} />
                    <span>ITC Eligible (Sec 16)</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={reverseCharge === 'Y'}
                      onChange={(e) => setReverseCharge(e.target.checked ? 'Y' : 'N')}
                    />
                    <span>RCM</span>
                  </label>
                </div>
              </div>

              {/* Totals Preview Bar */}
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 font-mono-num">
                <div>Taxable: ₹{formatINR(draftTotals.taxableTotal, 2)}</div>
                <div>
                  {supplierStateCode !== company.stateCode
                    ? `IGST: ₹${formatINR(draftTotals.igstTotal, 2)}`
                    : `CGST+SGST: ₹${formatINR(draftTotals.cgstTotal + draftTotals.sgstTotal, 2)}`}
                </div>
                <div className="font-bold text-[#0F294A] text-sm">
                  Total: ₹{formatINR(draftTotals.grandTotal, 2)}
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
                  Save Purchase Bill
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <InvoiceImportModal
        open={showImportModal}
        defaultTargetType="purchase"
        allowSwitchTarget={false}
        onClose={() => setShowImportModal(false)}
        onImport={(data) => {
          setShowImportModal(false);
          applyExtractedPurchase(data);
        }}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Purchase Bill"
        description={`Delete purchase bill "${deleteTarget?.billNo}" from ${deleteTarget?.supplierName}?`}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeletePurchase(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
