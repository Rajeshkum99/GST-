import React, { useMemo, useState } from 'react';
import { CheckCircle2, Pencil, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import { Customer, CustomerType } from '../types/gst';
import { INDIAN_STATES, getStateByCode } from '../utils/indianStates';
import { extractPanFromGstin, extractStateCodeFromGstin, validateGstinFormat } from '../utils/gstEngine';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { AiGstinLookupResult, AiValidationResult, fetchGstinDetails, validateAndCorrectWithAi } from '../utils/aiAssistant';

interface CustomersViewProps {
  customers: Customer[];
  onSaveCustomer: (customer: Customer) => Promise<void>;
  onDeleteCustomer: (id: string) => Promise<void>;
}

const CUSTOMER_TYPES: CustomerType[] = ['Registered', 'Unregistered', 'Composition', 'SEZ', 'Export'];

const EMPTY_FORM: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> = {
  name: '',
  gstin: '',
  pan: '',
  billingAddress: '',
  shippingAddress: '',
  stateCode: '06',
  stateName: 'Haryana',
  mobile: '',
  email: '',
  placeOfSupplyCode: '06',
  customerType: 'Registered',
};

export const CustomersView: React.FC<CustomersViewProps> = ({ customers, onSaveCustomer, onDeleteCustomer }) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | CustomerType>('ALL');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [sameAsBilling, setSameAsBilling] = useState(true);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [aiChecking, setAiChecking] = useState(false);
  const [aiAudit, setAiAudit] = useState<AiValidationResult | null>(null);
  const [aiFixedMsg, setAiFixedMsg] = useState('');
  const [gstinLoading, setGstinLoading] = useState(false);
  const [gstinLookup, setGstinLookup] = useState<AiGstinLookupResult | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (typeFilter !== 'ALL' && c.customerType !== typeFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.gstin.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        c.stateName.toLowerCase().includes(q)
      );
    });
  }, [customers, search, typeFilter]);

  const openNew = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setSameAsBilling(true);
    setFormError('');
    setAiAudit(null);
    setAiFixedMsg('');
    setGstinLookup(null);
    setShowModal(true);
  };

  const openEdit = (c: Customer) => {
    setEditingId(c.id);
    setForm({
      name: c.name,
      gstin: c.gstin,
      pan: c.pan,
      billingAddress: c.billingAddress,
      shippingAddress: c.shippingAddress,
      stateCode: c.stateCode,
      stateName: c.stateName,
      mobile: c.mobile,
      email: c.email,
      placeOfSupplyCode: c.placeOfSupplyCode,
      customerType: c.customerType,
    });
    setSameAsBilling(c.billingAddress === c.shippingAddress);
    setFormError('');
    setAiAudit(null);
    setAiFixedMsg('');
    setGstinLookup(null);
    setShowModal(true);
  };

  const handleFetchGstinData = async () => {
    setFormError('');
    setAiFixedMsg('');
    setGstinLookup(null);
    if (!form.gstin.trim()) {
      setFormError('Enter a 15-character GSTIN first.');
      return;
    }
    setGstinLoading(true);
    try {
      const res = await fetchGstinDetails(form.gstin);
      setGstinLookup(res);
      const st = getStateByCode(res.stateCode);
      const inferredType: CustomerType =
        res.taxpayerType === 'Composition'
          ? 'Composition'
          : res.taxpayerType === 'SEZ'
          ? 'SEZ'
          : 'Registered';

      setForm((prev) => ({
        ...prev,
        gstin: res.gstin,
        pan: res.pan || prev.pan,
        stateCode: st ? st.code : prev.stateCode,
        stateName: st ? st.name : res.stateName || prev.stateName,
        placeOfSupplyCode: st ? st.code : prev.placeOfSupplyCode,
        customerType: prev.customerType === 'Unregistered' ? inferredType : prev.customerType,
        name: res.foundPublicRecord && (res.tradeName || res.legalName) ? (res.tradeName || res.legalName) : prev.name,
        billingAddress: res.foundPublicRecord && res.address ? res.address : prev.billingAddress,
      }));
      setAiFixedMsg(
        res.foundPublicRecord
          ? `Fetched GSTIN data for ${res.tradeName || res.legalName} (${res.stateName}).`
          : `Decoded PAN (${res.pan}), State (${res.stateName}), and ${res.entityCategory} from GSTIN.`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to fetch GSTIN data.');
    } finally {
      setGstinLoading(false);
    }
  };

  const handleAiVerifyCustomer = async () => {
    setFormError('');
    setAiFixedMsg('');
    setAiAudit(null);
    setAiChecking(true);
    try {
      const res = await validateAndCorrectWithAi('customer', { ...form });
      setAiAudit(res);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'AI verification failed.');
    } finally {
      setAiChecking(false);
    }
  };

  const applyCustomerAiFixes = () => {
    if (!aiAudit?.correctedFields) return;
    const cf = aiAudit.correctedFields;
    const nextStateCode = cf.stateCode && getStateByCode(cf.stateCode) ? cf.stateCode : form.stateCode;
    const nextStateObj = getStateByCode(nextStateCode);
    const validTypes: CustomerType[] = ['Registered', 'Unregistered', 'Composition', 'SEZ', 'Export'];
    const nextType = cf.customerType && validTypes.includes(cf.customerType as CustomerType)
      ? (cf.customerType as CustomerType)
      : form.customerType;

    setForm((prev) => ({
      ...prev,
      gstin: cf.gstin !== undefined && cf.gstin !== '' ? cf.gstin.toUpperCase() : prev.gstin,
      pan: cf.pan ? cf.pan.toUpperCase() : prev.pan,
      stateCode: nextStateCode,
      stateName: nextStateObj ? nextStateObj.name : prev.stateName,
      placeOfSupplyCode: cf.placeOfSupplyCode && getStateByCode(cf.placeOfSupplyCode) ? cf.placeOfSupplyCode : prev.placeOfSupplyCode,
      customerType: nextType,
      mobile: cf.mobile || prev.mobile,
      email: cf.email || prev.email,
    }));
    setAiAudit(null);
    setAiFixedMsg('AI corrections applied to customer fields.');
  };

  const handleGstinChange = (val: string) => {
    const upper = val.toUpperCase();
    const extractedPan = extractPanFromGstin(upper);
    const extractedStateCode = extractStateCodeFromGstin(upper);
    const st = extractedStateCode ? getStateByCode(extractedStateCode) : undefined;
    setForm((prev) => ({
      ...prev,
      gstin: upper,
      pan: extractedPan || prev.pan,
      stateCode: st ? st.code : prev.stateCode,
      stateName: st ? st.name : prev.stateName,
      placeOfSupplyCode: st ? st.code : prev.placeOfSupplyCode,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!form.name.trim()) {
      setFormError('Customer Name is required.');
      return;
    }
    if ((form.customerType === 'Registered' || form.customerType === 'SEZ' || form.customerType === 'Composition') && !form.gstin.trim()) {
      setFormError(`GSTIN is mandatory for ${form.customerType} customers.`);
      return;
    }
    if (form.gstin.trim()) {
      const check = validateGstinFormat(form.gstin);
      if (!check.valid) {
        setFormError(check.reason || 'Invalid GSTIN format.');
        return;
      }
    }

    const now = new Date().toISOString();
    const existing = editingId ? customers.find((c) => c.id === editingId) : undefined;
    const stateObj = getStateByCode(form.stateCode);

    const record: Customer = {
      id: editingId || `cust-${Date.now()}`,
      name: form.name.trim(),
      gstin: form.gstin.trim().toUpperCase(),
      pan: form.pan.trim().toUpperCase(),
      billingAddress: form.billingAddress.trim(),
      shippingAddress: sameAsBilling ? form.billingAddress.trim() : form.shippingAddress.trim(),
      stateCode: form.stateCode,
      stateName: stateObj ? stateObj.name : form.stateName,
      mobile: form.mobile.trim(),
      email: form.email.trim(),
      placeOfSupplyCode: form.placeOfSupplyCode || form.stateCode,
      customerType: form.customerType,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    await onSaveCustomer(record);
    setShowModal(false);
  };

  const gstinCheck = form.gstin.trim() ? validateGstinFormat(form.gstin) : null;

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
              placeholder="Search customer, GSTIN, mobile, state..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            <button
              type="button"
              onClick={() => setTypeFilter('ALL')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                typeFilter === 'ALL' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              All ({customers.length})
            </button>
            {CUSTOMER_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                  typeFilter === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {t}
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
          <span>Add Customer</span>
        </button>
      </div>

      {/* Customer Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No matching customers found. Add a customer to begin billing.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4">Customer Name</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">GSTIN / PAN</th>
                  <th className="py-3 px-4">State &amp; PoS</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => {
                  const posState = getStateByCode(c.placeOfSupplyCode);
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{c.name}</div>
                        <div className="text-slate-500 truncate max-w-xs">{c.billingAddress}</div>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-700 whitespace-nowrap">{c.customerType}</td>
                      <td className="py-3 px-4 font-mono-num whitespace-nowrap">
                        <div className="font-semibold text-slate-800">{c.gstin || 'Unregistered'}</div>
                        <div className="text-slate-500">{c.pan ? `PAN: ${c.pan}` : '-'}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                        <div>
                          {c.stateName} ({c.stateCode})
                        </div>
                        <div className="text-slate-500">
                          PoS: {posState ? `${posState.name} (${posState.code})` : c.placeOfSupplyCode}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                        <div className="font-mono-num">{c.mobile || '-'}</div>
                        <div className="text-slate-500">{c.email || ''}</div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="p-2 text-slate-600 hover:text-[#0F294A] hover:bg-slate-100 rounded-lg cursor-pointer"
                            title="Edit customer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            className="p-2 text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                            title="Delete customer"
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

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white rounded-xl border border-slate-200 shadow-xl my-4">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                {editingId ? 'Edit Customer' : 'Add New Customer'}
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
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700">
                  {formError}
                </div>
              )}
              {aiFixedMsg && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{aiFixedMsg}</span>
                </div>
              )}
              {aiAudit && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{aiAudit.summary || 'AI check completed'}</span>
                    {(aiAudit.issues ?? []).some((i) => i.autoFixable) && (
                      <button
                        type="button"
                        onClick={applyCustomerAiFixes}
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
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Customer / Business Name *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. M/S SAFEXPRESS PRIVATE LIMITED"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Customer Type *</label>
                  <select
                    value={form.customerType}
                    onChange={(e) => {
                      const ct = e.target.value as CustomerType;
                      setForm((prev) => ({
                        ...prev,
                        customerType: ct,
                        placeOfSupplyCode: ct === 'Export' ? '96' : prev.placeOfSupplyCode,
                        stateCode: ct === 'Export' ? '96' : prev.stateCode,
                        stateName: ct === 'Export' ? 'Other Country (Export)' : prev.stateName,
                      }));
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {CUSTOMER_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      GSTIN {form.customerType === 'Unregistered' || form.customerType === 'Export' ? '(Optional)' : '*'}
                    </label>
                    <button
                      type="button"
                      disabled={gstinLoading || form.gstin.trim().length < 15}
                      onClick={handleFetchGstinData}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F294A] hover:underline disabled:opacity-45 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>{gstinLoading ? 'Fetching...' : 'Fetch GSTIN Data'}</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={15}
                    value={form.gstin}
                    onChange={(e) => handleGstinChange(e.target.value)}
                    placeholder="e.g. 06AAECS4363H1ZC"
                    className="w-full px-3 py-2 text-sm font-mono-num uppercase border border-slate-300 rounded-lg"
                  />
                  {gstinCheck && (
                    <p
                      className={`mt-1 text-[11px] ${
                        gstinCheck.valid && gstinCheck.checksumValid ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {gstinCheck.valid && gstinCheck.checksumValid
                        ? 'Valid GSTIN & Checksum verified'
                        : gstinCheck.reason}
                    </p>
                  )}
                  {gstinLookup && (
                    <div className="mt-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] space-y-1">
                      <div className="font-semibold text-slate-900">
                        {gstinLookup.entityCategory} · {gstinLookup.stateName} ({gstinLookup.stateCode})
                        {gstinLookup.status && gstinLookup.status !== 'Unknown' ? ` · ${gstinLookup.status}` : ''}
                      </div>
                      <div className="text-slate-600">{gstinLookup.note}</div>
                      {(gstinLookup.sources ?? []).length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-0.5">
                          {(gstinLookup.sources ?? []).map((s, idx) => (
                            <a
                              key={idx}
                              href={s.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#0F294A] underline truncate max-w-[200px]"
                            >
                              {s.title}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">PAN</label>
                  <input
                    type="text"
                    maxLength={10}
                    value={form.pan}
                    onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })}
                    placeholder="AAECS4363H"
                    className="w-full px-3 py-2 text-sm font-mono-num uppercase border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number</label>
                  <input
                    type="tel"
                    value={form.mobile}
                    onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                    placeholder="9414210638"
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">State &amp; State Code *</label>
                  <select
                    value={form.stateCode}
                    onChange={(e) => {
                      const st = getStateByCode(e.target.value);
                      setForm({
                        ...form,
                        stateCode: e.target.value,
                        stateName: st ? st.name : '',
                        placeOfSupplyCode: e.target.value,
                      });
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {INDIAN_STATES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Default Place of Supply *</label>
                  <select
                    value={form.placeOfSupplyCode}
                    onChange={(e) => setForm({ ...form, placeOfSupplyCode: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {INDIAN_STATES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="accounts@company.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Billing Address</label>
                  <textarea
                    rows={2}
                    value={form.billingAddress}
                    onChange={(e) => setForm({ ...form, billingAddress: e.target.value })}
                    placeholder="Street, Locality, City, State, PIN"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">Shipping Address</label>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sameAsBilling}
                        onChange={(e) => setSameAsBilling(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      <span>Same as Billing Address</span>
                    </label>
                  </div>
                  {!sameAsBilling && (
                    <textarea
                      rows={2}
                      value={form.shippingAddress}
                      onChange={(e) => setForm({ ...form, shippingAddress: e.target.value })}
                      placeholder="Delivery / Godown address"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={aiChecking}
                  onClick={handleAiVerifyCustomer}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F294A] bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{aiChecking ? 'Checking...' : 'AI Verify & Fix Data'}</span>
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
                    {editingId ? 'Update Customer' : 'Save Customer'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Customer"
        description={`Are you sure you want to delete "${deleteTarget?.name}"? Existing invoices will retain their party snapshot, but this customer will be removed from the master list.`}
        onConfirm={async () => {
          if (deleteTarget) {
            await onDeleteCustomer(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
