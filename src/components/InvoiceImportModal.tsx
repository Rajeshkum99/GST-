import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, FileText, FileUp, Image as ImageIcon, Loader2, Sparkles, X } from 'lucide-react';
import { ExtractedInvoiceData, extractInvoiceFromFile } from '../utils/aiAssistant';
import { formatINR } from '../utils/numberToWords';

interface InvoiceImportModalProps {
  open: boolean;
  defaultTargetType: 'sales' | 'purchase';
  allowSwitchTarget?: boolean;
  onClose: () => void;
  onImport: (data: ExtractedInvoiceData, targetType: 'sales' | 'purchase') => void;
}

const ACCEPTED_EXTENSIONS =
  '.pdf,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif,.xlsx,.xls,.ods,.csv,.txt,.xml,.json,.html,.htm';

export const InvoiceImportModal: React.FC<InvoiceImportModalProps> = ({
  open,
  defaultTargetType,
  allowSwitchTarget = false,
  onClose,
  onImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [targetType, setTargetType] = useState<'sales' | 'purchase'>(defaultTargetType);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [extracted, setExtracted] = useState<ExtractedInvoiceData | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (open) {
      setTargetType(defaultTargetType);
      setSelectedFile(null);
      setPreviewUrl(null);
      setErrorMsg('');
      setExtracted(null);
      setExtracting(false);
    }
  }, [open, defaultTargetType]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!open) return null;

  const processFile = async (file: File, modeOverride?: 'sales' | 'purchase') => {
    const mode = modeOverride || targetType;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setErrorMsg('');
    setExtracted(null);

    if (file.type.startsWith('image/')) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl(null);
    }

    setExtracting(true);
    try {
      const result = await extractInvoiceFromFile(file, mode);
      setExtracted(result);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to extract invoice data.');
    } finally {
      setExtracting(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const partyToImport = extracted
    ? targetType === 'purchase'
      ? extracted.seller
      : extracted.billedTo
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-3xl bg-white rounded-xl border border-slate-200 shadow-2xl my-4 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#0F294A]" />
              <span>Extract &amp; Import Invoice Data</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload PDF, JPG/PNG/WEBP photo, Excel (.xlsx/.xls), CSV, XML, JSON, or Text bill
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
            aria-label="Close import modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {allowSwitchTarget && (
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-700">Import As:</span>
              <div className="inline-flex p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setTargetType('sales');
                    if (selectedFile) processFile(selectedFile, 'sales');
                  }}
                  className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                    targetType === 'sales' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Sales Tax Invoice
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTargetType('purchase');
                    if (selectedFile) processFile(selectedFile, 'purchase');
                  }}
                  className={`px-3 py-1.5 rounded-md font-medium cursor-pointer ${
                    targetType === 'purchase' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Supplier Purchase Bill (ITC)
                </button>
              </div>
            </div>
          )}

          {/* Upload Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
              isDragging
                ? 'border-[#0F294A] bg-blue-50/50'
                : 'border-slate-300 bg-slate-50/70 hover:border-[#0F294A] hover:bg-slate-50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_EXTENSIONS}
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex flex-col items-center gap-2">
              <div className="w-11 h-11 rounded-full bg-white border border-slate-200 flex items-center justify-center text-[#0F294A] shadow-sm">
                <FileUp className="w-5 h-5" />
              </div>
              <div className="text-sm font-bold text-slate-800">
                {selectedFile ? selectedFile.name : 'Tap to choose or drag & drop an invoice file'}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5" /> PDF
                </span>
                <span className="inline-flex items-center gap-1">
                  <ImageIcon className="w-3.5 h-3.5" /> JPG / PNG / WEBP
                </span>
                <span className="inline-flex items-center gap-1">
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Excel / CSV / XML / JSON / TXT
                </span>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 font-medium">{errorMsg}</div>
          )}

          {extracting && (
            <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center gap-3 text-sm font-semibold text-[#0F294A]">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Reading document &amp; extracting GST invoice line items...</span>
            </div>
          )}

          {/* Extracted Preview */}
          {extracted && (
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Extraction Complete — Review Before Importing</div>
                  <div>{extracted.extractionNotes}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {previewUrl && (
                  <div className="border border-slate-200 rounded-lg p-2 bg-slate-50 flex items-center justify-center max-h-48 overflow-hidden">
                    <img src={previewUrl} alt="Uploaded invoice preview" className="max-h-44 object-contain rounded" />
                  </div>
                )}

                <div
                  className={`border border-slate-200 rounded-lg p-3 space-y-1.5 bg-slate-50/50 ${
                    previewUrl ? 'md:col-span-2' : 'md:col-span-3'
                  }`}
                >
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <div className="text-[10px] text-slate-500">Invoice / Bill No</div>
                      <div className="font-mono-num font-bold text-slate-900">{extracted.invoiceNo || '-'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Date</div>
                      <div className="font-mono-num font-semibold text-slate-800">{extracted.invoiceDate || '-'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Place of Supply</div>
                      <div className="font-mono-num font-semibold text-slate-800">{extracted.placeOfSupplyCode || '-'}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Document Total</div>
                      <div className="font-mono-num font-bold text-[#0F294A]">
                        ₹{formatINR(extracted.grandTotal || 0, 2)}
                      </div>
                    </div>
                  </div>

                  {partyToImport && (
                    <div className="pt-2 border-t border-slate-200">
                      <div className="text-[10px] text-slate-500">
                        {targetType === 'purchase' ? 'Extracted Supplier (Seller)' : 'Extracted Customer (Billed To)'}
                      </div>
                      <div className="font-bold text-slate-900">{partyToImport.name || '-'}</div>
                      <div className="text-slate-600">{partyToImport.address || '-'}</div>
                      <div className="font-mono-num text-slate-700 mt-0.5">
                        GSTIN: {partyToImport.gstin || 'Unregistered'} · State: {partyToImport.stateCode || '-'}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Line Items Table */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 font-bold text-slate-800">
                  Extracted Line Items ({(extracted.items ?? []).length})
                </div>
                <div className="overflow-x-auto max-h-48 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500 bg-white">
                        <th className="py-1.5 px-3">#</th>
                        <th className="py-1.5 px-3">Description</th>
                        <th className="py-1.5 px-2">HSN/SAC</th>
                        <th className="py-1.5 px-2 text-right">Qty</th>
                        <th className="py-1.5 px-2 text-right">Price</th>
                        <th className="py-1.5 px-3 text-right">GST %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(extracted.items ?? []).map((it, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 px-3 font-mono-num">{idx + 1}</td>
                          <td className="py-1.5 px-3 font-medium text-slate-800">{it.description}</td>
                          <td className="py-1.5 px-2 font-mono-num">{it.hsnCode || '-'}</td>
                          <td className="py-1.5 px-2 text-right font-mono-num">
                            {it.qty} {it.unit}
                          </td>
                          <td className="py-1.5 px-2 text-right font-mono-num">₹{formatINR(it.price, 2)}</td>
                          <td className="py-1.5 px-3 text-right font-mono-num">{it.gstRate}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-end gap-3 bg-slate-50 rounded-b-xl">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!extracted || extracting}
            onClick={() => {
              if (extracted) {
                onImport(extracted, targetType);
              }
            }}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0F294A] rounded-lg hover:bg-[#163A66] disabled:opacity-45 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {targetType === 'purchase' ? 'Import into Purchase Bill' : 'Import into Tax Invoice'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
