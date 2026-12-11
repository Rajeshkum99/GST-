import React, { useMemo, useState } from 'react';
import { CheckCircle2, Pencil, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import { Product, SupplyCategory } from '../types/gst';
import { GST_RATES, STANDARD_UNITS } from '../utils/indianStates';
import { formatINR } from '../utils/numberToWords';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { AiValidationResult, fetchHsnWithAi, validateAndCorrectWithAi } from '../utils/aiAssistant';

interface ProductsViewProps {
  products: Product[];
  onSaveProduct: (product: Product) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
}

const EMPTY_PRODUCT: Omit<Product, 'id' | 'createdAt' | 'updatedAt'> = {
  name: '',
  description: '',
  hsnCode: '',
  unit: 'Pcs.',
  purchasePrice: 0,
  salesPrice: 0,
  gstRate: 18,
  cessRate: 0,
  stockQuantity: 0,
  supplyCategory: 'Taxable',
};

export const ProductsView: React.FC<ProductsViewProps> = ({ products, onSaveProduct, onDeleteProduct }) => {
  const [search, setSearch] = useState('');
  const [rateFilter, setRateFilter] = useState<string>('ALL');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_PRODUCT);
  const [customRate, setCustomRate] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [aiLoadingHsn, setAiLoadingHsn] = useState(false);
  const [aiLoadingAudit, setAiLoadingAudit] = useState(false);
  const [aiNotice, setAiNotice] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiAudit, setAiAudit] = useState<AiValidationResult | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (rateFilter !== 'ALL' && String(p.gstRate) !== rateFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.hsnCode.toLowerCase().includes(q)
      );
    });
  }, [products, search, rateFilter]);

  const openNew = () => {
    setEditingId(null);
    setForm(EMPTY_PRODUCT);
    setCustomRate(false);
    setAiNotice('');
    setAiError('');
    setAiAudit(null);
    setShowModal(true);
  };

  const openEdit = (p: Product) => {
    setEditingId(p.id);
    setForm({
      name: p.name,
      description: p.description,
      hsnCode: p.hsnCode,
      unit: p.unit,
      purchasePrice: p.purchasePrice,
      salesPrice: p.salesPrice,
      gstRate: p.gstRate,
      cessRate: p.cessRate,
      stockQuantity: p.stockQuantity,
      supplyCategory: p.supplyCategory,
    });
    setCustomRate(![0, 5, 12, 18, 28].includes(p.gstRate));
    setAiNotice('');
    setAiError('');
    setAiAudit(null);
    setShowModal(true);
  };

  const handleAiFetchHsn = async () => {
    setAiError('');
    setAiNotice('');
    if (!form.name.trim() && !form.description.trim()) {
      setAiError('Enter Product Name or Description first so AI can look up the HSN/SAC code.');
      return;
    }
    setAiLoadingHsn(true);
    try {
      const res = await fetchHsnWithAi({
        itemName: form.name,
        description: form.description,
        currentHsn: form.hsnCode,
        currentGstRate: form.gstRate,
      });
      const matchedUnit = STANDARD_UNITS.find((u) => u.toLowerCase() === res.suggestedUnit.toLowerCase());
      const isStdRate = [0, 5, 12, 18, 28].includes(res.suggestedGstRate);
      setCustomRate(!isStdRate);
      setForm((prev) => ({
        ...prev,
        hsnCode: res.hsnCode,
        gstRate: prev.supplyCategory === 'Taxable' ? res.suggestedGstRate : prev.gstRate,
        unit: matchedUnit || prev.unit,
        description: prev.description.trim() ? prev.description : res.officialDescription,
      }));
      setAiNotice(
        `AI ${res.isService ? 'SAC' : 'HSN'} ${res.hsnCode} (${res.suggestedGstRate}% GST) — ${res.officialDescription}. ${res.confidenceNote}`
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to fetch HSN/SAC.');
    } finally {
      setAiLoadingHsn(false);
    }
  };

  const handleAiAuditProduct = async () => {
    setAiError('');
    setAiAudit(null);
    setAiLoadingAudit(true);
    try {
      const res = await validateAndCorrectWithAi('product', { ...form });
      setAiAudit(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI check failed.');
    } finally {
      setAiLoadingAudit(false);
    }
  };

  const applyAiProductFixes = () => {
    if (!aiAudit?.correctedFields) return;
    const cf = aiAudit.correctedFields;
    const matchedUnit = cf.unit ? STANDARD_UNITS.find((u) => u.toLowerCase() === cf.unit?.toLowerCase()) : undefined;
    if (cf.gstRate !== undefined && cf.gstRate !== null) {
      setCustomRate(![0, 5, 12, 18, 28].includes(cf.gstRate));
    }
    setForm((prev) => ({
      ...prev,
      hsnCode: cf.hsnCode?.trim() || prev.hsnCode,
      gstRate: cf.gstRate !== undefined && cf.gstRate !== null ? cf.gstRate : prev.gstRate,
      unit: matchedUnit || prev.unit,
      description: cf.description?.trim() || prev.description,
    }));
    setAiNotice('AI corrections applied to product fields.');
    setAiAudit(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const now = new Date().toISOString();
    const existing = editingId ? products.find((p) => p.id === editingId) : undefined;
    await onSaveProduct({
      id: editingId || `prod-${Date.now()}`,
      ...form,
      name: form.name.trim(),
      description: form.description.trim(),
      hsnCode: form.hsnCode.trim(),
      gstRate: form.supplyCategory === 'Taxable' ? Number(form.gstRate) || 0 : 0,
      cessRate: form.supplyCategory === 'Taxable' ? Number(form.cessRate) || 0 : 0,
      purchasePrice: Number(form.purchasePrice) || 0,
      salesPrice: Number(form.salesPrice) || 0,
      stockQuantity: Number(form.stockQuantity) || 0,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    });
    setShowModal(false);
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search product name, description, HSN/SAC..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {['ALL', '0', '5', '12', '18', '28'].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRateFilter(r)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  rateFilter === r ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {r === 'ALL' ? 'All Rates' : `${r}% GST`}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163A66] whitespace-nowrap shrink-0 min-h-[42px] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Product</span>
        </button>
      </div>

      {/* Product Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No products found. Add items with HSN/SAC codes and GST rates.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Product Name</th>
                  <th className="py-3 px-4">HSN/SAC</th>
                  <th className="py-3 px-4">Unit</th>
                  <th className="py-3 px-4 text-right">Purchase Price</th>
                  <th className="py-3 px-4 text-right">Sales Price</th>
                  <th className="py-3 px-4 text-right">GST / Cess</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="text-slate-500 truncate max-w-xs">
                        {p.description || p.supplyCategory}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono-num font-medium text-slate-800">{p.hsnCode || '-'}</td>
                    <td className="py-3 px-4 text-slate-700">{p.unit}</td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-600">
                      ₹{formatINR(p.purchasePrice, 2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-900">
                      ₹{formatINR(p.salesPrice, 2)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num">
                      {p.supplyCategory === 'Taxable' ? (
                        <span className="font-semibold text-[#0F294A]">
                          {p.gstRate}%{p.cessRate > 0 ? ` + ${p.cessRate}% Cess` : ''}
                        </span>
                      ) : (
                        <span className="text-slate-600">{p.supplyCategory}</span>
                      )}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono-num font-semibold ${
                        p.stockQuantity <= 10 ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatINR(p.stockQuantity, 0)} {p.unit}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          className="p-2 text-slate-600 hover:text-[#0F294A] hover:bg-slate-100 rounded-lg cursor-pointer"
                          title="Edit product"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          className="p-2 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                          title="Delete product"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white rounded-xl border border-slate-200 shadow-xl my-4">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                {editingId ? 'Edit Product' : 'Add New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              {aiError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                  {aiError}
                </div>
              )}
              {aiNotice && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{aiNotice}</span>
                </div>
              )}
              {aiAudit && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{aiAudit.summary || 'AI check completed'}</span>
                    {(aiAudit.issues ?? []).some((i) => i.autoFixable) && (
                      <button
                        type="button"
                        onClick={applyAiProductFixes}
                        className="px-3 py-1 bg-[#0F294A] text-white font-semibold rounded-md hover:bg-[#163A66] cursor-pointer"
                      >
                        Apply AI Fixes
                      </button>
                    )}
                  </div>
                  {(aiAudit.issues ?? []).map((iss, idx) => (
                    <div
                      key={idx}
                      className={`p-2 rounded border ${
                        iss.severity === 'error'
                          ? 'bg-red-50 border-red-200 text-red-800'
                          : 'bg-amber-50 border-amber-200 text-amber-800'
                      }`}
                    >
                      <strong>{iss.field}:</strong> {iss.reason}{' '}
                      {iss.suggestedValue && (
                        <span className="font-mono-num font-semibold">(Suggested: {iss.suggestedValue})</span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Product / Item Name *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. DN296B LED15S 6500 PHILIPS"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Product Description</label>
                  <input
                    type="text"
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Technical specification or SKU details"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">HSN / SAC Code *</label>
                    <button
                      type="button"
                      disabled={aiLoadingHsn}
                      onClick={handleAiFetchHsn}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F294A] hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{aiLoadingHsn ? 'Fetching...' : 'AI Fetch HSN & GST'}</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={form.hsnCode}
                    onChange={(e) => setForm({ ...form, hsnCode: e.target.value })}
                    placeholder="e.g. 94051100"
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Unit *</label>
                  <select
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {STANDARD_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Purchase Price (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.purchasePrice}
                    onChange={(e) => setForm({ ...form, purchasePrice: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Sales Price (Excl. GST) (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.salesPrice}
                    onChange={(e) => setForm({ ...form, salesPrice: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Taxability Category</label>
                  <select
                    value={form.supplyCategory}
                    onChange={(e) => setForm({ ...form, supplyCategory: e.target.value as SupplyCategory })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Taxable">Taxable</option>
                    <option value="Nil Rated">Nil Rated</option>
                    <option value="Exempt">Exempt</option>
                    <option value="Non-GST">Non-GST</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">GST Rate (%)</label>
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={customRate}
                        onChange={(e) => setCustomRate(e.target.checked)}
                      />
                      <span>Custom Rate</span>
                    </label>
                  </div>
                  {customRate ? (
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      disabled={form.supplyCategory !== 'Taxable'}
                      value={form.gstRate}
                      onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })}
                      className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                    />
                  ) : (
                    <select
                      disabled={form.supplyCategory !== 'Taxable'}
                      value={form.gstRate}
                      onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })}
                      className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg bg-white"
                    >
                      {GST_RATES.map((r) => (
                        <option key={r} value={r}>
                          {r}% GST
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Cess Rate (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={form.supplyCategory !== 'Taxable'}
                    value={form.cessRate}
                    onChange={(e) => setForm({ ...form, cessRate: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Stock Quantity</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.stockQuantity}
                    onChange={(e) => setForm({ ...form, stockQuantity: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={aiLoadingAudit}
                  onClick={handleAiAuditProduct}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F294A] bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{aiLoadingAudit ? 'Checking...' : 'AI Verify & Fix Data'}</span>
                </button>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 text-sm font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163A66] cursor-pointer"
                  >
                    {editingId ? 'Update Product' : 'Save Product'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Product"
        description={`Delete "${deleteTarget?.name}" from the product catalog? Existing invoices using this product will not be affected.`}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteProduct(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
