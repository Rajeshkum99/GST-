import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { CompanyProfile, InvoiceCopyType, InvoiceTemplateId, InvoiceWithItems } from '../types/gst';
import { buildHsnSummary } from './gstEngine';
import { amountToIndianWords, formatDateDDMMYYYY, formatDateDot, formatINR } from './numberToWords';
import { computeInvoiceSignatureHash, formatSignatureTimestamp } from './signatureCrypto';

async function drawDigitalSignatureBlock(
  doc: jsPDF,
  invoice: InvoiceWithItems,
  company: CompanyProfile,
  rightX: number,
  topY: number,
  bottomY: number
): Promise<void> {
  const showSig =
    invoice.showDigitalSignature !== undefined
      ? Boolean(invoice.showDigitalSignature)
      : Boolean(company.enableDigitalSignatureByDefault || company.signatureImage);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text(`For ${company.name.toUpperCase()}`, rightX, topY, { align: 'right' });

  if (!showSig) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text('Authorised Signatory', rightX, bottomY, { align: 'right' });
    return;
  }

  let curY = topY + 2;
  if (company.signatureImage && company.signatureImage.startsWith('data:image/')) {
    try {
      const format = company.signatureImage.includes('image/jpeg') ? 'JPEG' : 'PNG';
      const sigW = 34;
      const sigH = 11;
      doc.addImage(company.signatureImage, format, rightX - sigW, curY, sigW, sigH);
      curY += sigH + 1;
    } catch {
      curY += 2;
    }
  } else {
    curY += 3;
  }

  const signatory = invoice.signatoryName || company.signatureSignatoryName || company.defaultMadeBy || 'Authorised Signatory';
  const signedAtIso = invoice.digitallySignedAt || invoice.updatedAt || new Date().toISOString();
  const hash =
    invoice.digitalSignatureHash ||
    (await computeInvoiceSignatureHash({
      invoiceNo: invoice.invoiceNo,
      invoiceDate: invoice.invoiceDate,
      originGstin: invoice.originGstin || company.gstin,
      buyerGstin: invoice.billedTo.gstin || '',
      grandTotal: invoice.grandTotal,
      signatoryName: signatory,
      signedAt: signedAtIso,
    }));

  const boxW = 54;
  const boxH = 10.5;
  const boxY = Math.min(curY, bottomY - boxH - 4.2);
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(110, 231, 183);
  doc.setLineWidth(0.2);
  doc.roundedRect(rightX - boxW, boxY, boxW, boxH, 1, 1, 'FD');

  doc.setTextColor(6, 95, 70);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.text(`Digitally Signed: ${signatory.slice(0, 24)}`, rightX - boxW + 1.5, boxY + 3.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.7);
  doc.text(formatSignatureTimestamp(signedAtIso).slice(0, 28), rightX - boxW + 1.5, boxY + 6.3);
  doc.text(`SHA256: ${hash.slice(0, 16)}`, rightX - boxW + 1.5, boxY + 9.2);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Authorised Signatory', rightX, bottomY, { align: 'right' });
}

