import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpenCheck,
  Building2,
  DatabaseBackup,
  FileCheck2,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  Menu,
  Package,
  ReceiptText,
  ShoppingCart,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  AppSettings,
  CompanyProfile,
  CreditDebitNote,
  Customer,
  EWayBillRecord,
  GSTReturnLog,
  Invoice,
  InvoiceItem,
  InvoiceWithItems,
  PaymentRecord,
  Product,
  PurchaseBill,
} from './types/gst';
import {
  DEFAULT_SETTINGS,
  clearAllBusinessData,
  createBlankCompanyProfile,
  deleteCompany,
  deleteCustomer,
  deleteInvoiceRecord,
  deleteNote,
  deleteProduct,
  deletePurchase,
  getAllCompanies,
  getAllCreditNotes,
  getAllCustomers,
  getAllDebitNotes,
  getAllEwayBills,
  getAllGstReturns,
  getAllInvoicesWithItems,
  getAllPayments,
  getAllProducts,
  getAllPurchases,
  getCompany,
  getSettings,
  saveCompany,
  saveEwayBill,
  saveGstReturnLog,
  saveInvoiceWithItems,
  saveNote,
  savePayment,
  saveProduct,
  savePurchase,
  saveSettings,
  saveCustomer,
  seedInitialDataIfEmpty,
} from './db/database';
import { round2 } from './utils/gstEngine';
import { ExtractedInvoiceData } from './utils/aiAssistant';
import { OfflineIndicator } from './components/OfflineIndicator';
import { InvoicePreviewModal } from './components/InvoicePreviewModal';
import { DashboardView } from './views/DashboardView';
import { NewInvoiceView } from './views/NewInvoiceView';
import { InvoiceRegisterView } from './views/InvoiceRegisterView';
import { CustomersView } from './views/CustomersView';
import { ProductsView } from './views/ProductsView';
import { PurchasesView } from './views/PurchasesView';
import { NotesView } from './views/NotesView';
import { SalesReportsView } from './views/SalesReportsView';
import { GstReportsView } from './views/GstReportsView';
import { Gstr1ExportView } from './views/Gstr1ExportView';
import { ExcelExportView } from './views/ExcelExportView';
import { CompanySettingsView } from './views/CompanySettingsView';
import { BackupRestoreView } from './views/BackupRestoreView';
import { EwayBillView } from './views/EwayBillView';

type NavKey =
  | 'dashboard'
  | 'new-invoice'
  | 'register'
  | 'eway-bill'
  | 'customers'
  | 'products'
  | 'purchases'
  | 'notes'
  | 'sales-reports'
  | 'gst-reports'
  | 'gstr1'
  | 'excel'
  | 'settings'
  | 'backup';

const NAV_ITEMS: Array<{ id: NavKey; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'new-invoice', label: 'New Invoice', icon: FilePlus2 },
  { id: 'register', label: 'Invoice Register', icon: ReceiptText },
  { id: 'eway-bill', label: 'E-Way Bill', icon: Truck },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'purchases', label: 'Purchases', icon: ShoppingCart },
  { id: 'notes', label: 'Credit/Debit Notes', icon: FileText },
  { id: 'sales-reports', label: 'Sales Reports', icon: BarChart3 },
  { id: 'gst-reports', label: 'GST Reports', icon: BookOpenCheck },
  { id: 'gstr1', label: 'GSTR-1 Export', icon: FileCheck2 },
  { id: 'excel', label: 'Excel Export', icon: FileSpreadsheet },
  { id: 'settings', label: 'Company Settings', icon: Building2 },
  { id: 'backup', label: 'Backup & Restore', icon: DatabaseBackup },
];

