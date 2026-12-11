import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderCheck,
  HardDrive,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  exportFullBackupJson,
  FullBackupPayload,
  restoreFullBackupJson,
} from '../db/database';
import { exportFullAccountingWorkbook } from '../utils/excelExporter';
import { CreditDebitNote, Customer, InvoiceWithItems, PaymentRecord, Product, PurchaseBill } from '../types/gst';
import { ConfirmDialog } from '../components/ConfirmDialog';

interface BackupRestoreViewProps {
  invoices: InvoiceWithItems[];
  purchases: PurchaseBill[];
  notes: CreditDebitNote[];
  customers: Customer[];
  products: Product[];
  payments: PaymentRecord[];
  onReloadAll: () => Promise<void>;
}

interface SaveFilePickerWindow extends Window {
  showSaveFilePicker?: (options?: {
    suggestedName?: string;
    types?: Array<{ description?: string; accept: Record<string, string[]> }>;
  }) => Promise<{
    name?: string;
    createWritable: () => Promise<{
      write: (data: Blob | string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

const LAST_BACKUP_KEY = 'gst_tax_invoice_last_backup_at';

export const BackupRestoreView: React.FC<BackupRestoreViewProps> = ({
  invoices,
  purchases,
  notes,
  customers,
  products,
  payments,
  onReloadAll,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [pendingRestore, setPendingRestore] = useState<FullBackupPayload | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [lastBackupAt, setLastBackupAt] = useState<string>(() => {
    try {
      return localStorage.getItem(LAST_BACKUP_KEY) || '';
    } catch {
      return '';
    }
  });
  const [storageInfo, setStorageInfo] = useState<{
    usedLabel: string;
    quotaLabel: string;
    persisted: boolean | null;
  }>({
    usedLabel: 'Local IndexedDB',
    quotaLabel: 'Browser Storage',
    persisted: null,
  });

  const supportsFilePicker =
    typeof window !== 'undefined' && typeof (window as SaveFilePickerWindow).showSaveFilePicker === 'function';

  const refreshStorageStatus = async () => {
    try {
      const persisted = navigator.storage?.persisted ? await navigator.storage.persisted() : null;
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        const usedMb = ((est.usage || 0) / (1024 * 1024)).toFixed(2);
        const quotaGb = ((est.quota || 0) / (1024 * 1024 * 1024)).toFixed(1);
        setStorageInfo({
          usedLabel: `${usedMb} MB`,
          quotaLabel: `${quotaGb} GB available`,
          persisted,
        });
      } else {
        setStorageInfo((prev) => ({ ...prev, persisted }));
      }
    } catch {
      // ignore unsupported storage estimation
    }
  };

  useEffect(() => {
    refreshStorageStatus();
  }, []);

  const recordBackupTimestamp = () => {
    const now = new Date().toISOString();
    setLastBackupAt(now);
    try {
      localStorage.setItem(LAST_BACKUP_KEY, now);
    } catch {
      // ignore storage errors
    }
  };

  const triggerDownloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJsonBackup = async () => {
    setErrorMsg('');
    setStatusMsg('');
    const payload = await exportFullBackupJson();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const filename = `GST_Tax_Invoice_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    triggerDownloadBlob(blob, filename);
    recordBackupTimestamp();
    setStatusMsg(`Full local JSON backup "${filename}" saved to your Downloads folder.`);
  };

  const handleSaveToLocalFolder = async () => {
    setErrorMsg('');
    setStatusMsg('');
    const picker = (window as SaveFilePickerWindow).showSaveFilePicker;
    if (!picker) {
      await handleDownloadJsonBackup();
      return;
    }

    try {
      const filename = `GST_Tax_Invoice_Backup_${new Date().toISOString().slice(0, 10)}.json`;
      const handle = await picker({
        suggestedName: filename,
        types: [
          {
            description: 'GST Tax Invoice Backup (JSON)',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
      const payload = await exportFullBackupJson();
      const writable = await handle.createWritable();
      await writable.write(JSON.stringify(payload, null, 2));
      await writable.close();
      recordBackupTimestamp();
      setStatusMsg(`Backup saved directly to local system file "${handle.name || filename}".`);
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save backup file to selected folder.');
    }
  };

  const handleDownloadExcelBackup = () => {
    setErrorMsg('');
    exportFullAccountingWorkbook(
      { invoices, purchases, notes, customers, products, payments },
      'GST_Tax_Invoice_Full_Backup'
    );
    recordBackupTimestamp();
    setStatusMsg('14-sheet Excel accounting backup downloaded to your system.');
  };

  const handleDownloadCompleteBundle = async () => {
    setErrorMsg('');
    await handleDownloadJsonBackup();
    exportFullAccountingWorkbook(
      { invoices, purchases, notes, customers, products, payments },
      'GST_Tax_Invoice_Full_Backup'
    );
    recordBackupTimestamp();
    setStatusMsg('Both Full JSON Backup and 14-sheet Excel Workbook downloaded to your system.');
  };

  const handleRequestPersistentStorage = async () => {
    setErrorMsg('');
    try {
      if (!navigator.storage?.persist) {
        setStatusMsg('Your device already keeps local IndexedDB data across restarts.');
        return;
      }
      const granted = await navigator.storage.persist();
      await refreshStorageStatus();
      setStatusMsg(
        granted
          ? 'Persistent local storage enabled — browser will protect your local GST database from automatic cleanup.'
          : 'Browser keeps your IndexedDB data locally; export periodic JSON backups for extra safety.'
      );
    } catch {
      setErrorMsg('Could not update persistent storage setting on this browser.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg('');
    setStatusMsg('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as FullBackupPayload;
      if (!parsed || !parsed.stores || !Array.isArray(parsed.stores.invoices)) {
        throw new Error('Selected JSON file is not a valid GST Tax Invoice backup.');
      }
      setPendingRestore(parsed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to parse backup JSON.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Local Persistence Status */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">Local System Storage, Backup &amp; Restore</h2>
          <p className="text-xs text-slate-500 mt-1">
            All invoices, customers, products, and GSTR-1 records are stored privately on your own device (IndexedDB) with zero cloud account required.
            Save JSON/Excel backups directly to any local Windows folder (including a synced Drive folder) or Android device storage.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadCompleteBundle}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163A66] cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download Full Backup (JSON + Excel)</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Local Storage Health Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-slate-500 font-medium">Local Device Space Used</div>
            <div className="text-base font-bold text-slate-900 font-mono-num mt-0.5">{storageInfo.usedLabel}</div>
            <div className="text-[11px] text-slate-500">{storageInfo.quotaLabel}</div>
          </div>
          <HardDrive className="w-6 h-6 text-[#0F294A]" />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-slate-500 font-medium">Last System Backup</div>
            <div className="text-sm font-bold text-slate-900 mt-0.5">
              {lastBackupAt ? new Date(lastBackupAt).toLocaleString('en-IN') : 'Not exported yet'}
            </div>
            <div className="text-[11px] text-slate-500">Recommended weekly</div>
          </div>
          <FolderCheck className="w-6 h-6 text-emerald-700" />
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-2">
          <div>
            <div className="text-slate-500 font-medium">Local Database Protection</div>
            <div className="text-sm font-bold text-slate-900 mt-0.5">
              {storageInfo.persisted === true
                ? 'Protected (Persistent)'
                : storageInfo.persisted === false
                ? 'Standard Browser Cache'
                : 'Offline IndexedDB'}
            </div>
          </div>
          <button
            type="button"
            onClick={handleRequestPersistentStorage}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 font-semibold text-[#0F294A] cursor-pointer shrink-0"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{storageInfo.persisted ? 'Verified' : 'Protect Data'}</span>
          </button>
        </div>
      </div>

      {/* Backup & Restore Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">1. Save Full JSON Backup</h3>
            <p className="text-xs text-slate-600 mt-1">
              Exports all 12 IndexedDB stores (Company, Digital Signature, Branches, Customers, Products, Invoices, Line Items, E-Way Bills, Notes, Purchases, Payments &amp; Settings).
            </p>
          </div>
          <div className="space-y-2">
            {supportsFilePicker && (
              <button
                type="button"
                onClick={handleSaveToLocalFolder}
                className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163A66] cursor-pointer"
              >
                <FolderCheck className="w-4 h-4" />
                <span>Choose Local Folder &amp; Save (.json)</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadJsonBackup}
              className={`inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 text-xs font-semibold rounded-lg cursor-pointer ${
                supportsFilePicker
                  ? 'text-[#0F294A] bg-slate-100 hover:bg-slate-200'
                  : 'text-white bg-[#0F294A] hover:bg-[#163A66]'
              }`}
            >
              <Download className="w-4 h-4" />
              <span>Download JSON Backup</span>
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">2. Excel Accounting Backup</h3>
            <p className="text-xs text-slate-600 mt-1">
              Downloads a 14-worksheet Excel workbook containing every register, ledger, and HSN/GST summary for your CA or local audit archive.
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadExcelBackup}
            className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Download Excel Backup</span>
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">3. Restore from JSON File</h3>
            <p className="text-xs text-slate-600 mt-1">
              Restores any previously saved `.json` backup from your PC or mobile storage into IndexedDB after validation and confirmation.
            </p>
          </div>
          <div>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Select JSON Backup File</span>
            </button>
          </div>
        </div>
      </div>

      {/* Database Inventory */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h3 className="text-sm font-bold text-slate-900 mb-3">Local IndexedDB Storage Summary</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          {[
            { label: 'Customers', count: customers.length },
            { label: 'Products', count: products.length },
            { label: 'Tax Invoices', count: invoices.length },
            { label: 'Purchase Bills', count: purchases.length },
            { label: 'Credit/Debit Notes', count: notes.length },
            { label: 'Payment Logs', count: payments.length },
          ].map((s) => (
            <div key={s.label} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-slate-500">{s.label}</div>
              <div className="text-lg font-bold text-slate-900 font-mono-num mt-0.5">{s.count}</div>
            </div>
          ))}
        </div>
      </div>

      <ConfirmDialog
        open={!!pendingRestore}
        title="Restore Database Backup"
        description={`This will replace current local records with the backup exported on ${
          pendingRestore ? new Date(pendingRestore.exportedAt).toLocaleString() : ''
        } (${pendingRestore?.stores.invoices.length || 0} invoices, ${
          pendingRestore?.stores.customers.length || 0
        } customers). Continue?`}
        confirmLabel="Restore Backup"
        danger={false}
        onConfirm={async () => {
          if (pendingRestore) {
            await restoreFullBackupJson(pendingRestore);
            await onReloadAll();
            setPendingRestore(null);
            setStatusMsg('Backup restored successfully into local IndexedDB.');
          }
        }}
        onCancel={() => setPendingRestore(null)}
      />
    </div>
  );
};
