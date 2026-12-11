import { jsPDF } from 'jspdf';
import {
  AppSettings,
  CompanyProfile,
  EWayBillRecord,
  InvoiceWithItems,
  ValidationIssue,
} from '../types/gst';
import { round2, validateGstinFormat } from './gstEngine';
import { formatDateDDMMYYYY, formatINR } from './numberToWords';

export function extractPincodeFromAddress(address: string): string {
  const match = (address || '').match(/\b[1-9][0-9]{5}\b/);
  return match ? match[0] : '';
}

export function buildDefaultEWayBillFromInvoice(
  invoice: InvoiceWithItems,
  company: CompanyProfile
): EWayBillRecord {
  const originAddr = invoice.originAddress || company.address;
  const originGstin = invoice.originGstin || company.gstin;
  const originState = invoice.originStateCode || company.stateCode;
  const fromPin = extractPincodeFromAddress(originAddr) || extractPincodeFromAddress(company.godown) || '122001';
  const toPin = extractPincodeFromAddress(invoice.shippedTo.address || invoice.billedTo.address) || '';

  const isSameBillShip =
    invoice.billedTo.address.trim() === invoice.shippedTo.address.trim() &&
    invoice.billedTo.stateCode === invoice.shippedTo.stateCode;

  const subSupplyType: EWayBillRecord['subSupplyType'] =
    invoice.customerType === 'Export' ? '3' : '1';

  const now = new Date().toISOString();

  return {
    id: `ewb-${invoice.id}`,
    invoiceId: invoice.id,
    invoiceNo: invoice.invoiceNo,
    invoiceDate: invoice.invoiceDate,
    supplyType: 'O',
    subSupplyType,
    transactionType: isSameBillShip ? '1' : '2',
    fromGstin: originGstin,
    fromTrdName: company.name,
    fromAddr1: originAddr,
    fromPlace: company.stateName,
    fromPincode: fromPin,
    fromStateCode: originState,
    actFromStateCode: originState,
    toGstin: invoice.billedTo.gstin || 'URP',
    toTrdName: invoice.billedTo.name,
    toAddr1: invoice.shippedTo.address || invoice.billedTo.address,
    toPlace: invoice.shippedTo.stateName || invoice.billedTo.stateName,
    toPincode: toPin,
    toStateCode: invoice.billedTo.stateCode || invoice.placeOfSupplyCode,
    actToStateCode: invoice.shippedTo.stateCode || invoice.placeOfSupplyCode,
    totalValue: invoice.taxableTotal,
    cgstValue: invoice.cgstTotal,
    sgstValue: invoice.sgstTotal,
    igstValue: invoice.igstTotal,
    cessValue: invoice.cessTotal,
    totInvValue: invoice.grandTotal,
    transMode: '1',
    transDistance: 0,
    transporterId: '',
    transporterName: '',
    transDocNo: '',
    transDocDate: invoice.invoiceDate,
    vehicleNo: invoice.vehicleNo || '',
    vehicleType: 'R',
    ewbNo: invoice.ewayBillNo || '',
    ewbDate: invoice.ewayBillDate || '',
    validUpto: invoice.ewayBillValidUpto || '',
    status: invoice.ewayBillNo ? 'Generated on NIC' : 'Draft / JSON Ready',
    createdAt: now,
    updatedAt: now,
  };
}

