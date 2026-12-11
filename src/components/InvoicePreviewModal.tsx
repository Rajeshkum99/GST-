import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Pencil, Printer, ShieldCheck, X } from 'lucide-react';
import { CompanyProfile, InvoiceCopyType, InvoiceTemplateId, InvoiceWithItems } from '../types/gst';
import { buildHsnSummary } from '../utils/gstEngine';
import { amountToIndianWords, formatDateDDMMYYYY, formatDateDot, formatINR } from '../utils/numberToWords';
import { generateInvoicePdf } from '../utils/pdfInvoice';
import { formatSignatureTimestamp } from '../utils/signatureCrypto';

interface InvoicePreviewModalProps {
  invoice: InvoiceWithItems | null;
  company: CompanyProfile;
  defaultTemplate?: InvoiceTemplateId;
  onEdit?: (invoice: InvoiceWithItems) => void;
  onClose: () => void;
}

const COPY_TYPES: InvoiceCopyType[] = [
  'ORIGINAL FOR RECIPIENT',
  'DUPLICATE FOR TRANSPORTER',
  'TRIPLICATE FOR SUPPLIER',
];

const TEMPLATES: Array<{ id: InvoiceTemplateId; label: string }> = [
  { id: 'ak-classic', label: 'A.K. Classic' },
  { id: 'zoho-modern', label: 'Zoho Books Style' },
  { id: 'busy-accounting', label: 'Busy Accounting' },
  { id: 'tally-grid', label: 'Tally Prime Grid' },
];

