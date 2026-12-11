import {
  CompanyProfile,
  ComplianceRuleConfig,
  CustomerType,
  Gstr1SupplyType,
  HsnSummaryRow,
  InvoiceItem,
  RoundingRule,
  SupplyCategory,
} from '../types/gst';
import { getUqcCode } from './indianStates';

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function validateGstinFormat(gstin: string): { valid: boolean; reason?: string; checksumValid?: boolean } {
  const clean = (gstin || '').trim().toUpperCase();
  if (!clean) return { valid: false, reason: 'GSTIN is empty' };
  const regex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
  if (!regex.test(clean)) {
    return { valid: false, reason: 'GSTIN must match 15-character format (e.g. 06AAECS4363H1ZC)' };
  }
  // Modulo-36 checksum validation
  let factor = 2;
  let sum = 0;
  for (let i = 13; i >= 0; i--) {
    const codePoint = GSTIN_CHARS.indexOf(clean[i]);
    if (codePoint === -1) return { valid: false, reason: 'Invalid GSTIN character' };
    const addend = factor * codePoint;
    factor = factor === 2 ? 1 : 2;
    const quotient = Math.floor(addend / 36);
    const remainder = addend % 36;
    sum += quotient + remainder;
  }
  const checkCodePoint = (36 - (sum % 36)) % 36;
  const expectedCheckDigit = GSTIN_CHARS[checkCodePoint];
  const checksumValid = clean[14] === expectedCheckDigit;
  return {
    valid: true,
    checksumValid,
    reason: checksumValid ? undefined : `GSTIN check digit mismatch (expected ${expectedCheckDigit}, got ${clean[14]})`,
  };
}

export function extractPanFromGstin(gstin: string): string {
  const clean = (gstin || '').trim().toUpperCase();
  if (clean.length >= 12) return clean.slice(2, 12);
  return '';
}

export function extractStateCodeFromGstin(gstin: string): string {
  const clean = (gstin || '').trim();
  if (clean.length >= 2 && /^[0-9]{2}/.test(clean)) return clean.slice(0, 2);
  return '';
}

export interface TaxTreatmentDecision {
  isInterState: boolean;
  reason: string;
}

/**
 * Determines Intra-state (CGST+SGST) vs Inter-state (IGST) using IGST Act Place of Supply rules:
 * - Exports (CustomerType === 'Export' or PoS === '96') -> Inter-state (IGST)
 * - Supplies to SEZ Unit / SEZ Developer (CustomerType === 'SEZ') -> Inter-state under IGST Act Sec 7(5)(b) even if in same state!
 * - Otherwise Supplier State Code !== Place of Supply State Code -> Inter-state (IGST)
 * - Same state and not SEZ/Export -> Intra-state (CGST + SGST)
 */
export function determineTaxTreatment(
  supplierStateCode: string,
  placeOfSupplyCode: string,
  customerType: CustomerType
): TaxTreatmentDecision {
  const supCode = (supplierStateCode || '06').padStart(2, '0');
  const posCode = (placeOfSupplyCode || supCode).padStart(2, '0');

  if (customerType === 'Export' || posCode === '96') {
    return {
      isInterState: true,
      reason: 'Export supply under IGST Act Sec 7(5)(a) — IGST applicable',
    };
  }
  if (customerType === 'SEZ') {
    return {
      isInterState: true,
      reason: 'Supply to SEZ Unit/Developer under IGST Act Sec 7(5)(b) — Inter-state (IGST) even within same state',
    };
  }
  if (supCode !== posCode) {
    return {
      isInterState: true,
      reason: `Place of Supply (${posCode}) differs from Supplier State (${supCode}) — Inter-state IGST`,
    };
  }
  return {
    isInterState: false,
    reason: `Place of Supply (${posCode}) matches Supplier State (${supCode}) — Intra-state CGST + SGST`,
  };
}