export function validateEWayBill(ewb: EWayBillRecord, invoice: InvoiceWithItems): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  const fromCheck = validateGstinFormat(ewb.fromGstin);
  if (!fromCheck.valid) {
    issues.push({
      severity: 'error',
      code: 'EWB_FROM_GSTIN',
      field: 'From GSTIN',
      message: `Supplier GSTIN "${ewb.fromGstin}" is invalid.`,
      legalRef: 'CGST Rule 138',
    });
  }

  if (ewb.toGstin !== 'URP') {
    const toCheck = validateGstinFormat(ewb.toGstin);
    if (!toCheck.valid) {
      issues.push({
        severity: 'error',
        code: 'EWB_TO_GSTIN',
        field: 'To GSTIN',
        message: `Recipient GSTIN "${ewb.toGstin}" is invalid. Use "URP" for unregistered buyers.`,
        legalRef: 'CGST Rule 138',
      });
    }
  }

  if (!/^[1-9][0-9]{5}$/.test(ewb.fromPincode)) {
    issues.push({
      severity: 'error',
      code: 'EWB_FROM_PIN',
      field: 'Dispatch Pincode',
      message: 'Valid 6-digit Dispatch Pincode is required.',
      legalRef: 'CGST Rule 138 Part-A',
    });
  }

  if (!/^[1-9][0-9]{5}$/.test(ewb.toPincode)) {
    issues.push({
      severity: 'error',
      code: 'EWB_TO_PIN',
      field: 'Delivery Pincode',
      message: 'Valid 6-digit Delivery Pincode is required.',
      legalRef: 'CGST Rule 138 Part-A',
    });
  }

  if (ewb.transMode === '1' && !ewb.vehicleNo.trim() && !ewb.transporterId.trim()) {
    issues.push({
      severity: 'warning',
      code: 'EWB_PART_B',
      field: 'Part-B Transport',
      message: 'Enter either Vehicle Number or Transporter ID for Part-B road movement (Part-A only JSON still allowed if transporter fills Part-B).',
      legalRef: 'CGST Rule 138(2)',
    });
  }

  if (ewb.vehicleNo.trim() && !/^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{1,4}$/.test(ewb.vehicleNo.replace(/[\s-]/g, '').toUpperCase())) {
    issues.push({
      severity: 'warning',
      code: 'EWB_VEH_FMT',
      field: 'Vehicle Number',
      message: `Vehicle No "${ewb.vehicleNo}" may not match standard RTO format (e.g. HR55AT8841).`,
      legalRef: 'NIC EWB Schema',
    });
  }

  if (!ewb.transDistance || ewb.transDistance <= 0) {
    issues.push({
      severity: 'warning',
      code: 'EWB_DIST',
      field: 'Approx Distance',
      message: 'Distance (km) is 0; NIC portal can auto-calculate from pincodes if set to 0, or enter exact km.',
      legalRef: 'CGST Rule 138(10)',
    });
  }

  if (invoice.items.length === 0 || invoice.items.some((i) => !i.hsnCode)) {
    issues.push({
      severity: 'error',
      code: 'EWB_HSN',
      field: 'Item HSN',
      message: 'Every line item must have a valid HSN code for E-Way Bill generation.',
      legalRef: 'CGST Rule 138',
    });
  }

  return issues;
}

export function buildNicEwayBillJson(
  records: Array<{ ewb: EWayBillRecord; invoice: InvoiceWithItems }>,
  settings: AppSettings
): Record<string, unknown> {
  return {
    version: settings.compliance.ewbSchemaVersion || '1.0.0823',
    billLists: records.map(({ ewb, invoice }) => {
      const mainHsn = Number(invoice.items[0]?.hsnCode?.slice(0, 8)) || 0;
      return {
        userGstin: ewb.fromGstin,
        supplyType: ewb.supplyType,
        subSupplyType: Number(ewb.subSupplyType),
        subSupplyDesc: ewb.subSupplyType === '1' ? 'Supply' : 'Export',
        docType: 'INV',
        docNo: ewb.invoiceNo,
        docDate: formatDateDDMMYYYY(ewb.invoiceDate).replace(/-/g, '/'),
        transactionType: Number(ewb.transactionType),
        fromGstin: ewb.fromGstin,
        fromTrdName: ewb.fromTrdName,
        fromAddr1: ewb.fromAddr1.slice(0, 100),
        fromAddr2: '',
        fromPlace: ewb.fromPlace,
        fromPincode: Number(ewb.fromPincode),
        fromStateCode: Number(ewb.fromStateCode),
        actFromStateCode: Number(ewb.actFromStateCode),
        toGstin: ewb.toGstin || 'URP',
        toTrdName: ewb.toTrdName,
        toAddr1: ewb.toAddr1.slice(0, 100),
        toAddr2: '',
        toPlace: ewb.toPlace,
        toPincode: Number(ewb.toPincode),
        toStateCode: Number(ewb.toStateCode),
        actToStateCode: Number(ewb.actToStateCode),
        totalValue: round2(ewb.totalValue),
        cgstValue: round2(ewb.cgstValue),
        sgstValue: round2(ewb.sgstValue),
        igstValue: round2(ewb.igstValue),
        cessValue: round2(ewb.cessValue),
        totInvValue: round2(ewb.totInvValue),
        transMode: Number(ewb.transMode),
        transDistance: Number(ewb.transDistance) || 0,
        transporterName: ewb.transporterName,
        transporterId: ewb.transporterId,
        transDocNo: ewb.transDocNo,
        transDocDate: ewb.transDocDate ? formatDateDDMMYYYY(ewb.transDocDate).replace(/-/g, '/') : '',
        vehicleNo: ewb.vehicleNo.replace(/[\s-]/g, '').toUpperCase(),
        vehicleType: ewb.vehicleType,
        mainHsnCode: mainHsn,
        itemList: invoice.items.map((item, idx) => ({
          itemNo: idx + 1,
          productName: item.description.slice(0, 80),
          productDesc: item.description.slice(0, 100),
          hsnCode: Number(item.hsnCode) || 0,
          quantity: round2(item.qty),
          qtyUnit: item.unit.replace('.', '').toUpperCase().slice(0, 3) || 'PCS',
          taxableAmount: round2(item.taxableAmount),
          sgstRate: round2(item.sgstRate),
          cgstRate: round2(item.cgstRate),
          igstRate: round2(item.igstRate),
          cessRate: round2(item.cessRate),
        })),
      };
    }),
  };
}

