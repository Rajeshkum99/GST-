import {
  AppSettings,
  CompanyProfile,
  CreditDebitNote,
  HsnSummaryRow,
  InvoiceWithItems,
  ValidationIssue,
} from '../types/gst';
import { getStateByCode, getUqcCode } from './indianStates';
import { buildHsnSummary, round2, validateGstinFormat } from './gstEngine';
import { formatDateDDMMYYYY } from './numberToWords';

export type Gstr1Frequency = 'Monthly' | 'Quarterly';
export type Gstr1QuarterCode = 'Q1' | 'Q2' | 'Q3' | 'Q4';

export interface QuarterPeriodInfo {
  fy: string;
  quarter: Gstr1QuarterCode;
  label: string;
  months: string[];
  fpMMYYYY: string;
}

export function getQuarterMonths(fy: string, quarter: Gstr1QuarterCode): QuarterPeriodInfo {
  const startYear = Number(fy.split('-')[0]) || 2026;
  const endYear = startYear + 1;
  switch (quarter) {
    case 'Q1':
      return {
        fy,
        quarter,
        label: `Q1 (Apr–Jun ${startYear})`,
        months: [`${startYear}-04`, `${startYear}-05`, `${startYear}-06`],
        fpMMYYYY: `06${startYear}`,
      };
    case 'Q2':
      return {
        fy,
        quarter,
        label: `Q2 (Jul–Sep ${startYear})`,
        months: [`${startYear}-07`, `${startYear}-08`, `${startYear}-09`],
        fpMMYYYY: `09${startYear}`,
      };
    case 'Q3':
      return {
        fy,
        quarter,
        label: `Q3 (Oct–Dec ${startYear})`,
        months: [`${startYear}-10`, `${startYear}-11`, `${startYear}-12`],
        fpMMYYYY: `12${startYear}`,
      };
    case 'Q4':
      return {
        fy,
        quarter,
        label: `Q4 (Jan–Mar ${endYear})`,
        months: [`${endYear}-01`, `${endYear}-02`, `${endYear}-03`],
        fpMMYYYY: `03${endYear}`,
      };
  }
}