export default function App() {
  const [activeNav, setActiveNav] = useState<NavKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  const [companies, setCompanies] = useState<CompanyProfile[]>([]);
  const [company, setCompany] = useState<CompanyProfile>(() => createBlankCompanyProfile('primary-company'));
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [invoices, setInvoices] = useState<InvoiceWithItems[]>([]);
  const [notes, setNotes] = useState<CreditDebitNote[]>([]);
  const [purchases, setPurchases] = useState<PurchaseBill[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [gstReturnsLog, setGstReturnsLog] = useState<GSTReturnLog[]>([]);
  const [ewayBills, setEwayBills] = useState<EWayBillRecord[]>([]);

  const [previewInvoice, setPreviewInvoice] = useState<InvoiceWithItems | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<InvoiceWithItems | null>(null);
  const [importedSalesDraft, setImportedSalesDraft] = useState<ExtractedInvoiceData | null>(null);
  const [importedPurchaseDraft, setImportedPurchaseDraft] = useState<ExtractedInvoiceData | null>(null);

  const loadAllData = useCallback(async () => {
    await seedInitialDataIfEmpty();
    const sett = await getSettings();
    const mergedSett: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...sett,
      compliance: {
        ...DEFAULT_SETTINGS.compliance,
        ...(sett.compliance || {}),
      },
    };
    const [allComps, comp, custs, prods, invs, cNotes, dNotes, purs, pays, logs, ewbs] = await Promise.all([
      getAllCompanies(),
      getCompany(mergedSett.activeCompanyId),
      getAllCustomers(),
      getAllProducts(),
      getAllInvoicesWithItems(),
      getAllCreditNotes(),
      getAllDebitNotes(),
      getAllPurchases(),
      getAllPayments(),
      getAllGstReturns(),
      getAllEwayBills(),
    ]);
    setCompanies(allComps);
    const blankBase = createBlankCompanyProfile(comp.id);
    setCompany({
      ...blankBase,
      ...comp,
      stateBranches: Array.isArray(comp.stateBranches) ? comp.stateBranches : [],
    });
    setSettings(mergedSett);
    setCustomers(custs);
    setProducts(prods);
    setInvoices(invs);
    setNotes([...cNotes, ...dNotes].sort((a, b) => b.noteDate.localeCompare(a.noteDate)));
    setPurchases(purs);
    setPayments(pays);
    setGstReturnsLog(logs);
    setEwayBills(ewbs);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  const handleNavigate = (tab: string) => {
    setActiveNav(tab as NavKey);
    setMobileMenuOpen(false);
    if (tab !== 'new-invoice') {
      setEditingInvoice(null);
    }
  };

  const handleSaveInvoice = async (invoice: Invoice, items: InvoiceItem[], incrementSeqForFy?: string) => {
    await saveInvoiceWithItems(invoice, items);
    if (incrementSeqForFy) {
      const cfg = settings.fyConfigs[incrementSeqForFy] || {
        financialYear: incrementSeqForFy,
        nextNumber: invoice.sequenceNumber,
        prefix: '',
        suffix: '/AK',
        padLength: 4,
        nextCreditNoteNumber: 1,
        nextDebitNoteNumber: 1,
      };
      if (invoice.sequenceNumber >= cfg.nextNumber) {
        const updatedSettings: AppSettings = {
          ...settings,
          fyConfigs: {
            ...settings.fyConfigs,
            [incrementSeqForFy]: {
              ...cfg,
              nextNumber: invoice.sequenceNumber + 1,
            },
          },
          updatedAt: new Date().toISOString(),
        };
        await saveSettings(updatedSettings);
        setSettings(updatedSettings);
      }
    }
    const refreshed = await getAllInvoicesWithItems();
    setInvoices(refreshed);
  };

  const handleUpdateStock = async (items: InvoiceItem[]) => {
    const prods = await getAllProducts();
    for (const item of items) {
      if (!item.productId) continue;
      const p = prods.find((pr) => pr.id === item.productId);
      if (p) {
        await saveProduct({
          ...p,
          stockQuantity: Math.max(0, round2(p.stockQuantity - item.qty)),
          updatedAt: new Date().toISOString(),
        });
      }
    }
    setProducts(await getAllProducts());
  };

  const handleCancelInvoice = async (invoiceId: string, reason: string) => {
    const target = invoices.find((i) => i.id === invoiceId);
    if (!target) return;
    const { items, ...invOnly } = target;
    await saveInvoiceWithItems(
      {
        ...invOnly,
        status: 'Cancelled',
        cancellationReason: reason,
        cancelledAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      items
    );
    setInvoices(await getAllInvoicesWithItems());
  };

  const handleDeleteInvoice = async (invoiceId: string) => {
    await deleteInvoiceRecord(invoiceId);
    setInvoices(await getAllInvoicesWithItems());
  };

  const handleRecordPayment = async (invoice: Invoice, payment: PaymentRecord) => {
    await savePayment(payment);
    const target = invoices.find((i) => i.id === invoice.id);
    if (target) {
      const newPaid = round2(target.amountPaid + payment.amount);
      const { items, ...invOnly } = target;
      await saveInvoiceWithItems(
        {
          ...invOnly,
          amountPaid: Math.min(target.grandTotal, newPaid),
          paymentStatus: newPaid >= target.grandTotal - 0.5 ? 'Paid' : 'Partial',
          updatedAt: new Date().toISOString(),
        },
        items
      );
    }
    const [invs, pays] = await Promise.all([getAllInvoicesWithItems(), getAllPayments()]);
    setInvoices(invs);
    setPayments(pays);
  };

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeNav) || NAV_ITEMS[0];

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-700 text-sm font-medium">
        Loading GST TAX INVOICE local database...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0F294A] text-white border-r border-slate-800 z-30 no-print">
        <div className="flex items-center gap-3 px-4 py-4 border-b border-white/10">
          <img
            src="/pwa-192x192.png"
            alt="GST TAX INVOICE App Icon"
            className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/15"
            referrerPolicy="no-referrer"
          />
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight truncate text-white">GST TAX INVOICE</div>
            <div className="text-[11px] text-blue-200 truncate">{company.name}</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-white text-[#0F294A] font-semibold shadow-sm'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#0F294A]' : 'text-blue-200'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="px-4 py-3 border-t border-white/10 text-[11px] text-blue-200/80 font-mono-num">
          <div>GSTIN: {company.gstin}</div>
          <div>FY {settings.activeFinancialYear} · Offline Ready</div>
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-[85vw] bg-[#0F294A] text-white h-full flex flex-col shadow-2xl z-10">
            <div className="flex items-center justify-between px-4 py-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pwa-192x192.png"
                  alt="GST TAX INVOICE App Icon"
                  className="w-9 h-9 rounded-lg object-cover"
                  referrerPolicy="no-referrer"
                />
                <div>
                  <div className="text-sm font-bold text-white">GST TAX INVOICE</div>
                  <div className="text-[11px] text-blue-200">{company.name}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg text-blue-200 hover:bg-white/10"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-3 rounded-lg text-sm font-medium cursor-pointer min-h-[44px] ${
                      isActive ? 'bg-white text-[#0F294A] font-semibold' : 'text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-14 pt-safe bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-700 hover:bg-slate-100 min-h-[44px] min-w-[44px] flex items-center justify-center"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">{activeNavMeta.label}</h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeNav !== 'new-invoice' && (
              <button
                type="button"
                onClick={() => handleNavigate('new-invoice')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163A66] whitespace-nowrap shrink-0 min-h-[38px] cursor-pointer"
              >
                <FilePlus2 className="w-4 h-4" />
                <span className="hidden sm:inline">New Invoice</span>
                <span className="sm:hidden">Bill</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {activeNav === 'dashboard' && (
            <DashboardView
              company={company}
              invoices={invoices}
              activeFY={settings.activeFinancialYear}
              onChangeFY={async (fy) => {
                const updated = { ...settings, activeFinancialYear: fy, updatedAt: new Date().toISOString() };
                await saveSettings(updated);
                setSettings(updated);
              }}
              onCreateInvoice={() => handleNavigate('new-invoice')}
              onPreviewInvoice={(inv) => setPreviewInvoice(inv)}
              onNavigate={handleNavigate}
            />
          )}

          {activeNav === 'new-invoice' && (
            <NewInvoiceView
              company={company}
              settings={settings}
              customers={customers}
              products={products}
              existingInvoices={invoices}
              editingInvoice={editingInvoice}
              importedDraft={importedSalesDraft}
              onClearImportedDraft={() => setImportedSalesDraft(null)}
              onSaveInvoice={handleSaveInvoice}
              onUpdateStock={handleUpdateStock}
              onSavedAndPreview={(saved) => {
                setEditingInvoice(null);
                setPreviewInvoice(saved);
                setActiveNav('register');
              }}
              onCancelEdit={() => {
                setEditingInvoice(null);
                setActiveNav('register');
              }}
            />
          )}

          {activeNav === 'register' && (
            <InvoiceRegisterView
              invoices={invoices}
              onPreviewInvoice={(inv) => setPreviewInvoice(inv)}
              onEditInvoice={(inv) => {
                setEditingInvoice(inv);
                setActiveNav('new-invoice');
              }}
              onImportInvoice={(data, targetType) => {
                if (targetType === 'purchase') {
                  setImportedPurchaseDraft(data);
                  setActiveNav('purchases');
                } else {
                  setEditingInvoice(null);
                  setImportedSalesDraft(data);
                  setActiveNav('new-invoice');
                }
              }}
              onCancelInvoice={handleCancelInvoice}
              onDeleteInvoice={handleDeleteInvoice}
              onRecordPayment={handleRecordPayment}
            />
          )}

          {activeNav === 'eway-bill' && (
            <EwayBillView
              company={company}
              settings={settings}
              invoices={invoices}
              ewayBills={ewayBills}
              onSaveEwayBill={async (ewb, invoiceToSync) => {
                await saveEwayBill(ewb);
                if (invoiceToSync) {
                  const { items, ...invOnly } = invoiceToSync;
                  await saveInvoiceWithItems(invOnly, items);
                  setInvoices(await getAllInvoicesWithItems());
                }
                setEwayBills(await getAllEwayBills());
              }}
            />
          )}

          {activeNav === 'customers' && (
            <CustomersView
              customers={customers}
              onSaveCustomer={async (c) => {
                await saveCustomer(c);
                setCustomers(await getAllCustomers());
              }}
              onDeleteCustomer={async (id) => {
                await deleteCustomer(id);
                setCustomers(await getAllCustomers());
              }}
            />
          )}

          {activeNav === 'products' && (
            <ProductsView
              products={products}
              onSaveProduct={async (p) => {
                await saveProduct(p);
                setProducts(await getAllProducts());
              }}
              onDeleteProduct={async (id) => {
                await deleteProduct(id);
                setProducts(await getAllProducts());
              }}
            />
          )}

          {activeNav === 'purchases' && (
            <PurchasesView
              company={company}
              purchases={purchases}
              importedDraft={importedPurchaseDraft}
              onClearImportedDraft={() => setImportedPurchaseDraft(null)}
              onSavePurchase={async (bill) => {
                await savePurchase(bill);
                setPurchases(await getAllPurchases());
              }}
              onDeletePurchase={async (id) => {
                await deletePurchase(id);
                setPurchases(await getAllPurchases());
              }}
            />
          )}

          {activeNav === 'notes' && (
            <NotesView
              settings={settings}
              invoices={invoices}
              notes={notes}
              onSaveNote={async (n) => {
                await saveNote(n);
                const [cn, dn] = await Promise.all([getAllCreditNotes(), getAllDebitNotes()]);
                setNotes([...cn, ...dn].sort((a, b) => b.noteDate.localeCompare(a.noteDate)));
              }}
              onDeleteNote={async (id, type) => {
                await deleteNote(id, type);
                const [cn, dn] = await Promise.all([getAllCreditNotes(), getAllDebitNotes()]);
                setNotes([...cn, ...dn].sort((a, b) => b.noteDate.localeCompare(a.noteDate)));
              }}
            />
          )}

          {activeNav === 'sales-reports' && <SalesReportsView invoices={invoices} customers={customers} />}

          {activeNav === 'gst-reports' && (
            <GstReportsView settings={settings} invoices={invoices} purchases={purchases} notes={notes} />
          )}

          {activeNav === 'gstr1' && (
            <Gstr1ExportView
              company={company}
              settings={settings}
              invoices={invoices}
              notes={notes}
              gstReturnsLog={gstReturnsLog}
              onLogGstReturn={async (log) => {
                await saveGstReturnLog(log);
                setGstReturnsLog(await getAllGstReturns());
              }}
            />
          )}

          {activeNav === 'excel' && (
            <ExcelExportView
              invoices={invoices}
              purchases={purchases}
              notes={notes}
              customers={customers}
              products={products}
              payments={payments}
            />
          )}

          {activeNav === 'settings' && (
            <CompanySettingsView
              company={company}
              companies={companies}
              settings={settings}
              onSaveCompany={async (c) => {
                const saved = await saveCompany(c);
                const allComps = await getAllCompanies();
                setCompanies(allComps);
                setCompany(saved);
                if (settings.activeCompanyId !== saved.id) {
                  const nextSettings: AppSettings = {
                    ...settings,
                    activeCompanyId: saved.id,
                    updatedAt: new Date().toISOString(),
                  };
                  await saveSettings(nextSettings);
                  setSettings(nextSettings);
                }
                return saved;
              }}
              onSelectCompany={async (companyId) => {
                const target = await getCompany(companyId);
                setCompany(target);
                const nextSettings: AppSettings = {
                  ...settings,
                  activeCompanyId: target.id,
                  updatedAt: new Date().toISOString(),
                };
                await saveSettings(nextSettings);
                setSettings(nextSettings);
              }}
              onDeleteCompany={async (companyId) => {
                await deleteCompany(companyId);
                const remaining = await getAllCompanies();
                setCompanies(remaining);
                const nextComp = remaining.length > 0 ? remaining[0] : createBlankCompanyProfile();
                setCompany(nextComp);
                const nextSettings: AppSettings = {
                  ...settings,
                  activeCompanyId: remaining.length > 0 ? nextComp.id : '',
                  updatedAt: new Date().toISOString(),
                };
                await saveSettings(nextSettings);
                setSettings(nextSettings);
              }}
              onClearAllCompanyData={async () => {
                await clearAllBusinessData();
                const freshSett: AppSettings = {
                  ...settings,
                  activeCompanyId: '',
                  updatedAt: new Date().toISOString(),
                };
                await saveSettings(freshSett);
                await loadAllData();
              }}
              onSaveSettings={async (s) => {
                await saveSettings(s);
                setSettings(s);
              }}
            />
          )}

          {activeNav === 'backup' && (
            <BackupRestoreView
              invoices={invoices}
              purchases={purchases}
              notes={notes}
              customers={customers}
              products={products}
              payments={payments}
              onReloadAll={loadAllData}
            />
          )}
        </main>
      </div>

      {/* Android Mobile Fixed Bottom Navigation Bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur border-t border-slate-200 grid grid-cols-5 items-center h-16 pb-safe no-print">
        {[
          { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
          { id: 'new-invoice', label: 'New Bill', icon: FilePlus2 },
          { id: 'register', label: 'Invoices', icon: ReceiptText },
          { id: 'eway-bill', label: 'E-Way', icon: Truck },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeNav === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleNavigate(tab.id)}
              className={`flex flex-col items-center justify-center h-full min-h-[44px] ${
                active ? 'text-[#0F294A] font-bold' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] mt-0.5 tracking-tight">{tab.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center h-full min-h-[44px] text-slate-600"
        >
          <Menu className="w-5 h-5" />
          <span className="text-[10px] mt-0.5 tracking-tight">More</span>
        </button>
      </nav>

      <OfflineIndicator />
      <InvoicePreviewModal
        invoice={previewInvoice}
        company={company}
        defaultTemplate={settings.defaultInvoiceTemplate}
        onEdit={(inv) => {
          setEditingInvoice(inv);
          setActiveNav('new-invoice');
        }}
        onClose={() => setPreviewInvoice(null)}
      />
    </div>
  );
}