export function generateEwayBillSlipPdf(
  ewb: EWayBillRecord,
  invoice: InvoiceWithItems,
  company: CompanyProfile
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const left = 12;
  const right = 198;
  const width = right - left;

  doc.setDrawColor(15, 41, 74);
  doc.setLineWidth(0.35);
  doc.rect(left, 12, width, 268);

  doc.setFillColor(15, 41, 74);
  doc.rect(left, 12, width, 16, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(
    ewb.ewbNo ? `E-WAY BILL RECORD — ${ewb.ewbNo}` : 'E-WAY BILL PREPARATION & DISPATCH SLIP',
    left + width / 2,
    20,
    { align: 'center' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    ewb.ewbNo
      ? `NIC Portal EWB Recorded | Valid Upto: ${ewb.validUpto || '-'}`
      : 'CGST Rule 138 Part-A & Part-B Summary (Upload JSON to ewaybillgst.gov.in for official 12-digit EWB No.)',
    left + width / 2,
    25.5,
    { align: 'center' }
  );

  doc.setTextColor(15, 23, 42);
  let y = 36;

  const kv = (x: number, yy: number, k: string, v: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(`${k}:`, x, yy);
    doc.setFont('helvetica', 'normal');
    doc.text(v || '-', x + 36, yy);
  };

  kv(left + 4, y, 'Supplier', `${company.name} (${ewb.fromGstin})`);
  kv(left + 4, y + 6, 'Document No', `${ewb.invoiceNo} dated ${formatDateDDMMYYYY(ewb.invoiceDate)}`);
  kv(left + 4, y + 12, 'Dispatch From', `${ewb.fromAddr1} - PIN ${ewb.fromPincode} (State ${ewb.fromStateCode})`);
  kv(left + 4, y + 18, 'Recipient', `${ewb.toTrdName} (${ewb.toGstin})`);
  kv(left + 4, y + 24, 'Deliver To', `${ewb.toAddr1} - PIN ${ewb.toPincode} (State ${ewb.actToStateCode})`);

  y += 32;
  doc.line(left, y, right, y);
  y += 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('PART-A: Consignment & Tax Summary', left + 4, y);
  y += 6;
  kv(left + 4, y, 'Taxable Value', `Rs. ${formatINR(ewb.totalValue, 2)}`);
  kv(left + 100, y, 'CGST + SGST', `Rs. ${formatINR(ewb.cgstValue + ewb.sgstValue, 2)}`);
  kv(left + 4, y + 6, 'IGST Amount', `Rs. ${formatINR(ewb.igstValue, 2)}`);
  kv(left + 100, y + 6, 'Total Invoice Value', `Rs. ${formatINR(ewb.totInvValue, 2)}`);

  y += 14;
  doc.line(left, y, right, y);
  y += 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('PART-B: Transporter & Vehicle Details', left + 4, y);
  y += 6;
  const modeMap: Record<string, string> = { '1': 'Road', '2': 'Rail', '3': 'Air', '4': 'Ship' };
  kv(left + 4, y, 'Transport Mode', modeMap[ewb.transMode] || 'Road');
  kv(left + 100, y, 'Approx Distance', `${ewb.transDistance} km`);
  kv(left + 4, y + 6, 'Vehicle Number', ewb.vehicleNo || 'Not Assigned');
  kv(left + 100, y + 6, 'Vehicle Type', ewb.vehicleType === 'O' ? 'Over Dimensional Cargo' : 'Regular');
  kv(left + 4, y + 12, 'Transporter Name', ewb.transporterName || '-');
  kv(left + 100, y + 12, 'Transporter ID', ewb.transporterId || '-');
  kv(left + 4, y + 18, 'LR / GR / Doc No', `${ewb.transDocNo || '-'} (${ewb.transDocDate || '-'})`);

  y += 26;
  doc.line(left, y, right, y);
  y += 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Consignment Items (HSN Schedule)', left + 4, y);
  y += 5;

  doc.setFontSize(8);
  invoice.items.forEach((item, idx) => {
    if (y > 262) return;
    doc.setFont('helvetica', 'normal');
    doc.text(
      `${idx + 1}. ${item.description.slice(0, 48)} | HSN: ${item.hsnCode} | Qty: ${item.qty} ${item.unit} | Taxable: Rs. ${formatINR(
        item.taxableAmount,
        2
      )} | GST: ${item.gstRate}%`,
      left + 4,
      y
    );
    y += 5.5;
  });

  doc.save(`EWB-Slip-${ewb.invoiceNo.replace(/[/\\:*?"<>|]/g, '-')}.pdf`);
}