export function getQuarterForMonth(yyyyMm: string): { fy: string; quarter: Gstr1QuarterCode } {
  const [yStr, mStr] = yyyyMm.split('-');
  const y = Number(yStr) || 2026;
  const m = Number(mStr) || 12;
  const startYear = m >= 4 ? y : y - 1;
  const fy = `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
  const quarter: Gstr1QuarterCode =
    m >= 4 && m <= 6 ? 'Q1' : m >= 7 && m <= 9 ? 'Q2' : m >= 10 && m <= 12 ? 'Q3' : 'Q4';
  return { fy, quarter };
}

export interface Gstr1GenerationResult {
  periodMMYYYY: string;
  isQuarterly: boolean;
  periodDescription: string;
  schemaVersion: string;
  jsonPayload: Record<string, unknown>;
  validationIssues: ValidationIssue[];
  errorCount: number;
  warningCount: number;
  sections: {
    b2b: InvoiceWithItems[];
    b2cl: InvoiceWithItems[];
    b2cs: InvoiceWithItems[];
    sez: InvoiceWithItems[];
    exp: InvoiceWithItems[];
    nil: InvoiceWithItems[];
    cdnr: CreditDebitNote[];
    cdnur: CreditDebitNote[];
    hsn: HsnSummaryRow[];
  };
  totals: {
    invoiceCount: number;
    cancelledCount: number;
    noteCount: number;
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    cess: number;
    totalTax: number;
    invoiceValue: number;
  };
}

function getSupplyInvoiceType(inv: InvoiceWithItems): 'R' | 'SEWP' | 'SEWOP' {
  if (inv.supplyType === 'SEZWP') return 'SEWP';
  if (inv.supplyType === 'SEZWOP') return 'SEWOP';
  return 'R';
}

export function generateGstr1Report(
  company: CompanyProfile,
  settings: AppSettings,
  allInvoices: InvoiceWithItems[],
  allNotes: CreditDebitNote[],
  filterPeriod: string // e.g., "2026-12", "QUARTER:2026-27:Q3", or "ALL"
): Gstr1GenerationResult {
  const compliance = settings.compliance;
  const issues: ValidationIssue[] = [];

  // Validate supplier GSTIN first
  const supCheck = validateGstinFormat(company.gstin);
  if (!supCheck.valid || (compliance.enforceStrictGstinChecksum && !supCheck.checksumValid)) {
    issues.push({
      severity: 'error',
      code: 'SUPPLIER_GSTIN',
      field: 'Company GSTIN',
      message: `Supplier GSTIN "${company.gstin}" failed validation: ${supCheck.reason || 'Invalid'}`,
      legalRef: 'CGST Rule 46(a)',
    });
  }

  let quarterInfo: QuarterPeriodInfo | null = null;
  if (filterPeriod.startsWith('QUARTER:')) {
    const [, fy = settings.activeFinancialYear, q = 'Q3'] = filterPeriod.split(':');
    const validQ: Gstr1QuarterCode = q === 'Q1' || q === 'Q2' || q === 'Q3' || q === 'Q4' ? q : 'Q3';
    quarterInfo = getQuarterMonths(fy, validQ);
  }

  const periodInvoices = allInvoices.filter((inv) => {
    if (quarterInfo) return quarterInfo.months.includes(inv.invoiceDate.slice(0, 7));
    return filterPeriod === 'ALL' ? true : inv.invoiceDate.startsWith(filterPeriod);
  });
  const periodNotes = allNotes.filter((n) => {
    if (quarterInfo) return quarterInfo.months.includes(n.noteDate.slice(0, 7));
    return filterPeriod === 'ALL' ? true : n.noteDate.startsWith(filterPeriod);
  });

  const activeInvoices = periodInvoices.filter((i) => i.status === 'Active');
  const cancelledInvoices = periodInvoices.filter((i) => i.status === 'Cancelled');
  const activeNotes = periodNotes.filter((n) => n.status === 'Active');

  // Check duplicate invoice numbers across active period
  const seenInvNos = new Set<string>();
  for (const inv of periodInvoices) {
    const key = inv.invoiceNo.trim().toUpperCase();
    if (seenInvNos.has(key)) {
      issues.push({
        severity: 'error',
        code: 'DUP_INV',
        documentNo: inv.invoiceNo,
        field: 'Invoice Number',
        message: `Duplicate invoice number "${inv.invoiceNo}" found.`,
        legalRef: 'CGST Rule 46(b)',
      });
    }
    seenInvNos.add(key);
  }

  // Validate each active invoice against CGST Rule 46 & GSTN schema
  for (const inv of activeInvoices) {
    if (!inv.invoiceNo || inv.invoiceNo.trim().length > 16) {
      issues.push({
        severity: inv.invoiceNo ? 'warning' : 'error',
        code: 'INV_NO_LEN',
        documentNo: inv.invoiceNo,
        field: 'Invoice No',
        message: `Invoice number "${inv.invoiceNo}" ${
          !inv.invoiceNo ? 'is missing' : 'exceeds 16 characters (GST portal limit under Rule 46)'
        }.`,
        legalRef: 'CGST Rule 46(b)',
      });
    }

    if (!inv.invoiceDate || !/^\d{4}-\d{2}-\d{2}$/.test(inv.invoiceDate)) {
      issues.push({
        severity: 'error',
        code: 'INV_DATE',
        documentNo: inv.invoiceNo,
        field: 'Invoice Date',
        message: `Invalid invoice date "${inv.invoiceDate}".`,
        legalRef: 'CGST Sec 31',
      });
    }

    if (!getStateByCode(inv.placeOfSupplyCode)) {
      issues.push({
        severity: 'error',
        code: 'POS_INVALID',
        documentNo: inv.invoiceNo,
        field: 'Place of Supply',
        message: `Invalid Place of Supply code "${inv.placeOfSupplyCode}".`,
        legalRef: 'CGST Rule 46(n)',
      });
    }

    if (inv.customerType === 'Registered' || inv.customerType === 'SEZ') {
      const gCheck = validateGstinFormat(inv.billedTo.gstin);
      if (!gCheck.valid) {
        issues.push({
          severity: 'error',
          code: 'REC_GSTIN',
          documentNo: inv.invoiceNo,
          field: 'Customer GSTIN',
          message: `B2B/SEZ invoice requires valid 15-digit recipient GSTIN (${gCheck.reason}).`,
          legalRef: 'CGST Rule 46(e)',
        });
      } else if (compliance.enforceStrictGstinChecksum && !gCheck.checksumValid) {
        issues.push({
          severity: 'warning',
          code: 'REC_GSTIN_CHK',
          documentNo: inv.invoiceNo,
          field: 'Customer GSTIN',
          message: `Recipient GSTIN "${inv.billedTo.gstin}" checksum mismatch: ${gCheck.reason}.`,
          legalRef: 'CGST Rule 46(e)',
        });
      }
    }

    if (inv.customerType === 'Export' && (!inv.shippingBillNo || !inv.shippingBillDate)) {
      issues.push({
        severity: 'warning',
        code: 'EXP_SB',
        documentNo: inv.invoiceNo,
        field: 'Shipping Bill',
        message: 'Export invoice is missing Shipping Bill Number or Date required in GSTR-1 EXP table.',
        legalRef: 'CGST Rule 96A',
      });
    }

    if (inv.items.length === 0) {
      issues.push({
        severity: 'error',
        code: 'NO_ITEMS',
        documentNo: inv.invoiceNo,
        field: 'Line Items',
        message: 'Invoice has no line items.',
        legalRef: 'CGST Rule 46',
      });
    }

    for (const item of inv.items) {
      if (!item.hsnCode || item.hsnCode.trim().length < compliance.hsnMinDigitsUnder5Cr) {
        issues.push({
          severity: 'error',
          code: 'HSN_LEN',
          documentNo: inv.invoiceNo,
          field: 'HSN/SAC',
          message: `Item "${item.description}" has HSN "${item.hsnCode}" shorter than ${compliance.hsnMinDigitsUnder5Cr} digits.`,
          legalRef: 'CGST Rule 46(g)',
        });
      }
      if ((item.cgstAmount > 0 || item.sgstAmount > 0) && item.igstAmount > 0) {
        issues.push({
          severity: 'error',
          code: 'TAX_MIX',
          documentNo: inv.invoiceNo,
          field: 'Tax Columns',
          message: `Item "${item.description}" has both CGST/SGST and IGST applied simultaneously.`,
          legalRef: 'IGST Act Sec 7/8',
        });
      }
      if (item.taxableAmount < 0) {
        issues.push({
          severity: 'error',
          code: 'NEG_TAXABLE',
          documentNo: inv.invoiceNo,
          field: 'Taxable Value',
          message: `Negative taxable value on item "${item.description}".`,
          legalRef: 'CGST Sec 15',
        });
      }
      const expectedTax = round2((item.taxableAmount * item.gstRate) / 100);
      const actualTax = round2(item.cgstAmount + item.sgstAmount + item.igstAmount);
      if (item.supplyCategory === 'Taxable' && Math.abs(expectedTax - actualTax) > 1.0) {
        issues.push({
          severity: 'warning',
          code: 'TAX_CALC_DRIFT',
          documentNo: inv.invoiceNo,
          field: 'GST Amount',
          message: `Item "${item.description}" tax ₹${actualTax} differs from ${item.gstRate}% of ₹${item.taxableAmount} (₹${expectedTax}).`,
          legalRef: 'CGST Sec 15',
        });
      }
    }
  }

  for (const note of activeNotes) {
    if (!note.originalInvoiceNo || !note.originalInvoiceDate) {
      issues.push({
        severity: 'error',
        code: 'NOTE_ORIG_INV',
        documentNo: note.noteNo,
        field: 'Original Invoice',
        message: `${note.noteType} Note requires Original Invoice Number & Date.`,
        legalRef: 'CGST Sec 34',
      });
    }
    if (note.customerType === 'Registered' || note.customerType === 'SEZ') {
      const gCheck = validateGstinFormat(note.customerGstin);
      if (!gCheck.valid) {
        issues.push({
          severity: 'error',
          code: 'NOTE_GSTIN',
          documentNo: note.noteNo,
          field: 'Customer GSTIN',
          message: `CDNR Note requires valid customer GSTIN.`,
          legalRef: 'CGST Sec 34',
        });
      }
    }
  }

  // Partition invoices into GSTR-1 tables
  const b2bInvoices = activeInvoices.filter((i) => i.supplyType === 'B2B');
  const sezInvoices = activeInvoices.filter((i) => i.supplyType === 'SEZWP' || i.supplyType === 'SEZWOP');
  const b2clInvoices = activeInvoices.filter((i) => i.supplyType === 'B2CL');
  const b2csInvoices = activeInvoices.filter((i) => i.supplyType === 'B2CS');
  const expInvoices = activeInvoices.filter((i) => i.supplyType === 'EXPWP' || i.supplyType === 'EXPWOP');
  const nilInvoices = activeInvoices.filter((i) => i.supplyType === 'NIL');

  const cdnrNotes = activeNotes.filter((n) => n.customerType === 'Registered' || n.customerType === 'SEZ');
  const cdnurNotes = activeNotes.filter((n) => n.customerType !== 'Registered' && n.customerType !== 'SEZ');

  // Build B2B JSON array (includes B2B + SEZ supplies per GSTN schema)
  const b2bAndSez = [...b2bInvoices, ...sezInvoices];
  const b2bByCtin = new Map<string, InvoiceWithItems[]>();
  for (const inv of b2bAndSez) {
    const ctin = inv.billedTo.gstin.trim().toUpperCase();
    const list = b2bByCtin.get(ctin) || [];
    list.push(inv);
    b2bByCtin.set(ctin, list);
  }

  const b2bJson = Array.from(b2bByCtin.entries()).map(([ctin, invs]) => ({
    ctin,
    inv: invs.map((inv) => {
      // Aggregate items by GST rate for GSTN GSTR-1 item_det structure
      const rateGroups = new Map<number, { txval: number; camt: number; samt: number; iamt: number; csamt: number }>();
      for (const item of inv.items) {
        if (item.supplyCategory !== 'Taxable') continue;
        const curr = rateGroups.get(item.gstRate) || { txval: 0, camt: 0, samt: 0, iamt: 0, csamt: 0 };
        curr.txval = round2(curr.txval + item.taxableAmount);
        curr.camt = round2(curr.camt + item.cgstAmount);
        curr.samt = round2(curr.samt + item.sgstAmount);
        curr.iamt = round2(curr.iamt + item.igstAmount);
        curr.csamt = round2(curr.csamt + item.cessAmount);
        rateGroups.set(item.gstRate, curr);
      }

      let idx = 1;
      const itms = Array.from(rateGroups.entries()).map(([rt, vals]) => {
        const det: Record<string, number> = {
          txval: vals.txval,
          rt,
          csamt: vals.csamt,
        };
        if (inv.isInterState) {
          det.iamt = vals.iamt;
        } else {
          det.camt = vals.camt;
          det.samt = vals.samt;
        }
        return { num: idx++, itm_det: det };
      });

      return {
        inum: inv.invoiceNo,
        idt: formatDateDDMMYYYY(inv.invoiceDate),
        val: round2(inv.grandTotal),
        pos: inv.placeOfSupplyCode.padStart(2, '0'),
        rchrg: inv.reverseCharge,
        inv_typ: getSupplyInvoiceType(inv),
        itms,
      };
    }),
  }));

  // Build B2CL JSON array grouped by pos
  const b2clByPos = new Map<string, InvoiceWithItems[]>();
  for (const inv of b2clInvoices) {
    const pos = inv.placeOfSupplyCode.padStart(2, '0');
    const arr = b2clByPos.get(pos) || [];
    arr.push(inv);
    b2clByPos.set(pos, arr);
  }
  const b2clJson = Array.from(b2clByPos.entries()).map(([pos, invs]) => ({
    pos,
    inv: invs.map((inv) => {
      const rateGroups = new Map<number, { txval: number; iamt: number; csamt: number }>();
      for (const item of inv.items) {
        if (item.supplyCategory !== 'Taxable') continue;
        const curr = rateGroups.get(item.gstRate) || { txval: 0, iamt: 0, csamt: 0 };
        curr.txval = round2(curr.txval + item.taxableAmount);
        curr.iamt = round2(curr.iamt + item.igstAmount);
        curr.csamt = round2(curr.csamt + item.cessAmount);
        rateGroups.set(item.gstRate, curr);
      }
      let idx = 1;
      return {
        inum: inv.invoiceNo,
        idt: formatDateDDMMYYYY(inv.invoiceDate),
        val: round2(inv.grandTotal),
        itms: Array.from(rateGroups.entries()).map(([rt, v]) => ({
          num: idx++,
          itm_det: { txval: v.txval, rt, iamt: v.iamt, csamt: v.csamt },
        })),
      };
    }),
  }));

  // Build B2CS aggregated JSON array
  const b2csMap = new Map<
    string,
    { sply_ty: 'INTRA' | 'INTER'; pos: string; rt: number; txval: number; camt: number; samt: number; iamt: number; csamt: number }
  >();
  for (const inv of b2csInvoices) {
    const sply_ty = inv.isInterState ? 'INTER' : 'INTRA';
    const pos = inv.placeOfSupplyCode.padStart(2, '0');
    for (const item of inv.items) {
      if (item.supplyCategory !== 'Taxable') continue;
      const key = `${sply_ty}|${pos}|${item.gstRate}`;
      const curr = b2csMap.get(key) || { sply_ty, pos, rt: item.gstRate, txval: 0, camt: 0, samt: 0, iamt: 0, csamt: 0 };
      curr.txval = round2(curr.txval + item.taxableAmount);
      curr.camt = round2(curr.camt + item.cgstAmount);
      curr.samt = round2(curr.samt + item.sgstAmount);
      curr.iamt = round2(curr.iamt + item.igstAmount);
      curr.csamt = round2(curr.csamt + item.cessAmount);
      b2csMap.set(key, curr);
    }
  }
  const b2csJson = Array.from(b2csMap.values()).map((row) =>
    row.sply_ty === 'INTRA'
      ? {
          sply_ty: row.sply_ty,
          rt: row.rt,
          typ: 'OE',
          pos: row.pos,
          txval: row.txval,
          camt: row.camt,
          samt: row.samt,
          csamt: row.csamt,
        }
      : {
          sply_ty: row.sply_ty,
          rt: row.rt,
          typ: 'OE',
          pos: row.pos,
          txval: row.txval,
          iamt: row.iamt,
          csamt: row.csamt,
        }
  );

  // Build CDNR JSON array
  const cdnrByCtin = new Map<string, CreditDebitNote[]>();
  for (const note of cdnrNotes) {
    const ctin = note.customerGstin.trim().toUpperCase();
    const arr = cdnrByCtin.get(ctin) || [];
    arr.push(note);
    cdnrByCtin.set(ctin, arr);
  }
  const cdnrJson = Array.from(cdnrByCtin.entries()).map(([ctin, notes]) => ({
    ctin,
    nt: notes.map((note) => {
      const rateGroups = new Map<number, { txval: number; camt: number; samt: number; iamt: number; csamt: number }>();
      for (const item of note.items) {
        const curr = rateGroups.get(item.gstRate) || { txval: 0, camt: 0, samt: 0, iamt: 0, csamt: 0 };
        curr.txval = round2(curr.txval + item.taxableAmount);
        curr.camt = round2(curr.camt + item.cgstAmount);
        curr.samt = round2(curr.samt + item.sgstAmount);
        curr.iamt = round2(curr.iamt + item.igstAmount);
        curr.csamt = round2(curr.csamt + item.cessAmount);
        rateGroups.set(item.gstRate, curr);
      }
      let idx = 1;
      return {
        nt_num: note.noteNo,
        nt_dt: formatDateDDMMYYYY(note.noteDate),
        ntty: note.noteType === 'Credit' ? 'C' : 'D',
        val: round2(note.grandTotal),
        pos: note.placeOfSupplyCode.padStart(2, '0'),
        rchrg: note.reverseCharge,
        inv_typ: note.customerType === 'SEZ' ? 'SEWP' : 'R',
        itms: Array.from(rateGroups.entries()).map(([rt, v]) => ({
          num: idx++,
          itm_det: note.isInterState
            ? { txval: v.txval, rt, iamt: v.iamt, csamt: v.csamt }
            : { txval: v.txval, rt, camt: v.camt, samt: v.samt, csamt: v.csamt },
        })),
      };
    }),
  }));

  // Build CDNUR JSON array
  const cdnurJson = cdnurNotes.map((note) => {
    const rateGroups = new Map<number, { txval: number; iamt: number; csamt: number }>();
    for (const item of note.items) {
      const curr = rateGroups.get(item.gstRate) || { txval: 0, iamt: 0, csamt: 0 };
      curr.txval = round2(curr.txval + item.taxableAmount);
      curr.iamt = round2(curr.iamt + item.igstAmount);
      curr.csamt = round2(curr.csamt + item.cessAmount);
      rateGroups.set(item.gstRate, curr);
    }
    let idx = 1;
    return {
      typ: note.customerType === 'Export' ? 'EXPWP' : 'B2CL',
      nt_num: note.noteNo,
      nt_dt: formatDateDDMMYYYY(note.noteDate),
      ntty: note.noteType === 'Credit' ? 'C' : 'D',
      val: round2(note.grandTotal),
      pos: note.placeOfSupplyCode.padStart(2, '0'),
      itms: Array.from(rateGroups.entries()).map(([rt, v]) => ({
        num: idx++,
        itm_det: { txval: v.txval, rt, iamt: v.iamt, csamt: v.csamt },
      })),
    };
  });

  // Build EXP JSON array
  const expByType = new Map<'WPAY' | 'WOPAY', InvoiceWithItems[]>();
  for (const inv of expInvoices) {
    const t = inv.supplyType === 'EXPWP' ? 'WPAY' : 'WOPAY';
    const arr = expByType.get(t) || [];
    arr.push(inv);
    expByType.set(t, arr);
  }
  const expJson = Array.from(expByType.entries()).map(([exp_typ, invs]) => ({
    exp_typ,
    inv: invs.map((inv) => {
      const rateGroups = new Map<number, { txval: number; iamt: number; csamt: number }>();
      for (const item of inv.items) {
        const curr = rateGroups.get(item.gstRate) || { txval: 0, iamt: 0, csamt: 0 };
        curr.txval = round2(curr.txval + item.taxableAmount);
        curr.iamt = round2(curr.iamt + item.igstAmount);
        curr.csamt = round2(curr.csamt + item.cessAmount);
        rateGroups.set(item.gstRate, curr);
      }
      return {
        inum: inv.invoiceNo,
        idt: formatDateDDMMYYYY(inv.invoiceDate),
        val: round2(inv.grandTotal),
        ...(inv.shippingBillNo ? { sbnum: inv.shippingBillNo } : {}),
        ...(inv.shippingBillDate ? { sbdt: formatDateDDMMYYYY(inv.shippingBillDate) } : {}),
        ...(inv.portCode ? { sbpcode: inv.portCode } : {}),
        itms: Array.from(rateGroups.entries()).map(([rt, v]) => ({
          txval: v.txval,
          rt,
          iamt: v.iamt,
          csamt: v.csamt,
        })),
      };
    }),
  }));

  // Build NIL / Exempt / Non-GST summary
  const nilBuckets: Record<'INTRB2B' | 'INTRAB2B' | 'INTRB2C' | 'INTRAB2C', { expt_amt: number; nil_amt: number; ngsup_amt: number }> = {
    INTRB2B: { expt_amt: 0, nil_amt: 0, ngsup_amt: 0 },
    INTRAB2B: { expt_amt: 0, nil_amt: 0, ngsup_amt: 0 },
    INTRB2C: { expt_amt: 0, nil_amt: 0, ngsup_amt: 0 },
    INTRAB2C: { expt_amt: 0, nil_amt: 0, ngsup_amt: 0 },
  };
  for (const inv of activeInvoices) {
    const isB2B = inv.customerType === 'Registered' || inv.customerType === 'SEZ';
    const bucketKey = inv.isInterState
      ? isB2B
        ? 'INTRB2B'
        : 'INTRB2C'
      : isB2B
      ? 'INTRAB2B'
      : 'INTRAB2C';
    for (const item of inv.items) {
      if (item.supplyCategory === 'Exempt') {
        nilBuckets[bucketKey].expt_amt = round2(nilBuckets[bucketKey].expt_amt + item.taxableAmount);
      } else if (item.supplyCategory === 'Nil Rated') {
        nilBuckets[bucketKey].nil_amt = round2(nilBuckets[bucketKey].nil_amt + item.taxableAmount);
      } else if (item.supplyCategory === 'Non-GST') {
        nilBuckets[bucketKey].ngsup_amt = round2(nilBuckets[bucketKey].ngsup_amt + item.taxableAmount);
      }
    }
  }
  const nilInvEntries = Object.entries(nilBuckets)
    .filter(([, v]) => v.expt_amt > 0 || v.nil_amt > 0 || v.ngsup_amt > 0)
    .map(([sply_ty, v]) => ({ sply_ty, ...v }));

  // Build HSN Summary across all active invoices
  const allActiveItems = activeInvoices.flatMap((i) => i.items);
  const hsnRows = buildHsnSummary(allActiveItems);
  const hsnJson = {
    data: hsnRows.map((row, index) => ({
      num: index + 1,
      hsn_sc: row.hsnCode,
      desc: row.description.slice(0, 30),
      uqc: row.uqc || getUqcCode('Pcs.'),
      qty: row.qty,
      val: row.totalValue,
      txval: row.taxableAmount,
      iamt: row.igstAmount,
      camt: row.cgstAmount,
      samt: row.sgstAmount,
      csamt: row.cessAmount,
      rt: row.gstRate,
    })),
  };

  // Build Document Issue summary
  const sortedPeriodInvoices = [...periodInvoices].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  const docDet: Array<Record<string, unknown>> = [];
  if (sortedPeriodInvoices.length > 0) {
    docDet.push({
      doc_num: 1,
      doc_typ: 'Invoices for outward supply',
      docs: [
        {
          num: 1,
          from: sortedPeriodInvoices[0].invoiceNo,
          to: sortedPeriodInvoices[sortedPeriodInvoices.length - 1].invoiceNo,
          totnum: sortedPeriodInvoices.length,
          cancel: cancelledInvoices.length,
          net_issue: activeInvoices.length,
        },
      ],
    });
  }
  const creditNotesPeriod = periodNotes.filter((n) => n.noteType === 'Credit');
  if (creditNotesPeriod.length > 0) {
    const sorted = [...creditNotesPeriod].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
    docDet.push({
      doc_num: 4,
      doc_typ: 'Credit Note',
      docs: [
        {
          num: 1,
          from: sorted[0].noteNo,
          to: sorted[sorted.length - 1].noteNo,
          totnum: sorted.length,
          cancel: sorted.filter((n) => n.status === 'Cancelled').length,
          net_issue: sorted.filter((n) => n.status === 'Active').length,
        },
      ],
    });
  }
  const debitNotesPeriod = periodNotes.filter((n) => n.noteType === 'Debit');
  if (debitNotesPeriod.length > 0) {
    const sorted = [...debitNotesPeriod].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
    docDet.push({
      doc_num: 5,
      doc_typ: 'Debit Note',
      docs: [
        {
          num: 1,
          from: sorted[0].noteNo,
          to: sorted[sorted.length - 1].noteNo,
          totnum: sorted.length,
          cancel: sorted.filter((n) => n.status === 'Cancelled').length,
          net_issue: sorted.filter((n) => n.status === 'Active').length,
        },
      ],
    });
  }

  let periodMMYYYY = '122026';
  let periodDescription = filterPeriod;
  if (quarterInfo) {
    periodMMYYYY = quarterInfo.fpMMYYYY;
    periodDescription = `${quarterInfo.label} · FY ${quarterInfo.fy}`;
  } else if (filterPeriod !== 'ALL' && /^\d{4}-\d{2}$/.test(filterPeriod)) {
    const [yyyy, mm] = filterPeriod.split('-');
    periodMMYYYY = `${mm}${yyyy}`;
    periodDescription = filterPeriod;
  } else if (activeInvoices.length > 0) {
    const [yyyy, mm] = activeInvoices[0].invoiceDate.split('-');
    periodMMYYYY = `${mm}${yyyy}`;
    periodDescription = filterPeriod === 'ALL' ? 'All Periods Combined' : filterPeriod;
  }

  const jsonPayload: Record<string, unknown> = {
    gstin: company.gstin.trim().toUpperCase(),
    fp: periodMMYYYY,
    version: compliance.schemaVersion || 'GST3.1.6',
    hash: 'hash',
    ...(b2bJson.length > 0 ? { b2b: b2bJson } : {}),
    ...(b2clJson.length > 0 ? { b2cl: b2clJson } : {}),
    ...(b2csJson.length > 0 ? { b2cs: b2csJson } : {}),
    ...(cdnrJson.length > 0 ? { cdnr: cdnrJson } : {}),
    ...(cdnurJson.length > 0 ? { cdnur: cdnurJson } : {}),
    ...(expJson.length > 0 ? { exp: expJson } : {}),
    ...(nilInvEntries.length > 0 ? { nil: { inv: nilInvEntries } } : {}),
    ...(hsnJson.data.length > 0 ? { hsn: hsnJson } : {}),
    ...(docDet.length > 0 ? { doc_issue: { doc_det: docDet } } : {}),
  };

  const totals = {
    invoiceCount: activeInvoices.length,
    cancelledCount: cancelledInvoices.length,
    noteCount: activeNotes.length,
    taxableValue: round2(activeInvoices.reduce((s, i) => s + i.taxableTotal, 0)),
    cgst: round2(activeInvoices.reduce((s, i) => s + i.cgstTotal, 0)),
    sgst: round2(activeInvoices.reduce((s, i) => s + i.sgstTotal, 0)),
    igst: round2(activeInvoices.reduce((s, i) => s + i.igstTotal, 0)),
    cess: round2(activeInvoices.reduce((s, i) => s + i.cessTotal, 0)),
    totalTax: round2(activeInvoices.reduce((s, i) => s + i.cgstTotal + i.sgstTotal + i.igstTotal + i.cessTotal, 0)),
    invoiceValue: round2(activeInvoices.reduce((s, i) => s + i.grandTotal, 0)),
  };

  return {
    periodMMYYYY,
    isQuarterly: Boolean(quarterInfo),
    periodDescription,
    schemaVersion: compliance.schemaVersion || 'GST3.1.6',
    jsonPayload,
    validationIssues: issues,
    errorCount: issues.filter((i) => i.severity === 'error').length,
    warningCount: issues.filter((i) => i.severity === 'warning').length,
    sections: {
      b2b: b2bInvoices,
      b2cl: b2clInvoices,
      b2cs: b2csInvoices,
      sez: sezInvoices,
      exp: expInvoices,
      nil: nilInvoices,
      cdnr: cdnrNotes,
      cdnur: cdnurNotes,
      hsn: hsnRows,
    },
    totals,
  };
}