export const InvoicePreviewModal: React.FC<InvoicePreviewModalProps> = ({
  invoice,
  company,
  defaultTemplate = 'ak-classic',
  onEdit,
  onClose,
}) => {
  const [copyType, setCopyType] = useState<InvoiceCopyType>('ORIGINAL FOR RECIPIENT');
  const [templateId, setTemplateId] = useState<InvoiceTemplateId>(defaultTemplate);
  const [qrImageUrl, setQrImageUrl] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [includeSignature, setIncludeSignature] = useState(false);

  useEffect(() => {
    setTemplateId(defaultTemplate);
  }, [defaultTemplate]);

  useEffect(() => {
    if (!invoice) return;
    const defaultShow =
      invoice.showDigitalSignature !== undefined
        ? Boolean(invoice.showDigitalSignature)
        : Boolean(company.enableDigitalSignatureByDefault || company.signatureImage);
    setIncludeSignature(defaultShow);
  }, [invoice, company.enableDigitalSignatureByDefault, company.signatureImage]);

  useEffect(() => {
    let mounted = true;
    const rawQr = (invoice?.signedQrCode || '').trim();
    if (rawQr) {
      QRCode.toDataURL(rawQr, { width: 160, margin: 1 })
        .then((url) => {
          if (mounted) setQrImageUrl(url);
        })
        .catch(() => {
          if (mounted) setQrImageUrl(null);
        });
    } else {
      setQrImageUrl(null);
    }
    return () => {
      mounted = false;
    };
  }, [invoice]);

  if (!invoice) return null;

  const hsnRows = buildHsnSummary(invoice.items);
  const totalQty = invoice.items.reduce((s, i) => s + i.qty, 0);
  const headerAddress = invoice.originAddress || company.address;
  const headerGstin = invoice.originGstin || company.gstin;
  const signatoryLabel = invoice.signatoryName || company.signatureSignatoryName || company.defaultMadeBy || 'Authorised Signatory';
  const signatoryDesig = invoice.signatoryDesignation || company.signatureDesignation || 'Authorised Signatory';
  const signedHashShort = invoice.digitalSignatureHash ? invoice.digitalSignatureHash.slice(0, 16) : '';
  const signedAtDisplay = formatSignatureTimestamp(invoice.digitallySignedAt || invoice.updatedAt);

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      await generateInvoicePdf(
        { ...invoice, showDigitalSignature: includeSignature },
        company,
        copyType,
        'download',
        templateId
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-2 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-4xl bg-white rounded-xl shadow-2xl border border-slate-200 flex flex-col max-h-[95vh]">
        {/* Modal Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 bg-slate-50 rounded-t-xl no-print">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value as InvoiceTemplateId)}
              aria-label="Invoice Template"
              className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-800"
            >
              {TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  Template: {t.label}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 overflow-x-auto">
              {COPY_TYPES.map((ct) => (
                <button
                  key={ct}
                  type="button"
                  onClick={() => setCopyType(ct)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    copyType === ct
                      ? 'bg-[#0F294A] text-white'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {ct.split(' ')[0]}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setIncludeSignature((v) => !v)}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                includeSignature
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
              title="Toggle Digital Signature & e-Sign Stamp"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Digital Sign: {includeSignature ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onEdit && invoice.status === 'Active' && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(invoice);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0F294A] bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 cursor-pointer min-h-[38px]"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer min-h-[38px]"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const phone = (invoice.billedTo.mobile || '').replace(/\D/g, '');
                const text = encodeURIComponent(
                  `Hello *${invoice.billedTo.name}*,\n\nHere is your Tax Invoice *#${invoice.invoiceNo}* dated ${formatDateDDMMYYYY(invoice.invoiceDate)} from *${company.name}*.\n\n*Grand Total:* ₹${formatINR(invoice.grandTotal, 2)}\n*Payment Status:* ${invoice.paymentStatus}\n\nThank you for your business!`
                );
                const waUrl = phone ? `https://wa.me/91${phone}?text=${text}` : `https://api.whatsapp.com/send?text=${text}`;
                window.open(waUrl, '_blank');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 cursor-pointer min-h-[38px]"
              title="Share invoice details via WhatsApp"
            >
              <span>WhatsApp</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloading}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F294A] rounded-lg hover:bg-[#163A66] disabled:opacity-60 cursor-pointer min-h-[38px]"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{downloading ? 'Generating PDF...' : 'Download A4 PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200 cursor-pointer"
              aria-label="Close invoice preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable A4 Tax Invoice Replica */}
        <div className="overflow-y-auto p-3 sm:p-6 bg-slate-100">
          {templateId === 'zoho-modern' ? (
            <div className="mx-auto max-w-[790px] bg-white border border-slate-200 text-slate-900 text-[11px] leading-snug shadow-sm rounded-lg overflow-hidden">
              <div className="bg-[#0F294A] text-white p-5 flex flex-col sm:flex-row justify-between items-center gap-4">
                <div className="flex items-center gap-3">
                  {company.logoImage && company.showLogoOnInvoice !== false && (
                    <img src={company.logoImage} alt="Company Logo" className="w-14 h-14 object-contain bg-white rounded-lg p-1 shrink-0" />
                  )}
                  <div>
                    <h2 className="text-xl font-bold uppercase tracking-wide">{company.name}</h2>
                    <p className="text-blue-100 text-[11px] mt-0.5">{headerAddress}</p>
                    <p className="text-blue-100 text-[10.5px]">
                      GSTIN: <span className="font-mono-num font-semibold text-white">{headerGstin}</span> · PAN:{' '}
                      <span className="font-mono-num">{company.pan}</span>
                    </p>
                    <p className="text-blue-200 text-[10.5px]">
                      Tel: {company.telephone} · {company.email}
                    </p>
                  </div>
                </div>
                <div className="sm:text-right">
                  <div className="text-2xl font-extrabold tracking-tight">TAX INVOICE</div>
                  <div className="font-mono-num text-sm font-semibold text-blue-200"># {invoice.invoiceNo}</div>
                  <div className="text-[10px] text-blue-200 mt-1">{copyType}</div>
                </div>
              </div>

              <div className="p-5 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <div>
                    <div className="text-[10px] font-bold text-slate-500 mb-1">BILL TO</div>
                    <div className="font-bold text-slate-900">{invoice.billedTo.name}</div>
                    <div className="text-[10.5px] text-slate-600">{invoice.billedTo.address}</div>
                    <div className="mt-1 font-mono-num text-[10.5px]">GSTIN: {invoice.billedTo.gstin || 'Unregistered'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500 mb-1">SHIP TO</div>
                    <div className="font-bold text-slate-900">{invoice.shippedTo.name}</div>
                    <div className="text-[10.5px] text-slate-600">{invoice.shippedTo.address}</div>
                    <div className="mt-1 text-[10.5px]">
                      PoS: {invoice.placeOfSupplyName} ({invoice.placeOfSupplyCode})
                    </div>
                  </div>
                  <div className="space-y-1 text-[10.5px]">
                    <div className="text-[10px] font-bold text-slate-500 mb-1">INVOICE METADATA</div>
                    <div>
                      Date: <span className="font-mono-num font-semibold">{formatDateDDMMYYYY(invoice.invoiceDate)}</span>
                    </div>
                    <div>
                      PO No: <span className="font-mono-num">{invoice.poNumber || '-'}</span>
                    </div>
                    <div>
                      Vehicle: <span className="font-mono-num">{invoice.vehicleNo || '-'}</span>
                    </div>
                    {invoice.ewayBillNo && (
                      <div>
                        E-Way Bill: <span className="font-mono-num font-semibold">{invoice.ewayBillNo}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-[#0F294A] text-white">
                        <th className="py-2 px-3">#</th>
                        <th className="py-2 px-3">Item &amp; HSN/SAC</th>
                        <th className="py-2 px-3 text-right">Qty</th>
                        <th className="py-2 px-3 text-right">Rate</th>
                        <th className="py-2 px-3 text-right">Taxable</th>
                        <th className="py-2 px-3 text-right">{invoice.isInterState ? 'IGST' : 'CGST+SGST'}</th>
                        <th className="py-2 px-3 text-right">Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {invoice.items.map((item, idx) => (
                        <tr key={item.id}>
                          <td className="py-2.5 px-3 font-mono-num">{idx + 1}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-900">{item.description}</div>
                            <div className="text-[10px] text-slate-500 font-mono-num">HSN/SAC: {item.hsnCode}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num">
                            {formatINR(item.qty, 2)} {item.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num">{formatINR(item.price, 2)}</td>
                          <td className="py-2.5 px-3 text-right font-mono-num">{formatINR(item.taxableAmount, 2)}</td>
                          <td className="py-2.5 px-3 text-right font-mono-num">
                            {formatINR(
                              invoice.isInterState ? item.igstAmount : item.cgstAmount + item.sgstAmount,
                              2
                            )}{' '}
                            ({item.gstRate}%)
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-bold">
                            {formatINR(item.lineTotal, 2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-start">
                  <div className="space-y-2 text-[10.5px]">
                    <div>
                      <div className="font-bold text-slate-700">Total In Words</div>
                      <div className="font-semibold text-slate-900">{amountToIndianWords(invoice.grandTotal)}</div>
                    </div>
                    <div>
                      <div className="font-bold text-slate-700">Bank Details</div>
                      <div>
                        {company.bankName} · A/C: <span className="font-mono-num">{company.accountNumber}</span> · IFSC:{' '}
                        <span className="font-mono-num">{company.ifsc}</span>
                      </div>
                      <div className="text-slate-600">{company.branchAddress}</div>
                    </div>
                  </div>

                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span>Taxable Subtotal</span>
                      <span className="font-mono-num">₹{formatINR(invoice.taxableTotal, 2)}</span>
                    </div>
                    {invoice.isInterState ? (
                      <div className="flex justify-between">
                        <span>IGST</span>
                        <span className="font-mono-num">₹{formatINR(invoice.igstTotal, 2)}</span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between">
                          <span>CGST</span>
                          <span className="font-mono-num">₹{formatINR(invoice.cgstTotal, 2)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>SGST</span>
                          <span className="font-mono-num">₹{formatINR(invoice.sgstTotal, 2)}</span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between text-slate-500">
                      <span>Round Off</span>
                      <span className="font-mono-num">{invoice.roundOff.toFixed(2)}</span>
                    </div>
                    <div className="pt-2 border-t border-slate-300 flex justify-between font-bold text-sm text-[#0F294A]">
                      <span>Grand Total</span>
                      <span className="font-mono-num">₹{formatINR(invoice.grandTotal, 2)}</span>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 flex flex-wrap justify-between items-end gap-4 text-[10px]">
                  <div className="space-y-0.5 max-w-md">
                    <div className="font-bold">Terms &amp; Conditions</div>
                    {company.termsAndConditions.map((t, i) => (
                      <div key={i} className="text-slate-600">
                        {t}
                      </div>
                    ))}
                  </div>
                  {qrImageUrl && (
                    <img src={qrImageUrl} alt="E-Invoice QR" className="w-20 h-20 object-contain" referrerPolicy="no-referrer" />
                  )}
                  <div className="text-right space-y-1">
                    <div className="font-bold uppercase">For {company.name}</div>
                    {includeSignature ? (
                      <div className="flex flex-col items-end gap-1 pt-1">
                        {company.signatureImage && (
                          <img
                            src={company.signatureImage}
                            alt="Digital Signature"
                            className="h-11 max-w-[160px] object-contain"
                          />
                        )}
                        <div className="text-left border border-emerald-300 bg-emerald-50/70 rounded px-2 py-1 text-[9px] text-emerald-900 leading-tight">
                          <div className="font-bold">Digitally Signed by {signatoryLabel}</div>
                          <div>{signatoryDesig}</div>
                          <div>{signedAtDisplay}</div>
                          {signedHashShort && <div className="font-mono-num">SHA256: {signedHashShort}</div>}
                        </div>
                        <div className="text-[10.5px] font-medium">Authorised Signatory</div>
                      </div>
                    ) : (
                      <div className="mt-6">Authorised Signatory</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* A.K. Classic / Busy Accounting / Tally Grid Preview */
            <div
              className={`mx-auto max-w-[790px] bg-white border ${
                templateId === 'busy-accounting' ? 'border-2 border-slate-900' : 'border-slate-800'
              } text-slate-900 text-[11px] leading-snug shadow-sm`}
            >
              {/* Header Block */}
              <div
                className={`relative p-3 border-b border-slate-800 ${
                  templateId === 'busy-accounting' ? 'border-b-2 bg-slate-50/40' : ''
                }`}
              >
                <div className="text-right text-[10px] font-medium tracking-wide mb-1">{copyType}</div>
                <div className="flex flex-col sm:flex-row items-center gap-3">
                  {company.logoImage && company.showLogoOnInvoice !== false ? (
                    <div className="w-28 h-20 shrink-0 border border-slate-300 p-1 flex items-center justify-center bg-white">
                      <img src={company.logoImage} alt="Company Logo" className="max-w-full max-h-full object-contain" />
                    </div>
                  ) : null}
                  {!company.logoImage && templateId === 'ak-classic' && (
                    <div className="w-28 shrink-0 border border-slate-300 p-1 text-center bg-white">
                      <div className="bg-[#0F294A] text-white text-[9px] font-bold py-0.5 tracking-wide">
                        AK ENTERPRISES
                      </div>
                      <div className="divide-y divide-slate-200 text-[9px] font-bold">
                        <div className="py-0.5 text-blue-700">PHILIPS</div>
                        <div className="py-0.5 text-red-700">Racold</div>
                        <div className="py-0.5 text-[#0F294A]">Crompton</div>
                        <div className="py-0.5 text-amber-700">WadBros</div>
                        <div className="py-0.5 text-slate-800">ETPARS</div>
                      </div>
                    </div>
                  )}

                  <div className="flex-1 text-center">
                    <div className="inline-block font-bold text-xs underline underline-offset-2 tracking-wide">
                      {templateId === 'busy-accounting'
                        ? 'GST TAX INVOICE (BUSY STANDARD)'
                        : templateId === 'tally-grid'
                        ? 'TAX INVOICE (TALLY LEDGER FORMAT)'
                        : 'TAX INVOICE'}
                    </div>
                    <h2 className="text-xl font-bold tracking-wide uppercase mt-0.5">{company.name}</h2>
                    <p className="text-[11px]">{headerAddress}</p>
                    <p className="text-[11px]">Godown: {company.godown}</p>
                    <p className="text-[11px]">PAN : {company.pan}</p>
                    <p className="text-[11px] font-bold">GSTIN : {headerGstin}</p>
                    <p className="text-[10.5px]">
                      Tel. : {company.telephone} &nbsp; email : {company.email}
                    </p>
                  </div>
                </div>
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 border-b border-slate-800">
                <div className="p-2 sm:border-r border-b sm:border-b-0 border-slate-800 space-y-0.5">
                  <div className="grid grid-cols-[105px_10px_1fr]">
                    <span>Invoice No.</span>
                    <span>:</span>
                    <span className="font-bold font-mono-num">{invoice.invoiceNo}</span>
                  </div>
                  <div className="grid grid-cols-[105px_10px_1fr]">
                    <span>Dated</span>
                    <span>:</span>
                    <span className="font-mono-num">
                      {formatDateDDMMYYYY(invoice.invoiceDate)} {invoice.invoiceTime ? `( ${invoice.invoiceTime} )` : ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-[105px_10px_1fr]">
                    <span>Place of Supply</span>
                    <span>:</span>
                    <span>
                      {invoice.placeOfSupplyName} ({invoice.placeOfSupplyCode})
                    </span>
                  </div>
                  <div className="grid grid-cols-[105px_10px_1fr]">
                    <span>Reverse Charge</span>
                    <span>:</span>
                    <span>{invoice.reverseCharge}</span>
                  </div>
                </div>
                <div className="p-2 space-y-0.5">
                  <div className="grid grid-cols-[90px_10px_1fr]">
                    <span>Vehicle No.</span>
                    <span>:</span>
                    <span className="font-mono-num">{invoice.vehicleNo || '-'}</span>
                  </div>
                  <div className="grid grid-cols-[90px_10px_1fr]">
                    <span>Po.no</span>
                    <span>:</span>
                    <span className="font-mono-num">{invoice.poNumber || '-'}</span>
                  </div>
                  <div className="grid grid-cols-[90px_10px_1fr]">
                    <span>Po.date</span>
                    <span>:</span>
                    <span className="font-mono-num">{invoice.poDate ? formatDateDot(invoice.poDate) : '-'}</span>
                  </div>
                  <div className="grid grid-cols-[90px_10px_1fr]">
                    <span>Made By</span>
                    <span>:</span>
                    <span>{invoice.madeBy || '-'}</span>
                  </div>
                </div>
              </div>

              {/* Billed To & Shipped To */}
              <div className="grid grid-cols-1 sm:grid-cols-2 border-b border-slate-800">
                {[
                  { label: 'Billed to :', data: invoice.billedTo },
                  { label: 'Shipped to :', data: invoice.shippedTo },
                ].map((block, idx) => (
                  <div
                    key={block.label}
                    className={`p-2 space-y-0.5 ${idx === 0 ? 'sm:border-r border-b sm:border-b-0 border-slate-800' : ''}`}
                  >
                    <div className="font-semibold">{block.label}</div>
                    <div className="font-bold uppercase">{block.data.name}</div>
                    <div className="whitespace-pre-line text-[10.5px]">{block.data.address}</div>
                    <div className="pt-1 space-y-0.5">
                      <div className="grid grid-cols-[95px_10px_1fr]">
                        <span>Party PAN</span>
                        <span>:</span>
                        <span className="font-mono-num">{block.data.pan || '-'}</span>
                      </div>
                      <div className="grid grid-cols-[95px_10px_1fr]">
                        <span>Party Mobile No</span>
                        <span>:</span>
                        <span className="font-mono-num">{block.data.mobile || '-'}</span>
                      </div>
                      <div className="grid grid-cols-[95px_10px_1fr]">
                        <span>State</span>
                        <span>:</span>
                        <span>
                          {block.data.stateName} ({block.data.stateCode})
                        </span>
                      </div>
                      <div className="grid grid-cols-[95px_10px_1fr]">
                        <span>GSTIN / UIN</span>
                        <span>:</span>
                        <span className="font-bold font-mono-num">{block.data.gstin || 'Unregistered'}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {(invoice.irn || invoice.ewayBillNo) && (
                <div className="px-2 py-1 border-b border-slate-800 text-[10px] font-mono-num bg-slate-50 flex flex-wrap justify-between gap-2">
                  {invoice.irn && <span>IRN : {invoice.irn}</span>}
                  {invoice.ackNo && <span>Ack.No. : {invoice.ackNo}</span>}
                  {invoice.ewayBillNo && <span>E-Way Bill No : {invoice.ewayBillNo}</span>}
                  {invoice.ewayBillValidUpto && <span>Valid Upto : {invoice.ewayBillValidUpto}</span>}
                </div>
              )}

              {invoice.status === 'Cancelled' && (
                <div className="px-2 py-1.5 bg-red-50 border-b border-slate-800 text-center text-red-800 font-bold text-xs">
                  CANCELLED INVOICE {invoice.cancellationReason ? `— ${invoice.cancellationReason}` : ''}
                </div>
              )}

              {/* Items Table */}
              <div className="overflow-x-auto border-b border-slate-800">
                <table className="w-full border-collapse text-[10.5px]">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-800">
                      <th className="p-1.5 border-r border-slate-800 text-center w-8">S.N.</th>
                      <th className="p-1.5 border-r border-slate-800 text-left">Description of Goods</th>
                      <th className="p-1.5 border-r border-slate-800 text-center">HSN/SAC</th>
                      <th className="p-1.5 border-r border-slate-800 text-right">Qty.</th>
                      <th className="p-1.5 border-r border-slate-800 text-center">Unit</th>
                      <th className="p-1.5 border-r border-slate-800 text-right">Price</th>
                      {invoice.isInterState ? (
                        <>
                          <th className="p-1.5 border-r border-slate-800 text-right">IGST Rate</th>
                          <th className="p-1.5 border-r border-slate-800 text-right">IGST Amt</th>
                        </>
                      ) : (
                        <>
                          <th className="p-1.5 border-r border-slate-800 text-right">CGST %</th>
                          <th className="p-1.5 border-r border-slate-800 text-right">CGST Amt</th>
                          <th className="p-1.5 border-r border-slate-800 text-right">SGST %</th>
                          <th className="p-1.5 border-r border-slate-800 text-right">SGST Amt</th>
                        </>
                      )}
                      <th className="p-1.5 text-right">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoice.items.map((item, idx) => (
                      <tr key={item.id} className="align-top">
                        <td className="p-1.5 border-r border-slate-800 text-center font-mono-num">{idx + 1}.</td>
                        <td className="p-1.5 border-r border-slate-800">
                          <div className="font-medium">{item.description}</div>
                          {item.discountPercent > 0 && (
                            <div className="text-[9.5px] text-slate-600">Discount: {item.discountPercent}%</div>
                          )}
                        </td>
                        <td className="p-1.5 border-r border-slate-800 text-center font-mono-num">{item.hsnCode}</td>
                        <td className="p-1.5 border-r border-slate-800 text-right font-mono-num">
                          {formatINR(item.qty, 2)}
                        </td>
                        <td className="p-1.5 border-r border-slate-800 text-center">{item.unit}</td>
                        <td className="p-1.5 border-r border-slate-800 text-right font-mono-num">
                          {formatINR(item.price, 2)}
                        </td>
                        {invoice.isInterState ? (
                          <>
                            <td className="p-1.5 border-r border-slate-800 text-right font-mono-num">
                              {item.igstRate.toFixed(2)} %
                            </td>
                            <td className="p-1.5 border-r border-slate-800 text-right font-mono-num">
                              {formatINR(item.igstAmount, 2)}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="p-1.5 border-r border-slate-800 text-right font-mono-num">
                              {item.cgstRate.toFixed(2)} %
                            </td>
                            <td className="p-1.5 border-r border-slate-800 text-right font-mono-num">
                              {formatINR(item.cgstAmount, 2)}
                            </td>
                            <td className="p-1.5 border-r border-slate-800 text-right font-mono-num">
                              {item.sgstRate.toFixed(2)} %
                            </td>
                            <td className="p-1.5 border-r border-slate-800 text-right font-mono-num">
                              {formatINR(item.sgstAmount, 2)}
                            </td>
                          </>
                        )}
                        <td className="p-1.5 text-right font-mono-num font-semibold">{formatINR(item.lineTotal, 2)}</td>
                      </tr>
                    ))}
                    <tr className="h-14">
                      <td className="border-r border-slate-800" />
                      <td className="border-r border-slate-800" />
                      <td className="border-r border-slate-800" />
                      <td className="border-r border-slate-800" />
                      <td className="border-r border-slate-800" />
                      <td className="border-r border-slate-800" />
                      <td className="border-r border-slate-800" />
                      <td className="border-r border-slate-800" />
                      {!invoice.isInterState && (
                        <>
                          <td className="border-r border-slate-800" />
                          <td className="border-r border-slate-800" />
                        </>
                      )}
                      <td />
                    </tr>
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-800 font-bold bg-slate-50">
                      <td colSpan={3} className="p-1.5 text-right">
                        Grand Total
                      </td>
                      <td className="p-1.5 text-right font-mono-num">{formatINR(totalQty, 2)}</td>
                      <td className="p-1.5 text-center">{invoice.items[0]?.unit || ''}</td>
                      <td colSpan={invoice.isInterState ? 3 : 5} className="p-1.5 text-right text-[10px] font-normal">
                        {invoice.roundOff !== 0
                          ? `Round Off: ${invoice.roundOff >= 0 ? '+' : ''}${invoice.roundOff.toFixed(2)}`
                          : ''}
                      </td>
                      <td className="p-1.5 text-right font-mono-num text-xs">₹ {formatINR(invoice.grandTotal, 2)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* HSN Summary & Amount in Words */}
              <div className="p-2 border-b border-slate-800 space-y-2">
                <div className="overflow-x-auto">
                  <table className="w-full max-w-lg border-collapse text-[10px]">
                    <thead>
                      <tr className="border-b border-slate-800 font-bold">
                        <th className="py-0.5 text-left">HSN/SAC</th>
                        <th className="py-0.5 text-left">Tax Rate</th>
                        <th className="py-0.5 text-right">Taxable Amt.</th>
                        {invoice.isInterState ? (
                          <th className="py-0.5 text-right">IGST Amt.</th>
                        ) : (
                          <>
                            <th className="py-0.5 text-right">CGST Amt.</th>
                            <th className="py-0.5 text-right">SGST Amt.</th>
                          </>
                        )}
                        <th className="py-0.5 text-right">Total Tax</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hsnRows.map((h) => (
                        <tr key={`${h.hsnCode}-${h.gstRate}`} className="font-mono-num">
                          <td className="py-0.5">{h.hsnCode}</td>
                          <td className="py-0.5">{h.gstRate}%</td>
                          <td className="py-0.5 text-right">{formatINR(h.taxableAmount, 2)}</td>
                          {invoice.isInterState ? (
                            <td className="py-0.5 text-right">{formatINR(h.igstAmount, 2)}</td>
                          ) : (
                            <>
                              <td className="py-0.5 text-right">{formatINR(h.cgstAmount, 2)}</td>
                              <td className="py-0.5 text-right">{formatINR(h.sgstAmount, 2)}</td>
                            </>
                          )}
                          <td className="py-0.5 text-right">{formatINR(h.totalTax, 2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="font-bold text-xs">{amountToIndianWords(invoice.grandTotal)}</div>
              </div>

              {/* Bank Details */}
              <div className="p-2 border-b border-slate-800 text-[10.5px]">
                <div>
                  <span className="font-semibold">Bank Details :</span> Bank Name:- {company.bankName} &nbsp; A/C No:-{' '}
                  <span className="font-mono-num font-semibold">{company.accountNumber}</span>
                </div>
                <div className="sm:pl-20">
                  IFSC Code:- <span className="font-mono-num font-semibold">{company.ifsc}</span> &nbsp; Branch Address:-{' '}
                  {company.branchAddress}
                </div>
              </div>

              {/* Footer Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-[1.2fr_0.9fr_1.3fr]">
                <div className="p-2 sm:border-r border-b sm:border-b-0 border-slate-800">
                  <div className="font-bold underline mb-1">Terms &amp; Conditions</div>
                  <div className="space-y-0.5 text-[10px]">
                    {company.termsAndConditions.map((t, i) => (
                      <div key={i}>{t}</div>
                    ))}
                  </div>
                </div>

                <div className="p-2 sm:border-r border-b sm:border-b-0 border-slate-800 flex flex-col items-center justify-center text-center">
                  <div className="font-bold text-[10px] mb-1">E-Invoice QR Code</div>
                  {qrImageUrl ? (
                    <img
                      src={qrImageUrl}
                      alt="E-Invoice Signed QR Code"
                      className="w-24 h-24 object-contain"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="py-6 text-[10px] text-slate-500">
                      Not Applicable
                      <br />
                      (No IRN Entered)
                    </div>
                  )}
                </div>

                <div className="p-2 flex flex-col justify-between min-h-[120px]">
                  <div className="text-[10.5px]">Receiver&apos;s Signature :</div>
                  <div className="text-right mt-3 space-y-1">
                    <div className="font-bold uppercase text-xs">For {company.name}</div>
                    {includeSignature ? (
                      <div className="flex flex-col items-end gap-1">
                        {company.signatureImage && (
                          <img
                            src={company.signatureImage}
                            alt="Digital Signature"
                            className="h-10 max-w-[150px] object-contain"
                          />
                        )}
                        <div className="text-left border border-emerald-300 bg-emerald-50/70 rounded px-1.5 py-0.5 text-[8.5px] text-emerald-900 leading-tight">
                          <div className="font-bold">Digitally Signed by {signatoryLabel}</div>
                          <div>{signedAtDisplay}</div>
                          {signedHashShort && <div className="font-mono-num">SHA256: {signedHashShort}</div>}
                        </div>
                        <div className="text-[10.5px] font-medium">Authorised Signatory</div>
                      </div>
                    ) : (
                      <div className="mt-6 text-[11px]">Authorised Signatory</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
