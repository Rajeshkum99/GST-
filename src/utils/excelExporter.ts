import * as XLSX from 'xlsx';
import {
  CreditDebitNote,
  Customer,
  InvoiceWithItems,
  PaymentRecord,
  Product,
  PurchaseBill,
} from '../types/gst';
import { buildHsnSummary, round2 } from './gstEngine';
import { formatDateDDMMYYYY } from './numberToWords';

export interface ExcelExportDataset {
  invoices: InvoiceWithItems[];
  purchases: PurchaseBill[];
  notes: CreditDebitNote[];
  customers: Customer[];
  products: Product[];
  payments: PaymentRecord[];
}

function appendSheet(wb: XLSX.WorkBook, name: string, rows: Array<Record<string, string | number>>) {
  const safeName = name.slice(0, 31);
  const ws =
    rows.length > 0
      ? XLSX.utils.json_to_sheet(rows)
      : XLSX.utils.aoa_to_sheet([['No records available for the selected filter']]);
  XLSX.utils.book_append_sheet(wb, ws, safeName);
}

export function exportFullAccountingWorkbook(dataset: ExcelExportDataset, filenamePrefix = 'AK_Enterprises_GST_Reports'): void {
  const wb = XLSX.utils.book_new();
  const activeInvoices = dataset.invoices.filter((i) => i.status === 'Active');

  // 1. Sales Register
  const salesRows = activeInvoices.map((inv) => ({
    'Invoice No': inv.invoiceNo,
    'Invoice Date': formatDateDDMMYYYY(inv.invoiceDate),
    'Financial Year': inv.financialYear,
    'Customer Name': inv.billedTo.name,
    'Customer GSTIN': inv.billedTo.gstin || 'Unregistered',
    'Supply Type': inv.supplyType,
    'Place of Supply': `${inv.placeOfSupplyName} (${inv.placeOfSupplyCode})`,
    'Tax Treatment': inv.isInterState ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)',
    'Reverse Charge': inv.reverseCharge,
    'Taxable Value': inv.taxableTotal,
    'CGST': inv.cgstTotal,
    'SGST': inv.sgstTotal,
    'IGST': inv.igstTotal,
    'Cess': inv.cessTotal,
    'Round Off': inv.roundOff,
    'Grand Total': inv.grandTotal,
    'Payment Status': inv.paymentStatus,
    'Paid Amount': inv.amountPaid,
    'Balance Due': round2(inv.grandTotal - inv.amountPaid),
  }));
  appendSheet(wb, 'Sales Register', salesRows);

  // 2. Purchase Register
  const purchaseRows = dataset.purchases.map((p) => ({
    'Bill No': p.billNo,
    'Bill Date': formatDateDDMMYYYY(p.billDate),
    'Financial Year': p.financialYear,
    'Supplier Name': p.supplierName,
    'Supplier GSTIN': p.supplierGstin || 'Unregistered',
    'Place of Supply': p.placeOfSupplyCode,
    'ITC Eligible': p.itcEligible ? 'Yes' : 'No',
    'Reverse Charge': p.reverseCharge,
    'Taxable Value': p.taxableTotal,
    'CGST': p.cgstTotal,
    'SGST': p.sgstTotal,
    'IGST': p.igstTotal,
    'Cess': p.cessTotal,
    'Grand Total': p.grandTotal,
    'Payment Status': p.paymentStatus,
  }));
  appendSheet(wb, 'Purchase Register', purchaseRows);

  // 3. GSTR-1 B2B (includes SEZ)
  const b2bRows: Array<Record<string, string | number>> = [];
  for (const inv of activeInvoices.filter((i) => i.supplyType === 'B2B' || i.supplyType === 'SEZWP' || i.supplyType === 'SEZWOP')) {
    for (const item of inv.items) {
      b2bRows.push({
        'GSTIN/UIN of Recipient': inv.billedTo.gstin,
        'Receiver Name': inv.billedTo.name,
        'Invoice Number': inv.invoiceNo,
        'Invoice Date': formatDateDDMMYYYY(inv.invoiceDate),
        'Invoice Value': inv.grandTotal,
        'Place of Supply': `${inv.placeOfSupplyCode}-${inv.placeOfSupplyName}`,
        'Reverse Charge': inv.reverseCharge,
        'Invoice Type': inv.supplyType,
        'Rate (%)': item.gstRate,
        'Taxable Value': item.taxableAmount,
        'CGST Amount': item.cgstAmount,
        'SGST Amount': item.sgstAmount,
        'IGST Amount': item.igstAmount,
        'Cess Amount': item.cessAmount,
      });
    }
  }
  appendSheet(wb, 'GSTR-1 B2B', b2bRows);

  // 4. GSTR-1 B2C (B2CL + B2CS)
  const b2cRows = activeInvoices
    .filter((i) => i.supplyType === 'B2CL' || i.supplyType === 'B2CS')
    .map((inv) => ({
      'B2C Category': inv.supplyType,
      'Invoice Number': inv.invoiceNo,
      'Invoice Date': formatDateDDMMYYYY(inv.invoiceDate),
      'Customer Name': inv.billedTo.name,
      'Place of Supply': `${inv.placeOfSupplyCode}-${inv.placeOfSupplyName}`,
      'Supply Type': inv.isInterState ? 'INTER' : 'INTRA',
      'Taxable Value': inv.taxableTotal,
      'CGST': inv.cgstTotal,
      'SGST': inv.sgstTotal,
      'IGST': inv.igstTotal,
      'Invoice Value': inv.grandTotal,
    }));
  appendSheet(wb, 'GSTR-1 B2C', b2cRows);

  // 5. Credit/Debit Notes
  const noteRows = dataset.notes.map((n) => ({
    'Note Type': n.noteType,
    'Note No': n.noteNo,
    'Note Date': formatDateDDMMYYYY(n.noteDate),
    'Original Invoice No': n.originalInvoiceNo,
    'Original Invoice Date': formatDateDDMMYYYY(n.originalInvoiceDate),
    'Customer Name': n.customerName,
    'Customer GSTIN': n.customerGstin || 'Unregistered',
    'Reason': n.reason,
    'Taxable Value': n.taxableTotal,
    'CGST': n.cgstTotal,
    'SGST': n.sgstTotal,
    'IGST': n.igstTotal,
    'Grand Total': n.grandTotal,
    'Status': n.status,
  }));
  appendSheet(wb, 'Credit Debit Notes', noteRows);

  // 6. HSN Summary
  const hsnSummary = buildHsnSummary(activeInvoices.flatMap((i) => i.items));
  const hsnRows = hsnSummary.map((h) => ({
    'HSN/SAC Code': h.hsnCode,
    'Description': h.description,
    'UQC': h.uqc,
    'Total Quantity': h.qty,
    'GST Rate (%)': h.gstRate,
    'Taxable Value': h.taxableAmount,
    'CGST Amount': h.cgstAmount,
    'SGST Amount': h.sgstAmount,
    'IGST Amount': h.igstAmount,
    'Cess Amount': h.cessAmount,
    'Total Tax': h.totalTax,
    'Total Value': h.totalValue,
  }));
  appendSheet(wb, 'HSN Summary', hsnRows);

  // 7. GST Summary (Output vs Input ITC)
  const outTaxable = round2(activeInvoices.reduce((s, i) => s + i.taxableTotal, 0));
  const outCgst = round2(activeInvoices.reduce((s, i) => s + i.cgstTotal, 0));
  const outSgst = round2(activeInvoices.reduce((s, i) => s + i.sgstTotal, 0));
  const outIgst = round2(activeInvoices.reduce((s, i) => s + i.igstTotal, 0));
  const inEligible = dataset.purchases.filter((p) => p.itcEligible);
  const inTaxable = round2(inEligible.reduce((s, p) => s + p.taxableTotal, 0));
  const inCgst = round2(inEligible.reduce((s, p) => s + p.cgstTotal, 0));
  const inSgst = round2(inEligible.reduce((s, p) => s + p.sgstTotal, 0));
  const inIgst = round2(inEligible.reduce((s, p) => s + p.igstTotal, 0));

  appendSheet(wb, 'GST Summary', [
    {
      'Particulars': 'Output Tax Liability (Active Sales Invoices)',
      'Taxable Value': outTaxable,
      'CGST': outCgst,
      'SGST': outSgst,
      'IGST': outIgst,
      'Total GST': round2(outCgst + outSgst + outIgst),
    },
    {
      'Particulars': 'Eligible Input Tax Credit (Purchases)',
      'Taxable Value': inTaxable,
      'CGST': inCgst,
      'SGST': inSgst,
      'IGST': inIgst,
      'Total GST': round2(inCgst + inSgst + inIgst),
    },
    {
      'Particulars': 'Net GST Payable / (Credit)',
      'Taxable Value': round2(outTaxable - inTaxable),
      'CGST': round2(outCgst - inCgst),
      'SGST': round2(outSgst - inSgst),
      'IGST': round2(outIgst - inIgst),
      'Total GST': round2(outCgst + outSgst + outIgst - (inCgst + inSgst + inIgst)),
    },
  ]);

  // 8. CGST Register
  appendSheet(
    wb,
    'CGST Register',
    activeInvoices
      .filter((i) => i.cgstTotal > 0)
      .map((i) => ({
        'Invoice No': i.invoiceNo,
        'Date': formatDateDDMMYYYY(i.invoiceDate),
        'Customer': i.billedTo.name,
        'GSTIN': i.billedTo.gstin || 'Unregistered',
        'Taxable Value': i.taxableTotal,
        'CGST Amount': i.cgstTotal,
      }))
  );

  // 9. SGST Register
  appendSheet(
    wb,
    'SGST Register',
    activeInvoices
      .filter((i) => i.sgstTotal > 0)
      .map((i) => ({
        'Invoice No': i.invoiceNo,
        'Date': formatDateDDMMYYYY(i.invoiceDate),
        'Customer': i.billedTo.name,
        'GSTIN': i.billedTo.gstin || 'Unregistered',
        'Taxable Value': i.taxableTotal,
        'SGST Amount': i.sgstTotal,
      }))
  );

  // 10. IGST Register
  appendSheet(
    wb,
    'IGST Register',
    activeInvoices
      .filter((i) => i.igstTotal > 0)
      .map((i) => ({
        'Invoice No': i.invoiceNo,
        'Date': formatDateDDMMYYYY(i.invoiceDate),
        'Customer': i.billedTo.name,
        'GSTIN': i.billedTo.gstin || 'Unregistered',
        'Place of Supply': `${i.placeOfSupplyName} (${i.placeOfSupplyCode})`,
        'Taxable Value': i.taxableTotal,
        'IGST Amount': i.igstTotal,
      }))
  );

  // 11. Customer Ledger
  const ledgerRows = dataset.customers.map((c) => {
    const custInvs = activeInvoices.filter((i) => i.customerId === c.id);
    const totalBilled = round2(custInvs.reduce((s, i) => s + i.grandTotal, 0));
    const totalPaid = round2(custInvs.reduce((s, i) => s + i.amountPaid, 0));
    return {
      'Customer Name': c.name,
      'Customer Type': c.customerType,
      'GSTIN': c.gstin || 'Unregistered',
      'State': `${c.stateName} (${c.stateCode})`,
      'Total Invoices': custInvs.length,
      'Total Billed': totalBilled,
      'Total Received': totalPaid,
      'Outstanding Balance': round2(totalBilled - totalPaid),
    };
  });
  appendSheet(wb, 'Customer Ledger', ledgerRows);

  // 12. Product Sales Report
  const prodStats = new Map<string, { name: string; hsn: string; qty: number; taxable: number; tax: number; total: number }>();
  for (const inv of activeInvoices) {
    for (const item of inv.items) {
      const key = item.productId || item.description;
      const existing = prodStats.get(key) || {
        name: item.description,
        hsn: item.hsnCode,
        qty: 0,
        taxable: 0,
        tax: 0,
        total: 0,
      };
      existing.qty = round2(existing.qty + item.qty);
      existing.taxable = round2(existing.taxable + item.taxableAmount);
      existing.tax = round2(existing.tax + item.cgstAmount + item.sgstAmount + item.igstAmount);
      existing.total = round2(existing.total + item.lineTotal);
      prodStats.set(key, existing);
    }
  }
  appendSheet(
    wb,
    'Product Sales Report',
    Array.from(prodStats.values()).map((p) => ({
      'Product / Item': p.name,
      'HSN/SAC': p.hsn,
      'Quantity Sold': p.qty,
      'Taxable Sales': p.taxable,
      'Total GST': p.tax,
      'Gross Sales': p.total,
    }))
  );

  // 13. Invoice Register (includes Active + Cancelled)
  appendSheet(
    wb,
    'Invoice Register',
    dataset.invoices.map((inv) => ({
      'Invoice No': inv.invoiceNo,
      'Date': formatDateDDMMYYYY(inv.invoiceDate),
      'FY': inv.financialYear,
      'Customer': inv.billedTo.name,
      'GSTIN': inv.billedTo.gstin || 'Unregistered',
      'Status': inv.status,
      'Cancellation Reason': inv.cancellationReason || '',
      'Taxable': inv.taxableTotal,
      'Total Tax': round2(inv.cgstTotal + inv.sgstTotal + inv.igstTotal),
      'Grand Total': inv.grandTotal,
      'Made By': inv.madeBy,
    }))
  );

  // 14. Outstanding Payments
  appendSheet(
    wb,
    'Outstanding Payments',
    activeInvoices
      .filter((i) => round2(i.grandTotal - i.amountPaid) > 0)
      .map((i) => ({
        'Invoice No': i.invoiceNo,
        'Invoice Date': formatDateDDMMYYYY(i.invoiceDate),
        'Customer Name': i.billedTo.name,
        'Mobile': i.billedTo.mobile,
        'Invoice Total': i.grandTotal,
        'Paid Amount': i.amountPaid,
        'Balance Pending': round2(i.grandTotal - i.amountPaid),
        'Payment Status': i.paymentStatus,
      }))
  );

  const dateTag = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${filenamePrefix}_${dateTag}.xlsx`);
}
