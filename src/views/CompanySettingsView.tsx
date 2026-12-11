import React, { useEffect, useState } from 'react';
import { Building2, CheckCircle2, Plus, RotateCcw, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { AppSettings, CompanyProfile, InvoiceTemplateId, RoundingRule, StateBranch } from '../types/gst';
import { AVAILABLE_FINANCIAL_YEARS, INDIAN_STATES, getStateByCode } from '../utils/indianStates';
import { validateGstinFormat } from '../utils/gstEngine';
import { createBlankCompanyProfile } from '../db/database';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { SignaturePad } from '../components/SignaturePad';
import { PWAInstallButton } from '../components/PWAInstallButton';

interface CompanySettingsViewProps {
  company: CompanyProfile;
  companies: CompanyProfile[];
  settings: AppSettings;
  onSaveCompany: (profile: CompanyProfile) => Promise<CompanyProfile | void>;
  onSelectCompany: (companyId: string) => Promise<void>;
  onDeleteCompany: (companyId: string) => Promise<void>;
  onClearAllCompanyData: () => Promise<void>;
  onSaveSettings: (settings: AppSettings) => Promise<void>;
}

export const CompanySettingsView: React.FC<CompanySettingsViewProps> = ({
  company,
  companies,
  settings,
  onSaveCompany,
  onSelectCompany,
  onDeleteCompany,
  onClearAllCompanyData,
  onSaveSettings,
}) => {
  const [compForm, setCompForm] = useState<CompanyProfile>(company);
  const [setForm, setSetForm] = useState<AppSettings>(settings);
  const [termsText, setTermsText] = useState(company.termsAndConditions.join('\n'));
  const [isCreatingNew, setIsCreatingNew] = useState(companies.length === 0);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [confirmClearAllOpen, setConfirmClearAllOpen] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setCompForm(company);
    setTermsText((company.termsAndConditions || []).join('\n'));
    setIsCreatingNew(companies.length === 0 || !companies.some((c) => c.id === company.id));
  }, [company, companies]);

  useEffect(() => {
    setSetForm(settings);
  }, [settings]);

  // New Multi-State Branch Form
  const [newBranchState, setNewBranchState] = useState('07');
  const [newBranchLabel, setNewBranchLabel] = useState('');
  const [newBranchGstin, setNewBranchGstin] = useState('');
  const [newBranchAddr, setNewBranchAddr] = useState('');
  const [newBranchSuffix, setNewBranchSuffix] = useState('/AK-DL');

  const handleAddBranch = () => {
    setErrorMsg('');
    if (!newBranchGstin.trim() || !newBranchAddr.trim()) {
      setErrorMsg('Please enter Branch GSTIN and Address to add a State Billing Branch.');
      return;
    }
    const chk = validateGstinFormat(newBranchGstin);
    if (!chk.valid) {
      setErrorMsg(`Branch GSTIN error: ${chk.reason}`);
      return;
    }
    const st = getStateByCode(newBranchState);
    const branch: StateBranch = {
      id: `branch-${newBranchState}-${Date.now()}`,
      branchLabel: newBranchLabel.trim() || `${st?.name || newBranchState} Branch`,
      stateName: st?.name || newBranchState,
      stateCode: newBranchState,
      gstin: newBranchGstin.trim().toUpperCase(),
      address: newBranchAddr.trim(),
      invoiceSuffix: newBranchSuffix.trim() || '/AK',
      isPrimary: false,
    };
    setCompForm((prev) => ({
      ...prev,
      stateBranches: [...(prev.stateBranches || []), branch],
    }));
    setNewBranchLabel('');
    setNewBranchGstin('');
    setNewBranchAddr('');
  };

  const handleStartCreateCompany = () => {
    setErrorMsg('');
    setSavedMsg('');
    const blank = createBlankCompanyProfile(`company-${Date.now()}`);
    setCompForm(blank);
    setTermsText(blank.termsAndConditions.join('\n'));
    setIsCreatingNew(true);
  };

  const handleCancelCreateCompany = () => {
    setErrorMsg('');
    setSavedMsg('');
    if (companies.length > 0) {
      setCompForm(company);
      setTermsText((company.termsAndConditions || []).join('\n'));
      setIsCreatingNew(false);
    }
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSavedMsg('');

    if (!compForm.name.trim()) {
      setErrorMsg('Please enter Company Legal / Trade Name.');
      return;
    }

    const chk = validateGstinFormat(compForm.gstin);
    if (!chk.valid) {
      setErrorMsg(`Primary Company GSTIN invalid: ${chk.reason}`);
      return;
    }

    const updatedCompany: CompanyProfile = {
      ...compForm,
      name: compForm.name.trim(),
      gstin: compForm.gstin.trim().toUpperCase(),
      pan: (compForm.pan || compForm.gstin.slice(2, 12)).trim().toUpperCase(),
      termsAndConditions: termsText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean),
      updatedAt: new Date().toISOString(),
    };
    await onSaveCompany(updatedCompany);
    await onSaveSettings({
      ...setForm,
      activeCompanyId: updatedCompany.id,
      updatedAt: new Date().toISOString(),
    });
    setIsCreatingNew(false);
    setSavedMsg(
      isCreatingNew
        ? `New company "${updatedCompany.name}" created and set as active.`
        : 'Company details, multi-state branches, invoice numbering, and GST compliance rules saved.'
    );
  };

  const activeFyCfg = setForm.fyConfigs[setForm.activeFinancialYear] || {
    financialYear: setForm.activeFinancialYear,
    nextNumber: 1,
    prefix: '',
    suffix: '/AK',
    padLength: 4,
    nextCreditNoteNumber: 1,
    nextDebitNoteNumber: 1,
  };

  const updateActiveFyCfg = (patch: Partial<typeof activeFyCfg>) => {
    setSetForm((prev) => ({
      ...prev,
      fyConfigs: {
        ...prev.fyConfigs,
        [prev.activeFinancialYear]: {
          ...activeFyCfg,
          ...patch,
        },
      },
    }));
  };

  return (
    <form onSubmit={handleSaveAll} className="space-y-6">
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
          {errorMsg}
        </div>
      )}
      {savedMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      {/* Company Profile Management: Switch, Create New, Remove Company, or Clear All Data */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#0F294A]" />
              <span>Manage Companies ({companies.length})</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Create a new company profile, switch between companies, or remove existing/sample company data.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isCreatingNew && companies.length > 0 ? (
              <button
                type="button"
                onClick={handleCancelCreateCompany}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
              >
                <span>Cancel New</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartCreateCompany}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163A66] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create New Company</span>
              </button>
            )}

            {!isCreatingNew && companies.some((c) => c.id === compForm.id) && (
              <button
                type="button"
                onClick={() => setConfirmRemoveOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Remove Company</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setConfirmClearAllOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              title="Remove all preloaded/demo company data, invoices, customers, and products"
            >
              <RotateCcw className="w-4 h-4 text-red-600" />
              <span>Clear All Company &amp; Sample Data</span>
            </button>
          </div>
        </div>

        {companies.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
            {companies.map((c) => {
              const isSelected = !isCreatingNew && compForm.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={async () => {
                    setErrorMsg('');
                    setSavedMsg('');
                    setIsCreatingNew(false);
                    await onSelectCompany(c.id);
                  }}
                  className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#0F294A] bg-blue-50/70 ring-1 ring-[#0F294A]'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs text-slate-900 truncate">{c.name || 'Unnamed Company'}</span>
                    {isSelected && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[#0F294A] text-white shrink-0">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono-num text-slate-600 mt-1 truncate">
                    GSTIN: {c.gstin || '—'} · {c.stateName || c.stateCode}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {isCreatingNew && (
          <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 font-medium">
            Creating a new company profile. Enter your company name, 15-character GSTIN, address, and bank details below, then click{' '}
            <strong>Create &amp; Save Company</strong>.
          </div>
        )}
      </div>

      {/* Company & Bank Details */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-2">
          {isCreatingNew ? 'New Company Profile & Bank Details' : 'Company Profile & Bank Details'}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Company Legal / Trade Name *</label>
            <input
              type="text"
              required
              value={compForm.name}
              onChange={(e) => setCompForm({ ...compForm, name: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Primary GSTIN *</label>
            <input
              type="text"
              maxLength={15}
              required
              value={compForm.gstin}
              onChange={(e) => {
                const val = e.target.value.toUpperCase();
                const patch: Partial<CompanyProfile> = { gstin: val };
                if (val.length >= 2) {
                  const st = getStateByCode(val.slice(0, 2));
                  if (st) {
                    patch.stateCode = st.code;
                    patch.stateName = st.name;
                  }
                }
                if (val.length >= 12) {
                  patch.pan = val.slice(2, 12);
                }
                setCompForm({ ...compForm, ...patch });
              }}
              placeholder="e.g. 06AGAPP8534A1ZP"
              className="w-full px-3 py-2 font-mono-num uppercase border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">PAN *</label>
            <input
              type="text"
              maxLength={10}
              required
              value={compForm.pan}
              onChange={(e) => setCompForm({ ...compForm, pan: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 font-mono-num uppercase border border-slate-300 rounded-lg"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">Registered Office Address</label>
            <input
              type="text"
              value={compForm.address}
              onChange={(e) => setCompForm({ ...compForm, address: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Home State</label>
            <select
              value={compForm.stateCode}
              onChange={(e) => {
                const st = getStateByCode(e.target.value);
                setCompForm({ ...compForm, stateCode: e.target.value, stateName: st?.name || '' });
              }}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">Godown Address</label>
            <input
              type="text"
              value={compForm.godown}
              onChange={(e) => setCompForm({ ...compForm, godown: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Telephone</label>
            <input
              type="text"
              value={compForm.telephone}
              onChange={(e) => setCompForm({ ...compForm, telephone: e.target.value })}
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Email</label>
            <input
              type="email"
              value={compForm.email}
              onChange={(e) => setCompForm({ ...compForm, email: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Bank Name</label>
            <input
              type="text"
              value={compForm.bankName}
              onChange={(e) => setCompForm({ ...compForm, bankName: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Account Number</label>
            <input
              type="text"
              value={compForm.accountNumber}
              onChange={(e) => setCompForm({ ...compForm, accountNumber: e.target.value })}
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">IFSC Code</label>
            <input
              type="text"
              value={compForm.ifsc}
              onChange={(e) => setCompForm({ ...compForm, ifsc: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 font-mono-num uppercase border border-slate-300 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 mb-1">Bank Branch Address</label>
            <input
              type="text"
              value={compForm.branchAddress}
              onChange={(e) => setCompForm({ ...compForm, branchAddress: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block font-semibold text-slate-700 mb-1">Invoice Terms &amp; Conditions (One per line)</label>
            <textarea
              rows={4}
              value={termsText}
              onChange={(e) => setTermsText(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* Company Logo Integration */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#0F294A]" />
              <span>Company Logo Integration</span>
            </h3>
            <p className="text-xs text-slate-500">
              Upload your official company logo (PNG, JPG, or SVG) to automatically print on tax invoices &amp; A4 PDFs.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={compForm.showLogoOnInvoice !== false}
              onChange={(e) => setCompForm({ ...compForm, showLogoOnInvoice: e.target.checked })}
            />
            <span>Show Logo on Invoices &amp; PDFs</span>
          </label>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-4 text-xs">
          {compForm.logoImage ? (
            <div className="relative w-28 h-20 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-center p-1 overflow-hidden">
              <img src={compForm.logoImage} alt="Company Logo" className="max-w-full max-h-full object-contain" />
            </div>
          ) : (
            <div className="w-28 h-20 bg-slate-50 border border-dashed border-slate-300 rounded-lg flex items-center justify-center text-slate-400 text-center p-2">
              No Logo
            </div>
          )}

          <div className="flex-1 space-y-2">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = (event) => {
                  const res = event.target?.result as string;
                  if (res) {
                    setCompForm((prev) => ({ ...prev, logoImage: res, showLogoOnInvoice: true }));
                  }
                };
                reader.readAsDataURL(file);
              }}
              className="block w-full text-xs text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#0F294A] file:text-white hover:file:bg-[#163A66] cursor-pointer"
            />
            {compForm.logoImage && (
              <button
                type="button"
                onClick={() => setCompForm({ ...compForm, logoImage: undefined })}
                className="px-3 py-1.5 bg-red-50 text-red-700 font-semibold rounded-lg hover:bg-red-100 cursor-pointer"
              >
                Remove Logo
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Digital Signature & Authorised Signatory */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0F294A]" />
              <span>Digital Signature &amp; Authorised Signatory</span>
            </h3>
            <p className="text-xs text-slate-500">
              Draw or upload your company signature and print an e-Sign SHA-256 verification stamp on invoices &amp; A4 PDFs.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(compForm.enableDigitalSignatureByDefault)}
              onChange={(e) =>
                setCompForm({ ...compForm, enableDigitalSignatureByDefault: e.target.checked })
              }
            />
            <span>Auto-enable Digital Signature on New Invoices</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Authorised Signatory Name</label>
            <input
              type="text"
              value={compForm.signatureSignatoryName || ''}
              onChange={(e) => setCompForm({ ...compForm, signatureSignatoryName: e.target.value })}
              placeholder="e.g. Abhinav Kumar"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Signatory Designation</label>
            <input
              type="text"
              value={compForm.signatureDesignation || ''}
              onChange={(e) => setCompForm({ ...compForm, signatureDesignation: e.target.value })}
              placeholder="e.g. Proprietor / Authorised Signatory"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <SignaturePad
          value={compForm.signatureImage}
          companyName={compForm.name}
          signatoryName={compForm.signatureSignatoryName || compForm.defaultMadeBy || 'Authorised Signatory'}
          designation={compForm.signatureDesignation || 'Authorised Signatory'}
          onChange={(dataUrl) =>
            setCompForm((prev) => ({
              ...prev,
              signatureImage: dataUrl,
              enableDigitalSignatureByDefault: dataUrl ? true : prev.enableDigitalSignatureByDefault,
            }))
          }
        />
      </div>

      {/* Multi-State Billing Branches */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Multi-State GSTIN Billing Branches</h3>
          <p className="text-xs text-slate-500">
            Add state-wise GST registrations (e.g. Delhi 07, UP 09, Maharashtra 27) to issue invoices and file GSTR-1 from multiple states.
          </p>
        </div>

        <div className="space-y-2">
          {(compForm.stateBranches || []).map((b) => (
            <div
              key={b.id}
              className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs"
            >
              <div>
                <div className="font-bold text-slate-900">
                  {b.branchLabel} · {b.stateName} ({b.stateCode})
                  {b.isPrimary && <span className="ml-2 text-emerald-700">(Primary)</span>}
                </div>
                <div className="font-mono-num text-slate-600">
                  GSTIN: {b.gstin} · Suffix: {b.invoiceSuffix || '/AK'} · {b.address}
                </div>
              </div>
              {!b.isPrimary && (
                <button
                  type="button"
                  onClick={() =>
                    setCompForm((prev) => ({
                      ...prev,
                      stateBranches: prev.stateBranches.filter((x) => x.id !== b.id),
                    }))
                  }
                  className="p-1.5 text-red-700 hover:bg-red-50 rounded cursor-pointer"
                  title="Remove branch"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 pt-2 border-t border-slate-100 text-xs">
          <select
            value={newBranchState}
            onChange={(e) => setNewBranchState(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
          >
            {INDIAN_STATES.filter((s) => s.code !== '96').map((s) => (
              <option key={s.code} value={s.code}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
          <input
            type="text"
            value={newBranchLabel}
            onChange={(e) => setNewBranchLabel(e.target.value)}
            placeholder="Branch Name (e.g. Delhi Depot)"
            className="px-3 py-2 border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            maxLength={15}
            value={newBranchGstin}
            onChange={(e) => setNewBranchGstin(e.target.value.toUpperCase())}
            placeholder="Branch 15-char GSTIN"
            className="px-3 py-2 font-mono-num uppercase border border-slate-300 rounded-lg"
          />
          <input
            type="text"
            value={newBranchAddr}
            onChange={(e) => setNewBranchAddr(e.target.value)}
            placeholder="Branch Address"
            className="px-3 py-2 border border-slate-300 rounded-lg"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={newBranchSuffix}
              onChange={(e) => setNewBranchSuffix(e.target.value)}
              placeholder="/AK-DL"
              className="w-24 px-2 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={handleAddBranch}
              className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 bg-slate-800 text-white font-semibold rounded-lg hover:bg-slate-900 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
        </div>
      </div>

      {/* Invoice Numbering & Configurable GST Compliance Rules */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">
          Financial Year Numbering &amp; Configurable Compliance Limits
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Active Financial Year</label>
            <select
              value={setForm.activeFinancialYear}
              onChange={(e) => setSetForm({ ...setForm, activeFinancialYear: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {AVAILABLE_FINANCIAL_YEARS.map((fy) => (
                <option key={fy} value={fy}>
                  {fy}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Next Invoice Sequence No.</label>
            <input
              type="number"
              min="1"
              value={activeFyCfg.nextNumber}
              onChange={(e) => updateActiveFyCfg({ nextNumber: Number(e.target.value) })}
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Invoice Prefix / Suffix</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={activeFyCfg.prefix}
                onChange={(e) => updateActiveFyCfg({ prefix: e.target.value })}
                placeholder="Prefix"
                className="w-1/2 px-2 py-2 font-mono-num border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                value={activeFyCfg.suffix}
                onChange={(e) => updateActiveFyCfg({ suffix: e.target.value })}
                placeholder="/AK"
                className="w-1/2 px-2 py-2 font-mono-num border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Default Rounding Rule</label>
            <select
              value={setForm.roundingRule}
              onChange={(e) => setSetForm({ ...setForm, roundingRule: e.target.value as RoundingRule })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="nearest">Nearest Rupee</option>
              <option value="up">Round Up</option>
              <option value="down">Round Down</option>
              <option value="none">No Rounding</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">Compliance Rules Effective Date</label>
            <input
              type="date"
              value={setForm.compliance.effectiveDate}
              onChange={(e) =>
                setSetForm({
                  ...setForm,
                  compliance: { ...setForm.compliance, effectiveDate: e.target.value },
                })
              }
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">B2C Large Threshold (₹)</label>
            <input
              type="number"
              min="0"
              value={setForm.compliance.b2clThreshold}
              onChange={(e) =>
                setSetForm({
                  ...setForm,
                  compliance: { ...setForm.compliance, b2clThreshold: Number(e.target.value) },
                })
              }
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">E-Way Bill Threshold (₹)</label>
            <input
              type="number"
              min="0"
              value={setForm.compliance.eWayBillThreshold}
              onChange={(e) =>
                setSetForm({
                  ...setForm,
                  compliance: { ...setForm.compliance, eWayBillThreshold: Number(e.target.value) },
                })
              }
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">E-Invoice AATO Limit (₹ Cr)</label>
            <input
              type="number"
              min="1"
              value={setForm.compliance.eInvoiceTurnoverCrores}
              onChange={(e) =>
                setSetForm({
                  ...setForm,
                  compliance: { ...setForm.compliance, eInvoiceTurnoverCrores: Number(e.target.value) },
                })
              }
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">GSTR-1 Schema Version</label>
            <input
              type="text"
              value={setForm.compliance.schemaVersion}
              onChange={(e) =>
                setSetForm({
                  ...setForm,
                  compliance: { ...setForm.compliance, schemaVersion: e.target.value },
                })
              }
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">NIC E-Way Bill Schema</label>
            <input
              type="text"
              value={setForm.compliance.ewbSchemaVersion}
              onChange={(e) =>
                setSetForm({
                  ...setForm,
                  compliance: { ...setForm.compliance, ewbSchemaVersion: e.target.value },
                })
              }
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">GSTR-1 Monthly Due Day</label>
            <input
              type="number"
              min="1"
              max="28"
              value={setForm.compliance.gstr1DueDay}
              onChange={(e) =>
                setSetForm({
                  ...setForm,
                  compliance: { ...setForm.compliance, gstr1DueDay: Number(e.target.value) },
                })
              }
              className="w-full px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Default Invoice PDF Template</label>
            <select
              value={setForm.defaultInvoiceTemplate || 'ak-classic'}
              onChange={(e) =>
                setSetForm({
                  ...setForm,
                  defaultInvoiceTemplate: e.target.value as InvoiceTemplateId,
                })
              }
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="ak-classic">A.K. Classic (Original Replica)</option>
              <option value="zoho-modern">Zoho Books Modern Style</option>
              <option value="busy-accounting">Busy Accounting Standard</option>
              <option value="tally-grid">Tally Prime Ledger Grid</option>
            </select>
          </div>
        </div>
      </div>

      {/* Desktop (Windows PC) & Android Mobile / APK Installation */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Install App — Windows PC &amp; Android Mobile (.APK / WebAPK)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Run GST TAX INVOICE offline as a standalone Windows desktop app or Android mobile app with local IndexedDB storage.
          </p>
        </div>
        <PWAInstallButton label="Install Windows / Android APK" />
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#0F294A] rounded-xl hover:bg-[#163A66] cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{isCreatingNew ? 'Create & Save Company' : 'Save All Settings'}</span>
        </button>
      </div>

      <ConfirmDialog
        open={confirmRemoveOpen}
        title={`Remove "${compForm.name || 'Company'}"?`}
        description={
          companies.length > 1
            ? 'This removes the selected company profile from your local database and switches to your next saved company. Invoices and masters remain intact.'
            : 'This removes the current company profile so you can enter your own company details from scratch. Existing invoices and customers will remain unless you use Clear All Company & Sample Data.'
        }
        confirmLabel="Remove Company"
        danger
        onConfirm={async () => {
          setConfirmRemoveOpen(false);
          setErrorMsg('');
          await onDeleteCompany(compForm.id);
          setSavedMsg('Company profile removed.');
        }}
        onCancel={() => setConfirmRemoveOpen(false)}
      />

      <ConfirmDialog
        open={confirmClearAllOpen}
        title="Remove All Company & Sample Data?"
        description="This permanently clears all saved company profiles, sample/existing invoices, customers, products, purchases, notes, and payments from local storage so you can start completely fresh with your own company."
        confirmLabel="Clear All Data"
        danger
        onConfirm={async () => {
          setConfirmClearAllOpen(false);
          setErrorMsg('');
          await onClearAllCompanyData();
          setIsCreatingNew(true);
          setSavedMsg('All previous company and sample data removed. Create your new company below.');
        }}
        onCancel={() => setConfirmClearAllOpen(false)}
      />
    </form>
  );
};