export function calculateInvoiceItem(
  raw: {
    id: string;
    invoiceId: string;
    productId?: string;
    description: string;
    hsnCode: string;
    qty: number;
    unit: string;
    price: number;
    discountPercent: number;
    gstRate: number;
    cessRate: number;
    supplyCategory: SupplyCategory;
  },
  isInterState: boolean
): InvoiceItem {
  const qty = Math.max(0, Number(raw.qty) || 0);
  const price = Math.max(0, Number(raw.price) || 0);
  const discountPercent = Math.min(100, Math.max(0, Number(raw.discountPercent) || 0));
  const gross = round2(qty * price);
  const discountAmount = round2((gross * discountPercent) / 100);
  const taxableAmount = round2(gross - discountAmount);

  const effectiveGstRate = raw.supplyCategory === 'Taxable' ? Math.max(0, Number(raw.gstRate) || 0) : 0;
  const effectiveCessRate = raw.supplyCategory === 'Taxable' ? Math.max(0, Number(raw.cessRate) || 0) : 0;

  let cgstRate = 0;
  let cgstAmount = 0;
  let sgstRate = 0;
  let sgstAmount = 0;
  let igstRate = 0;
  let igstAmount = 0;

  // Enforce strict rule: never apply CGST/SGST and IGST simultaneously on the same line
  if (isInterState) {
    igstRate = effectiveGstRate;
    igstAmount = round2((taxableAmount * igstRate) / 100);
  } else {
    cgstRate = round2(effectiveGstRate / 2);
    sgstRate = round2(effectiveGstRate / 2);
    cgstAmount = round2((taxableAmount * cgstRate) / 100);
    sgstAmount = round2((taxableAmount * sgstRate) / 100);
  }

  const cessAmount = round2((taxableAmount * effectiveCessRate) / 100);
  const lineTotal = round2(taxableAmount + cgstAmount + sgstAmount + igstAmount + cessAmount);

  return {
    id: raw.id,
    invoiceId: raw.invoiceId,
    productId: raw.productId,
    description: raw.description,
    hsnCode: raw.hsnCode,
    qty,
    unit: raw.unit,
    price,
    discountPercent,
    discountAmount,
    taxableAmount,
    gstRate: effectiveGstRate,
    cgstRate,
    cgstAmount,
    sgstRate,
    sgstAmount,
    igstRate,
    igstAmount,
    cessRate: effectiveCessRate,
    cessAmount,
    lineTotal,
    supplyCategory: raw.supplyCategory,
  };
}

export function applyRounding(amount: number, rule: RoundingRule): { roundOff: number; grandTotal: number } {
  if (rule === 'none') return { roundOff: 0, grandTotal: round2(amount) };
  let target = amount;
  if (rule === 'nearest') target = Math.round(amount);
  else if (rule === 'up') target = Math.ceil(amount);
  else if (rule === 'down') target = Math.floor(amount);
  return {
    roundOff: round2(target - amount),
    grandTotal: round2(target),
  };
}

export function classifyGstr1SupplyType(
  customerType: CustomerType,
  isInterState: boolean,
  items: InvoiceItem[],
  grandTotal: number,
  compliance: ComplianceRuleConfig
): Gstr1SupplyType {
  const allNonTaxable =
    items.length > 0 && items.every((it) => it.supplyCategory !== 'Taxable' || it.gstRate === 0);

  if (customerType === 'Export') {
    const hasTax = items.some((i) => i.igstAmount > 0);
    return hasTax ? 'EXPWP' : 'EXPWOP';
  }
  if (customerType === 'SEZ') {
    const hasTax = items.some((i) => i.igstAmount > 0);
    return hasTax ? 'SEZWP' : 'SEZWOP';
  }
  if (customerType === 'Registered') {
    if (allNonTaxable && items.every((it) => it.supplyCategory !== 'Taxable')) {
      return 'NIL';
    }
    return 'B2B';
  }
  // Unregistered or Composition
  if (allNonTaxable && items.every((it) => it.supplyCategory !== 'Taxable')) {
    return 'NIL';
  }
  if (isInterState && grandTotal > compliance.b2clThreshold) {
    return 'B2CL';
  }
  return 'B2CS';
}

export function buildHsnSummary(items: InvoiceItem[]): HsnSummaryRow[] {
  const map = new Map<string, HsnSummaryRow>();
  for (const item of items) {
    const key = `${item.hsnCode.trim()}|${item.gstRate}|${getUqcCode(item.unit)}`;
    const existing = map.get(key);
    const totalTax = round2(item.cgstAmount + item.sgstAmount + item.igstAmount + item.cessAmount);
    if (existing) {
      existing.qty = round2(existing.qty + item.qty);
      existing.taxableAmount = round2(existing.taxableAmount + item.taxableAmount);
      existing.cgstAmount = round2(existing.cgstAmount + item.cgstAmount);
      existing.sgstAmount = round2(existing.sgstAmount + item.sgstAmount);
      existing.igstAmount = round2(existing.igstAmount + item.igstAmount);
      existing.cessAmount = round2(existing.cessAmount + item.cessAmount);
      existing.totalTax = round2(existing.totalTax + totalTax);
      existing.totalValue = round2(existing.totalValue + item.lineTotal);
    } else {
      map.set(key, {
        hsnCode: item.hsnCode.trim(),
        description: item.description,
        uqc: getUqcCode(item.unit),
        qty: round2(item.qty),
        gstRate: item.gstRate,
        taxableAmount: round2(item.taxableAmount),
        cgstAmount: round2(item.cgstAmount),
        sgstAmount: round2(item.sgstAmount),
        igstAmount: round2(item.igstAmount),
        cessAmount: round2(item.cessAmount),
        totalTax,
        totalValue: round2(item.lineTotal),
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.hsnCode.localeCompare(b.hsnCode));
}

export function formatSequenceInvoiceNumber(prefix: string, seq: number, fy: string, suffix: string, padLength = 4): string {
  const numStr = String(seq).padStart(padLength, '0');
  const p = prefix ? `${prefix}` : '';
  const s = suffix ? `${suffix}` : '';
  return `${p}${numStr}/${fy}${s}`;
}

export function formatCompanyHeaderGstinValid(company: CompanyProfile): boolean {
  return validateGstinFormat(company.gstin).valid;
}