async function renderZohoModernPdf(
  doc: jsPDF,
  invoice: InvoiceWithItems,
  company: CompanyProfile,
  copyType: InvoiceCopyType
): Promise<void> {
  const left = 14;
  const right = 196;
  const width = right - left;
  const headerAddress = invoice.originAddress || company.address;
  const headerGstin = invoice.originGstin || company.gstin;

  // Top Accent Header Bar
  doc.setFillColor(15, 41, 74);
  doc.rect(0, 0, 210, 36, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(company.name.toUpperCase(), left, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.text(headerAddress, left, 20);
  doc.text(`GSTIN: ${headerGstin}  |  PAN: ${company.pan}  |  Ph: ${company.telephone}`, left, 25);
  doc.text(`Email: ${company.email}`, left, 30);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('TAX INVOICE', right, 16, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`# ${invoice.invoiceNo}`, right, 22.5, { align: 'right' });
  doc.setFontSize(7.5);
  doc.text(copyType, right, 28, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  let y = 44;

  // Two-column Metadata + Bill To / Ship To
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(left, y, width, 34, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('BILL TO', left + 4, y + 6);
  doc.text('SHIP TO', left + 66, y + 6);
  doc.text('INVOICE DETAILS', left + 128, y + 6);

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(invoice.billedTo.name.slice(0, 32), left + 4, y + 11.5);
  doc.text(invoice.shippedTo.name.slice(0, 32), left + 66, y + 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const bAddr = doc.splitTextToSize(invoice.billedTo.address || '', 56).slice(0, 2);
  bAddr.forEach((l: string, i: number) => doc.text(l, left + 4, y + 16 + i * 3.5));
  doc.text(`GSTIN: ${invoice.billedTo.gstin || 'Unregistered'}`, left + 4, y + 25.5);
  doc.text(`State: ${invoice.billedTo.stateName} (${invoice.billedTo.stateCode})`, left + 4, y + 29.5);

  const sAddr = doc.splitTextToSize(invoice.shippedTo.address || '', 56).slice(0, 2);
  sAddr.forEach((l: string, i: number) => doc.text(l, left + 66, y + 16 + i * 3.5));
  doc.text(`PoS: ${invoice.placeOfSupplyName} (${invoice.placeOfSupplyCode})`, left + 66, y + 25.5);
  doc.text(`Reverse Charge: ${invoice.reverseCharge}`, left + 66, y + 29.5);

  doc.text(`Date: ${formatDateDDMMYYYY(invoice.invoiceDate)}`, left + 128, y + 12);
  doc.text(`PO No: ${invoice.poNumber || '-'}`, left + 128, y + 17);
  doc.text(`Vehicle: ${invoice.vehicleNo || '-'}`, left + 128, y + 22);
  doc.text(`Made By: ${invoice.madeBy || '-'}`, left + 128, y + 27);
  if (invoice.ewayBillNo) {
    doc.text(`EWB: ${invoice.ewayBillNo}`, left + 128, y + 31.5);
  }

  y += 40;
  if (invoice.irn) {
    doc.setFontSize(7.2);
    doc.text(`IRN: ${invoice.irn} | Ack: ${invoice.ackNo || '-'}`, left, y);
    y += 5;
  }

  // Modern Item Table
  doc.setFillColor(15, 41, 74);
  doc.rect(left, y, width, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text('#', left + 3, y + 5.2);
  doc.text('Item & HSN/SAC', left + 10, y + 5.2);
  doc.text('Qty', left + 95, y + 5.2, { align: 'right' });
  doc.text('Rate', left + 118, y + 5.2, { align: 'right' });
  doc.text('Taxable', left + 142, y + 5.2, { align: 'right' });
  doc.text(invoice.isInterState ? 'IGST' : 'CGST+SGST', left + 166, y + 5.2, { align: 'right' });
  doc.text('Amount', right - 3, y + 5.2, { align: 'right' });

  y += 8;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'normal');

  invoice.items.forEach((item, idx) => {
    const descLines = doc.splitTextToSize(item.description, 68);
    const rowH = Math.max(9, descLines.length * 3.8 + 4);
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(left, y, width, rowH, 'F');
    }
    doc.setFontSize(7.8);
    doc.text(String(idx + 1), left + 3, y + 5);
    descLines.forEach((l: string, li: number) => doc.text(l, left + 10, y + 4.5 + li * 3.6));
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(`HSN: ${item.hsnCode}`, left + 10, y + 4.5 + descLines.length * 3.6);
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(7.8);
    doc.text(`${formatINR(item.qty, 2)} ${item.unit}`, left + 95, y + 5, { align: 'right' });
    doc.text(formatINR(item.price, 2), left + 118, y + 5, { align: 'right' });
    doc.text(formatINR(item.taxableAmount, 2), left + 142, y + 5, { align: 'right' });
    const taxAmt = invoice.isInterState ? item.igstAmount : item.cgstAmount + item.sgstAmount;
    doc.text(`${formatINR(taxAmt, 2)} (${item.gstRate}%)`, left + 166, y + 5, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatINR(item.lineTotal, 2), right - 3, y + 5, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    y += rowH;
    doc.setDrawColor(226, 232, 240);
    doc.line(left, y, right, y);
  });

  // Bottom Summary Split
  y += 6;
  const sumLeftW = 104;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Total In Words:', left, y + 4);
  doc.setFont('helvetica', 'normal');
  const wordLines = doc.splitTextToSize(amountToIndianWords(invoice.grandTotal), sumLeftW);
  wordLines.forEach((wl: string, wi: number) => doc.text(wl, left, y + 8.5 + wi * 3.8));

  doc.setFont('helvetica', 'bold');
  doc.text('Bank Details:', left, y + 20);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`${company.bankName} · A/C: ${company.accountNumber} · IFSC: ${company.ifsc}`, left, y + 24.5);
  doc.text(company.branchAddress, left, y + 28.5);

  // Right Total Box
  const sumX = left + sumLeftW + 8;
  const sumW = right - sumX;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(sumX, y, sumW, 34, 2, 2, 'FD');

  const drawRow = (ry: number, label: string, val: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 9.5 : 8);
    doc.text(label, sumX + 4, ry);
    doc.text(val, right - 4, ry, { align: 'right' });
  };
  drawRow(y + 6, 'Taxable Subtotal', `Rs. ${formatINR(invoice.taxableTotal, 2)}`);
  if (invoice.isInterState) {
    drawRow(y + 12, 'IGST', `Rs. ${formatINR(invoice.igstTotal, 2)}`);
  } else {
    drawRow(y + 11.5, 'CGST', `Rs. ${formatINR(invoice.cgstTotal, 2)}`);
    drawRow(y + 17, 'SGST', `Rs. ${formatINR(invoice.sgstTotal, 2)}`);
  }
  drawRow(y + 22.5, 'Round Off', invoice.roundOff.toFixed(2));
  doc.line(sumX + 3, y + 25, right - 3, y + 25);
  drawRow(y + 30.5, 'Grand Total', `Rs. ${formatINR(invoice.grandTotal, 2)}`, true);

  // Footer Terms & QR & Signature
  const footY = 248;
  doc.setDrawColor(226, 232, 240);
  doc.line(left, footY, right, footY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text('Terms & Conditions', left, footY + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  company.termsAndConditions.slice(0, 4).forEach((t, i) => {
    doc.text(t.slice(0, 75), left, footY + 9.5 + i * 3.5);
  });

  if (invoice.signedQrCode?.trim()) {
    try {
      const qrData = await QRCode.toDataURL(invoice.signedQrCode.trim(), { width: 180, margin: 1 });
      doc.addImage(qrData, 'PNG', 120, footY + 3, 24, 24);
    } catch {
      // ignore invalid QR
    }
  }

  await drawDigitalSignatureBlock(doc, invoice, company, right, footY + 6, footY + 33);
}

async function renderBusyOrTallyPdf(
  doc: jsPDF,
  invoice: InvoiceWithItems,
  company: CompanyProfile,
  copyType: InvoiceCopyType,
  variant: 'busy-accounting' | 'tally-grid'
): Promise<void> {
  const left = 10;
  const right = 200;
  const width = right - left;
  const isTally = variant === 'tally-grid';
  const headerAddress = invoice.originAddress || company.address;
  const headerGstin = invoice.originGstin || company.gstin;

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(isTally ? 0.25 : 0.4);
  doc.rect(left, 10, width, 275);

  if (!isTally) {
    // Busy Accounting Double Header Rule
    doc.rect(left + 1, 11, width - 2, 28);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(copyType, right - 3, 15, { align: 'right' });
  doc.setFontSize(10);
  doc.text(isTally ? 'Tax Invoice' : 'GST TAX INVOICE', left + width / 2, 16, { align: 'center' });
  doc.setFontSize(14);
  doc.text(company.name.toUpperCase(), left + width / 2, 22, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(`${headerAddress} | Godown: ${company.godown}`, left + width / 2, 26.8, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text(`GSTIN: ${headerGstin}   PAN: ${company.pan}   State: ${company.stateName} (${company.stateCode})`, left + width / 2, 31.2, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.text(`Tel: ${company.telephone}   Email: ${company.email}`, left + width / 2, 35.5, { align: 'center' });

  let y = 39.5;
  doc.line(left, y, right, y);

  // Split: Left Party Info, Right Voucher Grid
  const midX = left + 98;
  const metaH = 42;
  doc.line(midX, y, midX, y + metaH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('Buyer (Bill To):', left + 2.5, y + 4.5);
  doc.text(invoice.billedTo.name, left + 2.5, y + 9);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.splitTextToSize(invoice.billedTo.address || '', 90)
    .slice(0, 2)
    .forEach((l: string, i: number) => doc.text(l, left + 2.5, y + 13 + i * 3.5));
  doc.text(`GSTIN/UIN: ${invoice.billedTo.gstin || 'Unregistered'}  |  PAN: ${invoice.billedTo.pan || '-'}`, left + 2.5, y + 21.5);

  doc.line(left, y + 23.5, midX, y + 23.5);
  doc.setFont('helvetica', 'bold');
  doc.text('Consignee (Ship To):', left + 2.5, y + 27.5);
  doc.setFont('helvetica', 'normal');
  doc.text(invoice.shippedTo.name, left + 2.5, y + 31.5);
  doc.text(`State: ${invoice.shippedTo.stateName} (${invoice.shippedTo.stateCode}) · Mob: ${invoice.shippedTo.mobile || '-'}`, left + 2.5, y + 36);
  doc.text(`Place of Supply: ${invoice.placeOfSupplyName} (${invoice.placeOfSupplyCode})`, left + 2.5, y + 40);

  // Right Grid Cells
  const rightRows = [
    ['Invoice No.', invoice.invoiceNo, 'Dated', formatDateDDMMYYYY(invoice.invoiceDate)],
    ['PO No.', invoice.poNumber || '-', 'PO Date', invoice.poDate ? formatDateDot(invoice.poDate) : '-'],
    ['Vehicle No.', invoice.vehicleNo || '-', 'Reverse Charge', invoice.reverseCharge],
    ['E-Way Bill', invoice.ewayBillNo || '-', 'Made By', invoice.madeBy || '-'],
  ];
  const cellH = metaH / 4;
  const midRight = midX + 46;
  doc.line(midRight, y, midRight, y + metaH);
  rightRows.forEach((r, idx) => {
    const ry = y + idx * cellH;
    if (idx > 0) doc.line(midX, ry, right, ry);
    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    doc.text(r[0], midX + 2, ry + 3.5);
    doc.text(r[2], midRight + 2, ry + 3.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.text(String(r[1]).slice(0, 22), midX + 2, ry + 8);
    doc.text(String(r[3]).slice(0, 20), midRight + 2, ry + 8);
  });

  y += metaH;
  doc.line(left, y, right, y);

  // Item Table
  doc.setFillColor(241, 245, 249);
  doc.rect(left, y, width, 8, 'F');
  doc.line(left, y + 8, right, y + 8);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('S.N', left + 4, y + 5.2, { align: 'center' });
  doc.text('Description of Goods', left + 11, y + 5.2);
  doc.text('HSN/SAC', left + 90, y + 5.2, { align: 'center' });
  doc.text('GST%', left + 106, y + 5.2, { align: 'right' });
  doc.text('Qty', left + 123, y + 5.2, { align: 'right' });
  doc.text('Rate', left + 143, y + 5.2, { align: 'right' });
  doc.text('Taxable', left + 167, y + 5.2, { align: 'right' });
  doc.text('Amount', right - 2, y + 5.2, { align: 'right' });

  const tableTop = y;
  y += 8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  invoice.items.forEach((item, idx) => {
    doc.text(String(idx + 1), left + 4, y + 4.5, { align: 'center' });
    doc.text(item.description.slice(0, 44), left + 11, y + 4.5);
    doc.text(item.hsnCode, left + 90, y + 4.5, { align: 'center' });
    doc.text(`${item.gstRate}%`, left + 106, y + 4.5, { align: 'right' });
    doc.text(`${formatINR(item.qty, 2)} ${item.unit}`, left + 123, y + 4.5, { align: 'right' });
    doc.text(formatINR(item.price, 2), left + 143, y + 4.5, { align: 'right' });
    doc.text(formatINR(item.taxableAmount, 2), left + 167, y + 4.5, { align: 'right' });
    doc.text(formatINR(item.lineTotal, 2), right - 2, y + 4.5, { align: 'right' });
    y += 6.5;
  });

  const tableBottom = Math.max(y + 20, tableTop + 90);
  doc.line(left, tableBottom, right, tableBottom);

  // Tax Totals Strip
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  const taxLabel = invoice.isInterState
    ? `IGST: Rs. ${formatINR(invoice.igstTotal, 2)}`
    : `CGST: Rs. ${formatINR(invoice.cgstTotal, 2)}  |  SGST: Rs. ${formatINR(invoice.sgstTotal, 2)}`;
  doc.text(`Taxable: Rs. ${formatINR(invoice.taxableTotal, 2)}   |   ${taxLabel}   |   Round Off: ${invoice.roundOff.toFixed(2)}`, left + 3, tableBottom + 5);
  doc.setFontSize(9.5);
  doc.text(`Total: Rs. ${formatINR(invoice.grandTotal, 2)}`, right - 3, tableBottom + 5.2, { align: 'right' });

  let footY = tableBottom + 8;
  doc.line(left, footY, right, footY);
  doc.setFontSize(8);
  doc.text(`Amount Chargeable (in words): ${amountToIndianWords(invoice.grandTotal)}`, left + 3, footY + 5);
  footY += 8;
  doc.line(left, footY, right, footY);

  // HSN Summary Matrix
  const hsnRows = buildHsnSummary(invoice.items);
  doc.setFontSize(7.5);
  doc.text('HSN/SAC Tax Summary:', left + 3, footY + 4.5);
  hsnRows.slice(0, 4).forEach((h, i) => {
    doc.setFont('helvetica', 'normal');
    doc.text(
      `${h.hsnCode} (${h.gstRate}%) — Taxable: Rs. ${formatINR(h.taxableAmount, 2)} | CGST: ${formatINR(h.cgstAmount, 2)} | SGST: ${formatINR(h.sgstAmount, 2)} | IGST: ${formatINR(h.igstAmount, 2)} | Total Tax: Rs. ${formatINR(h.totalTax, 2)}`,
      left + 3,
      footY + 9 + i * 4
    );
  });

  const bankY = 238;
  doc.line(left, bankY, right, bankY);
  doc.setFont('helvetica', 'bold');
  doc.text(`Company's Bank Details: ${company.bankName} | A/C: ${company.accountNumber} | IFSC: ${company.ifsc}`, left + 3, bankY + 5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Branch: ${company.branchAddress}`, left + 3, bankY + 9);

  doc.line(left, bankY + 12, right, bankY + 12);
  doc.setFontSize(7.2);
  doc.text('Declaration: We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.', left + 3, bankY + 17);
  company.termsAndConditions.slice(0, 3).forEach((t, i) => {
    doc.text(t, left + 3, bankY + 22 + i * 3.5);
  });

  if (invoice.signedQrCode?.trim()) {
    try {
      const qrData = await QRCode.toDataURL(invoice.signedQrCode.trim(), { width: 160, margin: 1 });
      doc.addImage(qrData, 'PNG', 120, bankY + 14, 24, 24);
    } catch {
      // ignore
    }
  }

  await drawDigitalSignatureBlock(doc, invoice, company, right - 4, bankY + 16, 281);
}

export async function generateInvoicePdf(
  invoice: InvoiceWithItems,
  company: CompanyProfile,
  copyType: InvoiceCopyType = 'ORIGINAL FOR RECIPIENT',
  action: 'download' | 'bloburl' = 'download',
  templateId: InvoiceTemplateId = 'ak-classic'
): Promise<string | void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  if (templateId === 'zoho-modern') {
    await renderZohoModernPdf(doc, invoice, company, copyType);
    if (action === 'bloburl') return doc.output('bloburl').toString();
    doc.save(`Invoice-${invoice.invoiceNo.replace(/[/\\:*?"<>|]/g, '-')}-Zoho.pdf`);
    return;
  }

  if (templateId === 'busy-accounting' || templateId === 'tally-grid') {
    await renderBusyOrTallyPdf(doc, invoice, company, copyType, templateId);
    if (action === 'bloburl') return doc.output('bloburl').toString();
    doc.save(`Invoice-${invoice.invoiceNo.replace(/[/\\:*?"<>|]/g, '-')}-${templateId}.pdf`);
    return;
  }

  // Default: 'ak-classic' (Uploaded A.K. Enterprises exact PDF format)
  const left = 10;
  const right = 200;
  const width = right - left; // 190mm

  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.28);

  const topY = 10;
  const bottomY = 285;
  doc.rect(left, topY, width, bottomY - topY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(copyType, right - 2, topY + 5, { align: 'right' });

  const brandBoxX = left + 2.5;
  const brandBoxY = topY + 2.5;
  const brandBoxW = 30;
  const brandBoxH = 32;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.2);
  doc.rect(brandBoxX, brandBoxY, brandBoxW, brandBoxH);

  doc.setFillColor(15, 41, 74);
  doc.rect(brandBoxX + 1.5, brandBoxY + 1.5, brandBoxW - 3, 6.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text('AK ENTERPRISES', brandBoxX + brandBoxW / 2, brandBoxY + 5.7, { align: 'center' });

  const brands = [
    { name: 'PHILIPS', color: [11, 94, 215] as [number, number, number] },
    { name: 'Racold', color: [200, 30, 30] as [number, number, number] },
    { name: 'Crompton', color: [15, 41, 74] as [number, number, number] },
    { name: 'WadBros', color: [180, 83, 9] as [number, number, number] },
    { name: 'ETPARS', color: [30, 41, 59] as [number, number, number] },
  ];
  brands.forEach((b, idx) => {
    const by = brandBoxY + 11.8 + idx * 4.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(b.color[0], b.color[1], b.color[2]);
    doc.text(b.name, brandBoxX + brandBoxW / 2, by, { align: 'center' });
    if (idx < brands.length - 1) {
      doc.setDrawColor(226, 232, 240);
      doc.line(brandBoxX + 2, by + 1.2, brandBoxX + brandBoxW - 2, by + 1.2);
    }
  });

  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.28);
  doc.setTextColor(15, 23, 42);

  const centerX = 113;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('TAX INVOICE', centerX, topY + 7.5, { align: 'center' });
  doc.line(centerX - 11.5, topY + 8.3, centerX + 11.5, topY + 8.3);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(company.name.toUpperCase(), centerX, topY + 14.5, { align: 'center' });

  const headerAddress = invoice.originAddress || company.address;
  const headerGstin = invoice.originGstin || company.gstin;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.text(headerAddress, centerX, topY + 19, { align: 'center' });
  doc.text(`Godown: ${company.godown}`, centerX, topY + 23, { align: 'center' });
  doc.text(`PAN : ${company.pan}`, centerX, topY + 27, { align: 'center' });
  doc.setFont('helvetica', 'bold');
  doc.text(`GSTIN : ${headerGstin}`, centerX, topY + 31, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text(`Tel. : ${company.telephone}   email : ${company.email}`, centerX, topY + 35, { align: 'center' });

  let curY = topY + 37.5;
  doc.line(left, curY, right, curY);

  const midX = left + width * 0.5;
  const metaH = 20;
  doc.line(midX, curY, midX, curY + metaH);

  doc.setFontSize(8.2);
  const drawKV = (x: number, y: number, label: string, val: string, labelW = 28) => {
    doc.setFont('helvetica', 'normal');
    doc.text(label, x, y);
    doc.text(':', x + labelW, y);
    doc.setFont('helvetica', 'bold');
    doc.text(val || '', x + labelW + 2.5, y);
  };

  drawKV(left + 2, curY + 4.5, 'Invoice No.', invoice.invoiceNo, 26);
  drawKV(
    left + 2,
    curY + 9,
    'Dated',
    `${formatDateDDMMYYYY(invoice.invoiceDate)}${invoice.invoiceTime ? ` ( ${invoice.invoiceTime} )` : ''}`,
    26
  );
  drawKV(left + 2, curY + 13.5, 'Place of Supply', `${invoice.placeOfSupplyName} (${invoice.placeOfSupplyCode})`, 26);
  drawKV(left + 2, curY + 18, 'Reverse Charge', invoice.reverseCharge, 26);

  drawKV(midX + 2, curY + 4.5, 'Vehicle No.', invoice.vehicleNo || '', 22);
  drawKV(midX + 2, curY + 9, 'Po.no', invoice.poNumber || '', 22);
  drawKV(midX + 2, curY + 13.5, 'Po.date', invoice.poDate ? formatDateDot(invoice.poDate) : '', 22);
  drawKV(midX + 2, curY + 18, 'Made By', invoice.madeBy || '', 22);

  curY += metaH;
  doc.line(left, curY, right, curY);

  const partyH = 38;
  doc.line(midX, curY, midX, curY + partyH);

  const renderPartyBlock = (x: number, title: string, party: InvoiceWithItems['billedTo']) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.text(title, x, curY + 4.5);
    doc.text(party.name || '', x, curY + 9);
    doc.setFont('helvetica', 'normal');
    const addrLines = doc.splitTextToSize(party.address || '', 88).slice(0, 3);
    addrLines.forEach((line: string, i: number) => {
      doc.text(line, x, curY + 13 + i * 3.8);
    });
    drawKV(x, curY + 25.5, 'Party PAN', party.pan || '-', 24);
    drawKV(x, curY + 29.5, 'Party Mobile No', party.mobile || '-', 24);
    drawKV(x, curY + 33.5, 'State', `${party.stateName} (${party.stateCode})`, 24);
    drawKV(x, curY + 37.2, 'GSTIN / UIN', party.gstin || 'Unregistered', 24);
  };

  renderPartyBlock(left + 2, 'Billed to :', invoice.billedTo);
  renderPartyBlock(midX + 2, 'Shipped to :', invoice.shippedTo);

  curY += partyH;
  doc.line(left, curY, right, curY);

  if ((invoice.irn && invoice.irn.trim().length > 0) || (invoice.ewayBillNo && invoice.ewayBillNo.trim().length > 0)) {
    doc.setFontSize(7.4);
    doc.setFont('helvetica', 'normal');
    const parts: string[] = [];
    if (invoice.irn?.trim()) {
      parts.push(
        `IRN : ${invoice.irn.trim()}   Ack.No. : ${invoice.ackNo || '-'}   Ack. Date : ${
          invoice.ackDate ? formatDateDDMMYYYY(invoice.ackDate) : '-'
        }`
      );
    }
    if (invoice.ewayBillNo?.trim()) {
      parts.push(`E-Way Bill No : ${invoice.ewayBillNo.trim()}   Valid Upto : ${invoice.ewayBillValidUpto || '-'}`);
    }
    doc.text(parts.join('  |  '), left + 2, curY + 4.2);
    curY += 6;
    doc.line(left, curY, right, curY);
  }

  if (invoice.status === 'Cancelled') {
    doc.setFillColor(254, 226, 226);
    doc.rect(left + 0.5, curY + 0.5, width - 1, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(185, 28, 28);
    doc.text(
      `CANCELLED INVOICE${invoice.cancellationReason ? ` — Reason: ${invoice.cancellationReason}` : ''}`,
      left + width / 2,
      curY + 4.5,
      { align: 'center' }
    );
    doc.setTextColor(15, 23, 42);
    curY += 7;
    doc.line(left, curY, right, curY);
  }

  const tableStartY = curY;
  const headerH = 9;
  const colDefs = invoice.isInterState
    ? [
        { title: 'S.N.', w: 9, align: 'center' as const },
        { title: 'Description of Goods', w: 67, align: 'left' as const },
        { title: 'HSN/SAC Code', w: 20, align: 'center' as const },
        { title: 'Qty.', w: 14, align: 'right' as const },
        { title: 'Unit', w: 11, align: 'center' as const },
        { title: 'Price', w: 18, align: 'right' as const },
        { title: 'IGST Rate', w: 13, align: 'right' as const },
        { title: 'IGST Amount', w: 18, align: 'right' as const },
        { title: 'Amount (Rs.)', w: 20, align: 'right' as const },
      ]
    : [
        { title: 'S.N.', w: 8, align: 'center' as const },
        { title: 'Description of Goods', w: 53, align: 'left' as const },
        { title: 'HSN/SAC', w: 17, align: 'center' as const },
        { title: 'Qty.', w: 13, align: 'right' as const },
        { title: 'Unit', w: 10, align: 'center' as const },
        { title: 'Price', w: 16, align: 'right' as const },
        { title: 'CGST %', w: 12, align: 'right' as const },
        { title: 'CGST Amt', w: 15, align: 'right' as const },
        { title: 'SGST %', w: 12, align: 'right' as const },
        { title: 'SGST Amt', w: 15, align: 'right' as const },
        { title: 'Amount (Rs.)', w: 19, align: 'right' as const },
      ];

  doc.setFillColor(241, 245, 249);
  doc.rect(left, tableStartY, width, headerH, 'F');
  doc.line(left, tableStartY + headerH, right, tableStartY + headerH);

  let cx = left;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  colDefs.forEach((col, i) => {
    const lines = doc.splitTextToSize(col.title, col.w - 2);
    const ty = lines.length > 1 ? tableStartY + 3.8 : tableStartY + 5.6;
    lines.forEach((l: string, li: number) => {
      const tx = col.align === 'right' ? cx + col.w - 1.5 : col.align === 'center' ? cx + col.w / 2 : cx + 1.5;
      doc.text(l, tx, ty + li * 3, { align: col.align });
    });
    if (i < colDefs.length - 1) {
      cx += col.w;
      doc.line(cx, tableStartY, cx, tableStartY + headerH);
    }
  });

  const itemsBodyH = Math.max(46, Math.min(82, invoice.items.length * 8.5 + 22));
  const tableEndY = tableStartY + headerH + itemsBodyH;

  cx = left;
  colDefs.forEach((col, i) => {
    if (i < colDefs.length - 1) {
      cx += col.w;
      doc.line(cx, tableStartY + headerH, cx, tableEndY);
    }
  });

  let rowY = tableStartY + headerH + 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  let totalQty = 0;

  invoice.items.forEach((item, index) => {
    totalQty += item.qty;
    const descLines = doc.splitTextToSize(item.description, colDefs[1].w - 3);
    const values = invoice.isInterState
      ? [
          `${index + 1}.`,
          descLines,
          item.hsnCode,
          formatINR(item.qty, 2),
          item.unit,
          formatINR(item.price, 2),
          `${item.igstRate.toFixed(2)} %`,
          formatINR(item.igstAmount, 2),
          formatINR(item.lineTotal, 2),
        ]
      : [
          `${index + 1}.`,
          descLines,
          item.hsnCode,
          formatINR(item.qty, 2),
          item.unit,
          formatINR(item.price, 2),
          `${item.cgstRate.toFixed(2)} %`,
          formatINR(item.cgstAmount, 2),
          `${item.sgstRate.toFixed(2)} %`,
          formatINR(item.sgstAmount, 2),
          formatINR(item.lineTotal, 2),
        ];

    let colX = left;
    values.forEach((val, ci) => {
      const col = colDefs[ci];
      if (Array.isArray(val)) {
        val.forEach((line, li) => {
          doc.text(line, colX + 1.5, rowY + li * 3.5);
        });
      } else {
        const tx = col.align === 'right' ? colX + col.w - 1.5 : col.align === 'center' ? colX + col.w / 2 : colX + 1.5;
        doc.text(val, tx, rowY, { align: col.align });
      }
      colX += col.w;
    });

    const lineStep = Math.max(5.5, descLines.length * 3.6 + 2);
    rowY += lineStep;
  });

  curY = tableEndY;
  doc.line(left, curY, right, curY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('Grand Total', left + colDefs[0].w + colDefs[1].w + 2, curY + 5);
  doc.text(`${formatINR(totalQty, 2)}`, left + colDefs[0].w + colDefs[1].w + colDefs[2].w + colDefs[3].w - 1.5, curY + 5, {
    align: 'right',
  });
  if (invoice.roundOff !== 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.text(`(Round Off: ${invoice.roundOff >= 0 ? '+' : ''}${invoice.roundOff.toFixed(2)})`, right - 32, curY + 5, {
      align: 'right',
    });
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.text(`Rs. ${formatINR(invoice.grandTotal, 2)}`, right - 2, curY + 5, { align: 'right' });

  curY += 7.5;
  doc.line(left, curY, right, curY);

  const hsnRows = buildHsnSummary(invoice.items);
  curY += 4.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  if (invoice.isInterState) {
    doc.text('HSN/SAC', left + 2, curY);
    doc.text('Tax Rate', left + 28, curY);
    doc.text('Taxable Amt.', left + 65, curY, { align: 'right' });
    doc.text('IGST Amt.', left + 96, curY, { align: 'right' });
    doc.text('Total Tax', left + 126, curY, { align: 'right' });
    doc.line(left + 2, curY + 1.2, left + 128, curY + 1.2);
    doc.setFont('helvetica', 'normal');
    hsnRows.forEach((h, idx) => {
      const hy = curY + 5 + idx * 4.2;
      doc.text(h.hsnCode, left + 2, hy);
      doc.text(`${h.gstRate}%`, left + 28, hy);
      doc.text(formatINR(h.taxableAmount, 2), left + 65, hy, { align: 'right' });
      doc.text(formatINR(h.igstAmount, 2), left + 96, hy, { align: 'right' });
      doc.text(formatINR(h.totalTax, 2), left + 126, hy, { align: 'right' });
    });
  } else {
    doc.text('HSN/SAC', left + 2, curY);
    doc.text('Tax Rate', left + 25, curY);
    doc.text('Taxable Amt.', left + 60, curY, { align: 'right' });
    doc.text('CGST Amt.', left + 86, curY, { align: 'right' });
    doc.text('SGST Amt.', left + 112, curY, { align: 'right' });
    doc.text('Total Tax', left + 138, curY, { align: 'right' });
    doc.line(left + 2, curY + 1.2, left + 140, curY + 1.2);
    doc.setFont('helvetica', 'normal');
    hsnRows.forEach((h, idx) => {
      const hy = curY + 5 + idx * 4.2;
      doc.text(h.hsnCode, left + 2, hy);
      doc.text(`${h.gstRate}%`, left + 25, hy);
      doc.text(formatINR(h.taxableAmount, 2), left + 60, hy, { align: 'right' });
      doc.text(formatINR(h.cgstAmount, 2), left + 86, hy, { align: 'right' });
      doc.text(formatINR(h.sgstAmount, 2), left + 112, hy, { align: 'right' });
      doc.text(formatINR(h.totalTax, 2), left + 138, hy, { align: 'right' });
    });
  }

  curY += 6 + hsnRows.length * 4.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.text(amountToIndianWords(invoice.grandTotal), left + 2, curY);

  curY += 3.5;
  doc.line(left, curY, right, curY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    `Bank Details : Bank Name:- ${company.bankName}   A/C No:- ${company.accountNumber}`,
    left + 2,
    curY + 4.5
  );
  doc.text(
    `IFSC Code:- ${company.ifsc}   Branch Address:- ${company.branchAddress}`,
    left + 23.5,
    curY + 8.8
  );

  curY += 11.5;
  doc.line(left, curY, right, curY);

  const footerEnd = bottomY;
  const col1End = left + 56;
  const col2End = left + 102;
  doc.line(col1End, curY, col1End, footerEnd);
  doc.line(col2End, curY, col2End, footerEnd);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text('Terms & Conditions', left + 2, curY + 4.5);
  doc.line(left + 2, curY + 5.2, left + 28, curY + 5.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  let termY = curY + 9.2;
  company.termsAndConditions.forEach((term) => {
    const tLines = doc.splitTextToSize(term, 52);
    tLines.forEach((tl: string) => {
      if (termY < footerEnd - 2) {
        doc.text(tl, left + 2, termY);
        termY += 3.3;
      }
    });
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('E-Invoice QR Code', col1End + (col2End - col1End) / 2, curY + 4.5, { align: 'center' });
  const qrPayload = (invoice.signedQrCode || '').trim();
  if (qrPayload) {
    try {
      const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 220, margin: 1 });
      const qrSize = Math.min(34, footerEnd - curY - 9);
      doc.addImage(qrDataUrl, 'PNG', col1End + (col2End - col1End - qrSize) / 2, curY + 6.5, qrSize, qrSize);
    } catch {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.text('Invalid QR payload', col1End + (col2End - col1End) / 2, curY + 18, { align: 'center' });
    }
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text('Not Applicable', col1End + (col2End - col1End) / 2, curY + 17, { align: 'center' });
    doc.text('(No IRN Entered)', col1End + (col2End - col1End) / 2, curY + 21, { align: 'center' });
    doc.setTextColor(15, 23, 42);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text("Receiver's Signature :", col2End + 2, curY + 4.5);

  await drawDigitalSignatureBlock(doc, invoice, company, right - 3, curY + 7.5, footerEnd - 2.5);

  if (action === 'bloburl') {
    return doc.output('bloburl').toString();
  }

  const safeFileNo = invoice.invoiceNo.replace(/[/\\:*?"<>|]/g, '-');
  doc.save(`Invoice-${safeFileNo}.pdf`);
}
