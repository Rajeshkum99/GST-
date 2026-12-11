import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileUp, Plus, Save, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import {
  AppSettings,
  CompanyProfile,
  Customer,
  CustomerType,
  Invoice,
  InvoiceItem,
  InvoiceWithItems,
  PartySnapshot,
  Product,
  RoundingRule,
  SupplyCategory,
} from '../types/gst';
import {
  GST_RATES,
  INDIAN_STATES,
  STANDARD_UNITS,
  getFinancialYearFromDate,
  getStateByCode,
} from '../utils/indianStates';
import {
  applyRounding,
  buildHsnSummary,
  calculateInvoiceItem,
  classifyGstr1SupplyType,
  determineTaxTreatment,
  formatSequenceInvoiceNumber,
  round2,
  validateGstinFormat,
} from '../utils/gstEngine';
import { amountToIndianWords, formatINR } from '../utils/numberToWords';
import {
  AiGstinLookupResult,
  AiValidationResult,
  ExtractedInvoiceData,
  fetchGstinDetails,
  fetchHsnWithAi,
  validateAndCorrectWithAi,
} from '../utils/aiAssistant';
import { InvoiceImportModal } from '../components/InvoiceImportModal';
import { computeInvoiceSignatureHash } from '../utils/signatureCrypto';

interface NewInvoiceViewProps {
  company: CompanyProfile;
  settings: AppSettings;
  customers: Customer[];
  products: Product[];
  existingInvoices: InvoiceWithItems[];
  editingInvoice?: InvoiceWithItems | null;
  importedDraft?: ExtractedInvoiceData | null;
  onClearImportedDraft?: () => void;
  onSaveInvoice: (invoice: Invoice, items: InvoiceItem[], incrementSeqForFy?: string) => Promise<void>;
  onUpdateStock?: (items: InvoiceItem[]) => Promise<void>;
  onSavedAndPreview: (saved: InvoiceWithItems) => void;
  onCancelEdit?: () => void;
}

interface DraftLine {
  id: string;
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
}

function makeEmptyLine(): DraftLine {
  return {
    id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    description: '',
    hsnCode: '',
    qty: 1,
    unit: 'Pcs.',
    price: 0,
    discountPercent: 0,
    gstRate: 18,
    cessRate: 0,
    supplyCategory: 'Taxable',
  };
}

function currentFormattedTime(): string {
  return new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export const NewInvoiceView: React.FC<NewInvoiceViewProps> = ({
  company,
  settings,
  customers,
  products,
  existingInvoices,
  editingInvoice,
  importedDraft,
  onClearImportedDraft,
  onSaveInvoice,
  onUpdateStock,
  onSavedAndPreview,
  onCancelEdit,
}) => {
  const branches = company.stateBranches && company.stateBranches.length > 0
    ? company.stateBranches
    : [
        {
          id: 'default-branch',
          branchLabel: `${company.stateName} Primary`,
          stateName: company.stateName,
          stateCode: company.stateCode,
          gstin: company.gstin,
          address: company.address,
          invoiceSuffix: '/AK',
          isPrimary: true,
        },
      ];

  const todayISO = new Date().toISOString().slice(0, 10);
  const [invoiceDate, setInvoiceDate] = useState(editingInvoice?.invoiceDate || todayISO);
  const [invoiceTime, setInvoiceTime] = useState(editingInvoice?.invoiceTime || currentFormattedTime());
  const financialYear = useMemo(() => getFinancialYearFromDate(invoiceDate), [invoiceDate]);

  const [selectedBranchId, setSelectedBranchId] = useState(
    editingInvoice?.originBranchId || branches[0].id
  );
  const activeBranch = useMemo(
    () => branches.find((b) => b.id === selectedBranchId) || branches[0],
    [branches, selectedBranchId]
  );

  const fyConfig = settings.fyConfigs[financialYear] || {
    financialYear,
    nextNumber: 1,
    prefix: '',
    suffix: activeBranch.invoiceSuffix || '/AK',
    padLength: 4,
    nextCreditNoteNumber: 1,
    nextDebitNoteNumber: 1,
  };

  const computeAutoNumber = (fy: string, suffixOverride?: string) => {
    const cfg = settings.fyConfigs[fy] || {
      prefix: '',
      nextNumber: 1,
      suffix: suffixOverride ?? '/AK',
      padLength: 4,
    };
    let seq = cfg.nextNumber;
    const usedNos = new Set(existingInvoices.map((i) => i.invoiceNo.toLowerCase()));
    let candidate = formatSequenceInvoiceNumber(cfg.prefix, seq, fy, suffixOverride ?? cfg.suffix, cfg.padLength);
    while (usedNos.has(candidate.toLowerCase())) {
      seq++;
      candidate = formatSequenceInvoiceNumber(cfg.prefix, seq, fy, suffixOverride ?? cfg.suffix, cfg.padLength);
    }
    return { seq, invoiceNo: candidate };
  };

  const initialAuto = useMemo(
    () => computeAutoNumber(financialYear, activeBranch.invoiceSuffix || fyConfig.suffix),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [financialYear, activeBranch.id]
  );

  const [invoiceNo, setInvoiceNo] = useState(editingInvoice?.invoiceNo || initialAuto.invoiceNo);
  const [sequenceNumber, setSequenceNumber] = useState(editingInvoice?.sequenceNumber || initialAuto.seq);

  useEffect(() => {
    if (!editingInvoice) {
      const next = computeAutoNumber(financialYear, activeBranch.invoiceSuffix || fyConfig.suffix);
      setInvoiceNo(next.invoiceNo);
      setSequenceNumber(next.seq);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [financialYear, activeBranch.id, editingInvoice]);

  const [vehicleNo, setVehicleNo] = useState(editingInvoice?.vehicleNo || '');
  const [poNumber, setPoNumber] = useState(editingInvoice?.poNumber || '');
  const [poDate, setPoDate] = useState(editingInvoice?.poDate || '');
  const [madeBy, setMadeBy] = useState(editingInvoice?.madeBy || company.defaultMadeBy || 'Mohit');
  const [reverseCharge, setReverseCharge] = useState<'Y' | 'N'>(editingInvoice?.reverseCharge || 'N');
  const [roundingRule, setRoundingRule] = useState<RoundingRule>(settings.roundingRule || 'nearest');

  const [customerId, setCustomerId] = useState(editingInvoice?.customerId || '');
  const [customerType, setCustomerType] = useState<CustomerType>(editingInvoice?.customerType || 'Registered');
  const [placeOfSupplyCode, setPlaceOfSupplyCode] = useState(editingInvoice?.placeOfSupplyCode || activeBranch.stateCode);

  const [billedTo, setBilledTo] = useState<PartySnapshot>(
    editingInvoice?.billedTo || {
      name: '',
      address: '',
      pan: '',
      mobile: '',
      stateCode: activeBranch.stateCode,
      stateName: activeBranch.stateName,
      gstin: '',
    }
  );
  const [sameShipAsBill, setSameShipAsBill] = useState(true);
  const [shippedTo, setShippedTo] = useState<PartySnapshot>(
    editingInvoice?.shippedTo || {
      name: '',
      address: '',
      pan: '',
      mobile: '',
      stateCode: activeBranch.stateCode,
      stateName: activeBranch.stateName,
      gstin: '',
    }
  );

  const [lines, setLines] = useState<DraftLine[]>(
    editingInvoice?.items.map((it) => ({
      id: it.id,
      productId: it.productId,
      description: it.description,
      hsnCode: it.hsnCode,
      qty: it.qty,
      unit: it.unit,
      price: it.price,
      discountPercent: it.discountPercent,
      gstRate: it.gstRate,
      cessRate: it.cessRate,
      supplyCategory: it.supplyCategory,
    })) || [makeEmptyLine()]
  );

  const [paymentStatus, setPaymentStatus] = useState<'Paid' | 'Partial' | 'Unpaid'>(
    editingInvoice?.paymentStatus || 'Unpaid'
  );
  const [amountPaid, setAmountPaid] = useState<number>(editingInvoice?.amountPaid || 0);
  const [deductStock, setDeductStock] = useState(!editingInvoice);

  // Optional authentic E-Invoice & Export fields
  const [showAdvanced, setShowAdvanced] = useState(Boolean(editingInvoice?.irn || editingInvoice?.shippingBillNo));
  const [irn, setIrn] = useState(editingInvoice?.irn || '');
  const [ackNo, setAckNo] = useState(editingInvoice?.ackNo || '');
  const [ackDate, setAckDate] = useState(editingInvoice?.ackDate || '');
  const [signedQrCode, setSignedQrCode] = useState(editingInvoice?.signedQrCode || '');
  const [shippingBillNo, setShippingBillNo] = useState(editingInvoice?.shippingBillNo || '');
  const [shippingBillDate, setShippingBillDate] = useState(editingInvoice?.shippingBillDate || '');
  const [portCode, setPortCode] = useState(editingInvoice?.portCode || '');
  const [notes, setNotes] = useState(editingInvoice?.notes || '');
  const [showDigitalSignature, setShowDigitalSignature] = useState<boolean>(
    editingInvoice
      ? Boolean(editingInvoice.showDigitalSignature)
      : Boolean(company.enableDigitalSignatureByDefault || company.signatureImage)
  );
  const [signatoryName, setSignatoryName] = useState<string>(
    editingInvoice?.signatoryName || company.signatureSignatoryName || company.defaultMadeBy || 'Authorised Signatory'
  );

  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [aiLineLoadingId, setAiLineLoadingId] = useState<string | null>(null);
  const [aiAuditLoading, setAiAuditLoading] = useState(false);
  const [aiAuditResult, setAiAuditResult] = useState<AiValidationResult | null>(null);
  const [aiNotice, setAiNotice] = useState('');
  const [gstinLoading, setGstinLoading] = useState(false);
  const [gstinLookup, setGstinLookup] = useState<AiGstinLookupResult | null>(null);
  const [showImportModal, setShowImportModal] = useState(false);

  const applyExtractedData = (data: ExtractedInvoiceData) => {
    setErrorMsg('');
    setAiAuditResult(null);
    setGstinLookup(null);

    const noticeParts: string[] = [];

    if (data.invoiceDate && /^\d{4}-\d{2}-\d{2}$/.test(data.invoiceDate)) {
      setInvoiceDate(data.invoiceDate);
    }
    if (data.invoiceTime) setInvoiceTime(data.invoiceTime);
    if (data.vehicleNo) setVehicleNo(data.vehicleNo.toUpperCase());
    if (data.poNumber) setPoNumber(data.poNumber);
    if (data.poDate && /^\d{4}-\d{2}-\d{2}$/.test(data.poDate)) setPoDate(data.poDate);
    if (data.madeBy) setMadeBy(data.madeBy);
    setReverseCharge(data.reverseCharge === 'Y' ? 'Y' : 'N');

    if (data.invoiceNo?.trim()) {
      const candidate = data.invoiceNo.trim().slice(0, 16);
      const isDuplicate = existingInvoices.some(
        (i) => i.id !== editingInvoice?.id && i.invoiceNo.toLowerCase() === candidate.toLowerCase()
      );
      if (isDuplicate) {
        noticeParts.push(`Extracted invoice no. "${candidate}" already exists — kept next auto number.`);
      } else {
        setInvoiceNo(candidate);
      }
    }

    const billGstin = (data.billedTo?.gstin || '').trim().toUpperCase();
    const matchedCustomer = billGstin
      ? customers.find((c) => c.gstin.toUpperCase() === billGstin)
      : undefined;
    if (matchedCustomer) {
      setCustomerId(matchedCustomer.id);
    } else {
      setCustomerId('');
    }

    const validCustomerTypes: CustomerType[] = ['Registered', 'Unregistered', 'Composition', 'SEZ', 'Export'];
    const resolvedType: CustomerType = validCustomerTypes.includes(data.customerType as CustomerType)
      ? (data.customerType as CustomerType)
      : billGstin.length === 15
      ? 'Registered'
      : 'Unregistered';
    setCustomerType(resolvedType);

    const billStCode = getStateByCode(data.billedTo?.stateCode || '')?.code || activeBranch.stateCode;
    const billSt = getStateByCode(billStCode);
    const nextBilledTo: PartySnapshot = {
      name: data.billedTo?.name || '',
      address: data.billedTo?.address || '',
      pan: (data.billedTo?.pan || (billGstin.length === 15 ? billGstin.slice(2, 12) : '')).toUpperCase(),
      mobile: data.billedTo?.mobile || '',
      stateCode: billStCode,
      stateName: billSt ? billSt.name : activeBranch.stateName,
      gstin: billGstin,
    };
    setBilledTo(nextBilledTo);

    const posCode = getStateByCode(data.placeOfSupplyCode || '')?.code || billStCode;
    setPlaceOfSupplyCode(posCode);

    const shipName = (data.shippedTo?.name || '').trim();
    const shipAddr = (data.shippedTo?.address || '').trim();
    const isDifferentShip =
      Boolean(shipName || shipAddr) &&
      (shipName.toLowerCase() !== nextBilledTo.name.trim().toLowerCase() ||
        (shipAddr && shipAddr.toLowerCase() !== nextBilledTo.address.trim().toLowerCase()));

    if (isDifferentShip) {
      const shipStCode = getStateByCode(data.shippedTo?.stateCode || '')?.code || billStCode;
      const shipSt = getStateByCode(shipStCode);
      setSameShipAsBill(false);
      setShippedTo({
        name: shipName || nextBilledTo.name,
        address: shipAddr || nextBilledTo.address,
        pan: (data.shippedTo?.pan || nextBilledTo.pan).toUpperCase(),
        mobile: data.shippedTo?.mobile || nextBilledTo.mobile,
        stateCode: shipStCode,
        stateName: shipSt ? shipSt.name : nextBilledTo.stateName,
        gstin: (data.shippedTo?.gstin || nextBilledTo.gstin).toUpperCase(),
      });
    } else {
      setSameShipAsBill(true);
      setShippedTo(nextBilledTo);
    }

    if (data.items && data.items.length > 0) {
      const validCategories: SupplyCategory[] = ['Taxable', 'Nil Rated', 'Exempt', 'Non-GST'];
      const mappedLines: DraftLine[] = data.items.map((it, idx) => {
        const cleanUnit = (it.unit || '').trim().toLowerCase();
        const matchedUnit =
          STANDARD_UNITS.find((u) => u.toLowerCase() === cleanUnit) ||
          STANDARD_UNITS.find((u) => u.toLowerCase().replace('.', '') === cleanUnit.replace('.', '')) ||
          'Pcs.';
        const supplyCat: SupplyCategory = validCategories.includes(it.supplyCategory as SupplyCategory)
          ? (it.supplyCategory as SupplyCategory)
          : 'Taxable';
        const rawRate = Number(it.gstRate);
        const gstRate =
          supplyCat === 'Taxable'
            ? GST_RATES.includes(rawRate)
              ? rawRate
              : 18
            : 0;
        return {
          id: `imp-line-${Date.now()}-${idx}`,
          description: it.description || 'Item',
          hsnCode: it.hsnCode || '',
          qty: Number(it.qty) > 0 ? Number(it.qty) : 1,
          unit: matchedUnit,
          price: Number(it.price) >= 0 ? Number(it.price) : 0,
          discountPercent: Number(it.discountPercent) >= 0 ? Number(it.discountPercent) : 0,
          gstRate,
          cessRate: Number(it.cessRate) >= 0 ? Number(it.cessRate) : 0,
          supplyCategory: supplyCat,
        };
      });
      setLines(mappedLines);
    }

    if (data.irn || data.ackNo || data.ackDate) {
      setIrn(data.irn || '');
      setAckNo(data.ackNo || '');
      setAckDate(data.ackDate && /^\d{4}-\d{2}-\d{2}$/.test(data.ackDate) ? data.ackDate : '');
      setShowAdvanced(true);
    }

    noticeParts.unshift(
      `Imported ${data.items?.length || 0} line item(s) for ${nextBilledTo.name || 'party'}. Review details and save.`
    );
    setAiNotice(noticeParts.join(' '));
  };

  useEffect(() => {
    if (importedDraft) {
      applyExtractedData(importedDraft);
      onClearImportedDraft?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importedDraft]);

  const handleSelectCustomer = (cid: string) => {
    setCustomerId(cid);
    const cust = customers.find((c) => c.id === cid);
    if (!cust) return;
    setCustomerType(cust.customerType);
    setPlaceOfSupplyCode(cust.placeOfSupplyCode || cust.stateCode);
    const billSnap: PartySnapshot = {
      name: cust.name,
      address: cust.billingAddress,
      pan: cust.pan,
      mobile: cust.mobile,
      stateCode: cust.stateCode,
      stateName: cust.stateName,
      gstin: cust.gstin,
    };
    const shipSnap: PartySnapshot = {
      name: cust.name,
      address: cust.shippingAddress || cust.billingAddress,
      pan: cust.pan,
      mobile: cust.mobile,
      stateCode: cust.stateCode,
      stateName: cust.stateName,
      gstin: cust.gstin,
    };
    setBilledTo(billSnap);
    setShippedTo(shipSnap);
    setSameShipAsBill(cust.billingAddress === (cust.shippingAddress || cust.billingAddress));
  };

  const taxDecision = useMemo(
    () => determineTaxTreatment(activeBranch.stateCode, placeOfSupplyCode, customerType),
    [activeBranch.stateCode, placeOfSupplyCode, customerType]
  );

  const invoiceId = editingInvoice?.id || `inv-${Date.now()}`;

  const calculatedItems: InvoiceItem[] = useMemo(
    () =>
      lines.map((l) =>
        calculateInvoiceItem(
          {
            ...l,
            invoiceId,
          },
          taxDecision.isInterState
        )
      ),
    [lines, invoiceId, taxDecision.isInterState]
  );

  const totals = useMemo(() => {
    const itemsSubtotal = round2(calculatedItems.reduce((s, i) => s + round2(i.qty * i.price), 0));
    const totalDiscount = round2(calculatedItems.reduce((s, i) => s + i.discountAmount, 0));
    const taxableTotal = round2(calculatedItems.reduce((s, i) => s + i.taxableAmount, 0));
    const cgstTotal = round2(calculatedItems.reduce((s, i) => s + i.cgstAmount, 0));
    const sgstTotal = round2(calculatedItems.reduce((s, i) => s + i.sgstAmount, 0));
    const igstTotal = round2(calculatedItems.reduce((s, i) => s + i.igstAmount, 0));
    const cessTotal = round2(calculatedItems.reduce((s, i) => s + i.cessAmount, 0));
    const rawTotal = round2(taxableTotal + cgstTotal + sgstTotal + igstTotal + cessTotal);
    const { roundOff, grandTotal } = applyRounding(rawTotal, roundingRule);

    return {
      itemsSubtotal,
      totalDiscount,
      taxableTotal,
      cgstTotal,
      sgstTotal,
      igstTotal,
      cessTotal,
      roundOff,
      grandTotal,
    };
  }, [calculatedItems, roundingRule]);

  const hsnSummary = useMemo(() => buildHsnSummary(calculatedItems), [calculatedItems]);

  const handleSelectProduct = (lineId: string, prodId: string) => {
    const prod = products.find((p) => p.id === prodId);
    if (!prod) return;
    setLines((prev) =>
      prev.map((l) =>
        l.id === lineId
          ? {
              ...l,
              productId: prod.id,
              description: prod.name,
              hsnCode: prod.hsnCode,
              unit: prod.unit,
              price: prod.salesPrice,
              gstRate: prod.gstRate,
              cessRate: prod.cessRate,
              supplyCategory: prod.supplyCategory,
            }
          : l
      )
    );
  };

  const updateLine = (lineId: string, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((l) => (l.id === lineId ? { ...l, ...patch } : l)));
  };

  const handleFetchBilledToGstin = async () => {
    setErrorMsg('');
    setAiNotice('');
    setGstinLookup(null);
    if (!billedTo.gstin.trim()) {
      setErrorMsg('Enter a 15-character GSTIN in Billed To first.');
      return;
    }
    setGstinLoading(true);
    try {
      const res = await fetchGstinDetails(billedTo.gstin);
      setGstinLookup(res);
      const st = getStateByCode(res.stateCode);
      const inferredType: CustomerType =
        res.taxpayerType === 'Composition'
          ? 'Composition'
          : res.taxpayerType === 'SEZ'
          ? 'SEZ'
          : 'Registered';

      setCustomerType(inferredType);
      if (st) {
        setPlaceOfSupplyCode(st.code);
      }
      setBilledTo((prev) => ({
        ...prev,
        gstin: res.gstin,
        pan: res.pan || prev.pan,
        stateCode: st ? st.code : prev.stateCode,
        stateName: st ? st.name : res.stateName || prev.stateName,
        name: res.foundPublicRecord && (res.tradeName || res.legalName) ? (res.tradeName || res.legalName) : prev.name,
        address: res.foundPublicRecord && res.address ? res.address : prev.address,
      }));
      setAiNotice(
        res.foundPublicRecord
          ? `Fetched GSTIN data for ${res.tradeName || res.legalName} (${res.stateName}).`
          : `Decoded PAN (${res.pan}), State (${res.stateName}), and ${res.entityCategory} from GSTIN.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to fetch GSTIN data.');
    } finally {
      setGstinLoading(false);
    }
  };

  const handleAiFetchLineHsn = async (line: DraftLine) => {
    setErrorMsg('');
    setAiNotice('');
    if (!line.description.trim()) {
      setErrorMsg('Enter an item or service description on that row before fetching HSN/SAC.');
      return;
    }
    setAiLineLoadingId(line.id);
    try {
      const res = await fetchHsnWithAi({
        itemName: line.description,
        currentHsn: line.hsnCode,
        currentGstRate: line.gstRate,
      });
      const matchedUnit = STANDARD_UNITS.find((u) => u.toLowerCase() === res.suggestedUnit.toLowerCase());
      updateLine(line.id, {
        hsnCode: res.hsnCode,
        gstRate: line.supplyCategory === 'Taxable' ? res.suggestedGstRate : line.gstRate,
        unit: matchedUnit || line.unit,
      });
      setAiNotice(
        `Fetched ${res.isService ? 'SAC' : 'HSN'} ${res.hsnCode} (${res.suggestedGstRate}% GST) for "${line.description}" — ${res.officialDescription}`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI HSN lookup failed.');
    } finally {
      setAiLineLoadingId(null);
    }
  };

  const handleAiAuditInvoice = async () => {
    setErrorMsg('');
    setAiNotice('');
    setAiAuditResult(null);
    setAiAuditLoading(true);
    try {
      const res = await validateAndCorrectWithAi('invoice', {
        originStateCode: activeBranch.stateCode,
        originStateName: activeBranch.stateName,
        originGstin: activeBranch.gstin,
        invoiceNo,
        invoiceDate,
        poNumber,
        poDate,
        vehicleNo,
        placeOfSupplyCode,
        customerType,
        reverseCharge,
        billedTo,
        shippedTo: sameShipAsBill ? billedTo : shippedTo,
        items: lines.map((l, index) => ({
          index,
          description: l.description,
          hsnCode: l.hsnCode,
          qty: l.qty,
          unit: l.unit,
          price: l.price,
          gstRate: l.gstRate,
          supplyCategory: l.supplyCategory,
        })),
        grandTotal: totals.grandTotal,
      });
      setAiAuditResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI invoice audit failed.');
    } finally {
      setAiAuditLoading(false);
    }
  };

  const applyInvoiceAiCorrections = () => {
    if (!aiAuditResult?.correctedFields) return;
    const cf = aiAuditResult.correctedFields;
    const validTypes: CustomerType[] = ['Registered', 'Unregistered', 'Composition', 'SEZ', 'Export'];

    if (cf.customerType && validTypes.includes(cf.customerType as CustomerType)) {
      setCustomerType(cf.customerType as CustomerType);
    }
    if (cf.placeOfSupplyCode && getStateByCode(cf.placeOfSupplyCode)) {
      setPlaceOfSupplyCode(cf.placeOfSupplyCode);
    }
    if (cf.vehicleNo !== undefined && cf.vehicleNo !== '') {
      setVehicleNo(cf.vehicleNo.toUpperCase());
    }
    if (cf.gstin || cf.pan || cf.stateCode) {
      setBilledTo((prev) => {
        const nextStCode = cf.stateCode && getStateByCode(cf.stateCode) ? cf.stateCode : prev.stateCode;
        const nextSt = getStateByCode(nextStCode);
        return {
          ...prev,
          gstin: cf.gstin ? cf.gstin.toUpperCase() : prev.gstin,
          pan: cf.pan ? cf.pan.toUpperCase() : prev.pan,
          stateCode: nextStCode,
          stateName: nextSt ? nextSt.name : prev.stateName,
        };
      });
    }
    if (cf.lineCorrections && cf.lineCorrections.length > 0) {
      setLines((prev) =>
        prev.map((line, idx) => {
          const fix = cf.lineCorrections?.find((lc) => lc.index === idx);
          if (!fix) return line;
          const matchedUnit = fix.unit
            ? STANDARD_UNITS.find((u) => u.toLowerCase() === fix.unit?.toLowerCase())
            : undefined;
          return {
            ...line,
            hsnCode: fix.hsnCode?.trim() || line.hsnCode,
            gstRate: fix.gstRate !== undefined && fix.gstRate !== null ? fix.gstRate : line.gstRate,
            unit: matchedUnit || line.unit,
            description: fix.description?.trim() || line.description,
          };
        })
      );
    }
    setAiNotice('AI corrections applied to the invoice. Please review and save.');
    setAiAuditResult(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!invoiceNo.trim()) {
      setErrorMsg('Invoice number is required.');
      return;
    }
    if (!billedTo.name.trim()) {
      setErrorMsg('Billed To party name is required.');
      return;
    }
    if ((customerType === 'Registered' || customerType === 'SEZ') && billedTo.gstin.trim()) {
      const check = validateGstinFormat(billedTo.gstin);
      if (!check.valid) {
        setErrorMsg(`Customer GSTIN error: ${check.reason}`);
        return;
      }
    } else if (customerType === 'Registered' || customerType === 'SEZ') {
      setErrorMsg(`GSTIN is mandatory for ${customerType} supplies.`);
      return;
    }

    const validLines = calculatedItems.filter((it) => it.description.trim() && it.qty > 0);
    if (validLines.length === 0) {
      setErrorMsg('Add at least one line item with description and quantity > 0.');
      return;
    }

    setSaving(true);
    try {
      const posState = getStateByCode(placeOfSupplyCode);
      const supplyType = classifyGstr1SupplyType(
        customerType,
        taxDecision.isInterState,
        validLines,
        totals.grandTotal,
        settings.compliance
      );

      const finalPaid =
        paymentStatus === 'Paid'
          ? totals.grandTotal
          : paymentStatus === 'Unpaid'
          ? 0
          : Math.min(totals.grandTotal, Math.max(0, Number(amountPaid) || 0));

      const now = new Date().toISOString();
      const resolvedSignatory = (signatoryName || company.signatureSignatoryName || 'Authorised Signatory').trim();
      const digitalSignatureHash = showDigitalSignature
        ? await computeInvoiceSignatureHash({
            invoiceNo: invoiceNo.trim(),
            invoiceDate,
            originGstin: activeBranch.gstin,
            buyerGstin: billedTo.gstin,
            grandTotal: totals.grandTotal,
            signatoryName: resolvedSignatory,
            signedAt: now,
          })
        : undefined;

      const invoiceRecord: Invoice = {
        id: invoiceId,
        invoiceNo: invoiceNo.trim(),
        financialYear,
        sequenceNumber,
        invoiceDate,
        invoiceTime,
        vehicleNo: vehicleNo.trim(),
        poNumber: poNumber.trim(),
        poDate,
        madeBy: madeBy.trim(),
        originBranchId: activeBranch.id,
        originStateCode: activeBranch.stateCode,
        originStateName: activeBranch.stateName,
        originGstin: activeBranch.gstin,
        originAddress: activeBranch.address,
        placeOfSupplyCode,
        placeOfSupplyName: posState ? posState.name : placeOfSupplyCode,
        reverseCharge,
        customerId: customerId || `adhoc-${Date.now()}`,
        customerType,
        billedTo,
        shippedTo: sameShipAsBill ? billedTo : shippedTo,
        supplyType,
        isInterState: taxDecision.isInterState,
        taxTreatmentReason: taxDecision.reason,
        ...totals,
        status: editingInvoice?.status || 'Active',
        paymentStatus,
        amountPaid: finalPaid,
        irn: irn.trim() || undefined,
        ackNo: ackNo.trim() || undefined,
        ackDate: ackDate || undefined,
        signedQrCode: signedQrCode.trim() || undefined,
        shippingBillNo: shippingBillNo.trim() || undefined,
        shippingBillDate: shippingBillDate || undefined,
        portCode: portCode.trim() || undefined,
        showDigitalSignature,
        digitalSignatureHash,
        digitallySignedAt: showDigitalSignature ? now : undefined,
        signatoryName: showDigitalSignature ? resolvedSignatory : undefined,
        signatoryDesignation: showDigitalSignature
          ? company.signatureDesignation || 'Authorised Signatory'
          : undefined,
        notes: notes.trim() || undefined,
        createdAt: editingInvoice?.createdAt || now,
        updatedAt: now,
      };

      await onSaveInvoice(invoiceRecord, validLines, editingInvoice ? undefined : financialYear);
      if (deductStock && !editingInvoice && onUpdateStock) {
        await onUpdateStock(validLines);
      }
      onSavedAndPreview({ ...invoiceRecord, items: validLines });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save invoice.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
    <form onSubmit={handleSave} className="space-y-5 pb-24 lg:pb-6">
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
          {errorMsg}
        </div>
      )}

      {aiNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{aiNotice}</span>
        </div>
      )}
      {aiAuditResult && (
        <div className="bg-white border border-slate-300 rounded-xl p-4 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2 font-bold text-slate-900">
              {aiAuditResult.isValid ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600" />
              )}
              <span>AI Invoice Audit: {aiAuditResult.summary || 'Audit complete'}</span>
            </div>
            {(aiAuditResult.issues ?? []).some((i) => i.autoFixable) && (
              <button
                type="button"
                onClick={applyInvoiceAiCorrections}
                className="px-3.5 py-1.5 bg-[#0F294A] text-white font-semibold rounded-lg hover:bg-[#163A66] cursor-pointer"
              >
                Apply AI Corrections
              </button>
            )}
          </div>
          {(aiAuditResult.issues ?? []).length > 0 && (
            <div className="space-y-1.5">
              {(aiAuditResult.issues ?? []).map((iss, idx) => (
                <div
                  key={idx}
                  className={`p-2.5 rounded-lg border ${
                    iss.severity === 'error'
                      ? 'bg-red-50 border-red-200 text-red-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <span className="font-bold">{iss.field}: </span>
                  <span>{iss.reason}</span>
                  {iss.suggestedValue && (
                    <span className="ml-1.5 font-mono-num font-semibold">
                      [Suggested: {iss.suggestedValue}]
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Multi-State Billing From + Invoice Metadata */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {editingInvoice ? `Edit Tax Invoice — ${editingInvoice.invoiceNo}` : 'Create Multi-State GST Tax Invoice'}
            </h2>
            <p className="text-xs text-slate-500">
              CGST Rule 46 compliant · Automatic Intra-State (CGST+SGST) vs Inter-State (IGST) determination
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg cursor-pointer"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Extract &amp; Import (PDF / JPG / Excel)</span>
            </button>
            <button
              type="button"
              disabled={aiAuditLoading}
              onClick={handleAiAuditInvoice}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-slate-100 hover:bg-slate-200 rounded-lg disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{aiAuditLoading ? 'Checking Invoice...' : 'AI Check & Fix Errors'}</span>
            </button>
            {editingInvoice && onCancelEdit && (
              <button
                type="button"
                onClick={onCancelEdit}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>
        </div>

        {/* Multi-State Origin & Place of Supply Highlight Bar */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Billing From State / GSTIN *</label>
            <select
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.stateName} ({b.stateCode}) — {b.gstin} ({b.branchLabel})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Place of Supply (State) *</label>
            <select
              value={placeOfSupplyCode}
              onChange={(e) => setPlaceOfSupplyCode(e.target.value)}
              className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white"
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col justify-center">
            <div className="text-[11px] font-semibold text-slate-500">Applicable GST Treatment</div>
            <div
              className={`mt-0.5 text-xs font-bold ${
                taxDecision.isInterState ? 'text-[#0F294A]' : 'text-emerald-700'
              }`}
            >
              {taxDecision.isInterState ? 'INTER-STATE SUPPLY — IGST' : 'INTRA-STATE SUPPLY — CGST + SGST'}
            </div>
            <div className="text-[11px] text-slate-500 truncate" title={taxDecision.reason}>
              {taxDecision.reason}
            </div>
          </div>
        </div>

        {/* Core Invoice Fields matching A.K. Enterprises PDF */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Invoice No. *</label>
            <input
              type="text"
              required
              maxLength={16}
              value={invoiceNo}
              onChange={(e) => setInvoiceNo(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-num font-semibold border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Invoice Date *</label>
            <input
              type="date"
              required
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Invoice Time</label>
            <input
              type="text"
              value={invoiceTime}
              onChange={(e) => setInvoiceTime(e.target.value)}
              placeholder="06:13 PM"
              className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Reverse Charge</label>
            <select
              value={reverseCharge}
              onChange={(e) => setReverseCharge(e.target.value as 'Y' | 'N')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="N">N (No)</option>
              <option value="Y">Y (Yes - RCM)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Vehicle No.</label>
            <input
              type="text"
              value={vehicleNo}
              onChange={(e) => setVehicleNo(e.target.value.toUpperCase())}
              placeholder="e.g. HR55AT8841"
              className="w-full px-3 py-2 text-sm font-mono-num uppercase border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">PO Number</label>
            <input
              type="text"
              value={poNumber}
              onChange={(e) => setPoNumber(e.target.value)}
              placeholder="SAFEX/COIMBATORE/2026-27/0906"
              className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">PO Date</label>
            <input
              type="date"
              value={poDate}
              onChange={(e) => setPoDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Made By</label>
            <input
              type="text"
              value={madeBy}
              onChange={(e) => setMadeBy(e.target.value)}
              placeholder="Mohit"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* Customer & Billed To / Shipped To */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Select Saved Customer</label>
            <select
              value={customerId}
              onChange={(e) => handleSelectCustomer(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">-- Choose Customer or Enter Party Details Manually --</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.stateName} · {c.gstin || 'Unregistered'})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Supply / Customer Type</label>
            <select
              value={customerType}
              onChange={(e) => setCustomerType(e.target.value as CustomerType)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="Registered">Registered (B2B)</option>
              <option value="Unregistered">Unregistered (B2C)</option>
              <option value="Composition">Composition Dealer</option>
              <option value="SEZ">SEZ Unit / Developer</option>
              <option value="Export">Export</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
          {/* Billed To */}
          <div className="space-y-3 p-4 rounded-lg border border-slate-200 bg-slate-50/50">
            <div className="text-xs font-bold text-slate-800">Billed To</div>
            <input
              type="text"
              required
              value={billedTo.name}
              onChange={(e) => setBilledTo({ ...billedTo, name: e.target.value })}
              placeholder="Party / Company Name *"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            />
            <textarea
              rows={2}
              value={billedTo.address}
              onChange={(e) => setBilledTo({ ...billedTo, address: e.target.value })}
              placeholder="Billing Address"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <div className="col-span-2 flex gap-2">
                <input
                  type="text"
                  maxLength={15}
                  value={billedTo.gstin}
                  onChange={(e) => setBilledTo({ ...billedTo, gstin: e.target.value.toUpperCase() })}
                  placeholder="GSTIN / UIN (e.g. 06AAECS4363H1ZC)"
                  className="flex-1 px-3 py-1.5 text-xs font-mono-num uppercase border border-slate-300 rounded-lg bg-white"
                />
                <button
                  type="button"
                  disabled={gstinLoading || billedTo.gstin.trim().length < 15}
                  onClick={handleFetchBilledToGstin}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-45 cursor-pointer shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{gstinLoading ? 'Fetching...' : 'Fetch GSTIN'}</span>
                </button>
              </div>
              <input
                type="text"
                maxLength={10}
                value={billedTo.pan}
                onChange={(e) => setBilledTo({ ...billedTo, pan: e.target.value.toUpperCase() })}
                placeholder="Party PAN"
                className="px-3 py-1.5 text-xs font-mono-num uppercase border border-slate-300 rounded-lg bg-white"
              />
              <input
                type="text"
                value={billedTo.mobile}
                onChange={(e) => setBilledTo({ ...billedTo, mobile: e.target.value })}
                placeholder="Mobile No"
                className="px-3 py-1.5 text-xs font-mono-num border border-slate-300 rounded-lg bg-white"
              />
              <select
                value={billedTo.stateCode}
                onChange={(e) => {
                  const st = getStateByCode(e.target.value);
                  setBilledTo({
                    ...billedTo,
                    stateCode: e.target.value,
                    stateName: st ? st.name : '',
                  });
                }}
                className="col-span-2 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            {gstinLookup && (
              <div className="p-2.5 rounded-lg bg-white border border-slate-200 text-[11px] space-y-1">
                <div className="font-semibold text-slate-900">
                  {gstinLookup.checksumMessage} · {gstinLookup.entityCategory}
                </div>
                <div className="text-slate-600">{gstinLookup.note}</div>
                {(gstinLookup.sources ?? []).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {(gstinLookup.sources ?? []).map((s, idx) => (
                      <a
                        key={idx}
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#0F294A] underline truncate max-w-[180px]"
                      >
                        {s.title}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Shipped To */}
          <div className="space-y-3 p-4 rounded-lg border border-slate-200 bg-slate-50/50">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Shipped To</span>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sameShipAsBill}
                  onChange={(e) => setSameShipAsBill(e.target.checked)}
                />
                <span>Same as Billed To</span>
              </label>
            </div>
            {sameShipAsBill ? (
              <div className="text-xs text-slate-600 space-y-1 py-2">
                <div className="font-semibold text-slate-800">{billedTo.name || 'Matches Billed To party'}</div>
                <div>{billedTo.address}</div>
                <div className="font-mono-num">
                  {billedTo.stateName} ({billedTo.stateCode}) · {billedTo.gstin || 'Unregistered'}
                </div>
              </div>
            ) : (
              <>
                <input
                  type="text"
                  value={shippedTo.name}
                  onChange={(e) => setShippedTo({ ...shippedTo, name: e.target.value })}
                  placeholder="Consignee / Ship-To Name"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
                <textarea
                  rows={2}
                  value={shippedTo.address}
                  onChange={(e) => setShippedTo({ ...shippedTo, address: e.target.value })}
                  placeholder="Delivery / Ship-To Address"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    maxLength={15}
                    value={shippedTo.gstin}
                    onChange={(e) => setShippedTo({ ...shippedTo, gstin: e.target.value.toUpperCase() })}
                    placeholder="Consignee GSTIN"
                    className="px-3 py-1.5 text-xs font-mono-num uppercase border border-slate-300 rounded-lg bg-white"
                  />
                  <select
                    value={shippedTo.stateCode}
                    onChange={(e) => {
                      const st = getStateByCode(e.target.value);
                      setShippedTo({
                        ...shippedTo,
                        stateCode: e.target.value,
                        stateName: st ? st.name : '',
                      });
                    }}
                    className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {INDIAN_STATES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Line Items Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Goods / Services Line Items</h3>
          <button
            type="button"
            onClick={() => setLines((prev) => [...prev, makeEmptyLine()])}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F294A] bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Item Row</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-3 w-8">#</th>
                <th className="py-2.5 px-3 min-w-[230px]">Product / Description</th>
                <th className="py-2.5 px-2 min-w-[100px]">HSN/SAC</th>
                <th className="py-2.5 px-2 w-20 text-right">Qty</th>
                <th className="py-2.5 px-2 w-20">Unit</th>
                <th className="py-2.5 px-2 w-24 text-right">Price (₹)</th>
                <th className="py-2.5 px-2 w-16 text-right">Disc %</th>
                <th className="py-2.5 px-2 w-24">GST %</th>
                <th className="py-2.5 px-2 text-right min-w-[90px]">Taxable</th>
                <th className="py-2.5 px-2 text-right min-w-[90px]">
                  {taxDecision.isInterState ? 'IGST' : 'CGST+SGST'}
                </th>
                <th className="py-2.5 px-3 text-right min-w-[95px]">Total (₹)</th>
                <th className="py-2.5 px-2 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lines.map((line, idx) => {
                const calc = calculatedItems[idx];
                return (
                  <tr key={line.id} className="align-top">
                    <td className="py-2.5 px-3 font-mono-num text-slate-500 pt-3">{idx + 1}</td>
                    <td className="py-2 px-3 space-y-1.5">
                      <select
                        value={line.productId || ''}
                        onChange={(e) => handleSelectProduct(line.id, e.target.value)}
                        className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded bg-slate-50"
                      >
                        <option value="">-- Select Product Master (Optional) --</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} (₹{p.salesPrice} · {p.gstRate}%)
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        value={line.description}
                        onChange={(e) => updateLine(line.id, { description: e.target.value })}
                        placeholder="Item description *"
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-2 px-2 space-y-1">
                      <input
                        type="text"
                        required
                        value={line.hsnCode}
                        onChange={(e) => updateLine(line.id, { hsnCode: e.target.value })}
                        placeholder="94051100"
                        className="w-full px-2 py-1.5 text-xs font-mono-num border border-slate-300 rounded"
                      />
                      <button
                        type="button"
                        disabled={aiLineLoadingId === line.id}
                        onClick={() => handleAiFetchLineHsn(line)}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#0F294A] hover:underline disabled:opacity-50 cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>{aiLineLoadingId === line.id ? 'Fetching...' : 'AI HSN/GST'}</span>
                      </button>
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={line.qty}
                        onChange={(e) => updateLine(line.id, { qty: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 text-xs font-mono-num text-right border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <select
                        value={line.unit}
                        onChange={(e) => updateLine(line.id, { unit: e.target.value })}
                        className="w-full px-1.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                      >
                        {STANDARD_UNITS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={line.price}
                        onChange={(e) => updateLine(line.id, { price: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 text-xs font-mono-num text-right border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={line.discountPercent}
                        onChange={(e) => updateLine(line.id, { discountPercent: Number(e.target.value) })}
                        className="w-full px-2 py-1.5 text-xs font-mono-num text-right border border-slate-300 rounded"
                      />
                    </td>
                    <td className="py-2 px-2 space-y-1">
                      <select
                        value={line.supplyCategory === 'Taxable' ? String(line.gstRate) : line.supplyCategory}
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === 'Nil Rated' || v === 'Exempt' || v === 'Non-GST') {
                            updateLine(line.id, { supplyCategory: v, gstRate: 0 });
                          } else {
                            updateLine(line.id, { supplyCategory: 'Taxable', gstRate: Number(v) });
                          }
                        }}
                        className="w-full px-1.5 py-1.5 text-xs font-mono-num border border-slate-300 rounded bg-white"
                      >
                        {GST_RATES.map((r) => (
                          <option key={r} value={r}>
                            {r}%
                          </option>
                        ))}
                        <option value="Nil Rated">Nil Rated</option>
                        <option value="Exempt">Exempt</option>
                        <option value="Non-GST">Non-GST</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-slate-800 pt-3">
                      {formatINR(calc.taxableAmount, 2)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-slate-700 pt-3">
                      {taxDecision.isInterState ? (
                        <div>{formatINR(calc.igstAmount, 2)}</div>
                      ) : (
                        <div>
                          {formatINR(calc.cgstAmount, 2)} + {formatINR(calc.sgstAmount, 2)}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num font-bold text-slate-900 pt-3">
                      {formatINR(calc.lineTotal, 2)}
                    </td>
                    <td className="py-2 px-2 pt-2.5">
                      {lines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setLines((prev) => prev.filter((l) => l.id !== line.id))}
                          className="p-1.5 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                          title="Remove row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* HSN Summary, Rounding, Totals & Payment */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">HSN-wise Tax Summary &amp; Options</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-1.5">HSN</th>
                  <th className="py-1.5">Rate</th>
                  <th className="py-1.5 text-right">Taxable</th>
                  <th className="py-1.5 text-right">Tax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono-num">
                {hsnSummary.map((h) => (
                  <tr key={`${h.hsnCode}-${h.gstRate}`}>
                    <td className="py-1.5">{h.hsnCode || '-'}</td>
                    <td className="py-1.5">{h.gstRate}%</td>
                    <td className="py-1.5 text-right">₹{formatINR(h.taxableAmount, 2)}</td>
                    <td className="py-1.5 text-right">₹{formatINR(h.totalTax, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Status</label>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as 'Paid' | 'Partial' | 'Unpaid')}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="Unpaid">Unpaid (Credit)</option>
                <option value="Paid">Paid in Full</option>
                <option value="Partial">Partially Paid</option>
              </select>
            </div>
            {paymentStatus === 'Partial' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Amount Received (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Rounding Rule</label>
              <select
                value={roundingRule}
                onChange={(e) => setRoundingRule(e.target.value as RoundingRule)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="nearest">Nearest Rupee (Standard)</option>
                <option value="up">Round Up</option>
                <option value="down">Round Down</option>
                <option value="none">Exact Paise (No Rounding)</option>
              </select>
            </div>
          </div>

          {!editingInvoice && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={deductStock}
                onChange={(e) => setDeductStock(e.target.checked)}
              />
              <span>Automatically deduct billed quantities from Product Stock</span>
            </label>
          )}

          {/* Digital Signature Stamp Option */}
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showDigitalSignature}
                  onChange={(e) => setShowDigitalSignature(e.target.checked)}
                />
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <span>Attach Digital Signature &amp; e-Sign Stamp</span>
              </label>
              {company.signatureImage ? (
                <img
                  src={company.signatureImage}
                  alt="Company signature"
                  className="h-8 max-w-[110px] object-contain bg-white border border-slate-200 rounded px-1"
                />
              ) : (
                <span className="text-[11px] text-slate-500">Set signature image in Company Settings</span>
              )}
            </div>
            {showDigitalSignature && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <input
                  type="text"
                  value={signatoryName}
                  onChange={(e) => setSignatoryName(e.target.value)}
                  placeholder="Signatory Name"
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                />
                <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 flex items-center">
                  SHA-256 verification hash generated automatically on save
                </div>
              </div>
            )}
          </div>

          {/* Optional Authentic E-Invoice & Export Metadata */}
          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="text-xs font-semibold text-[#0F294A] hover:underline cursor-pointer"
            >
              {showAdvanced ? 'Hide' : 'Add'} Authentic E-Invoice IRN / Export Shipping Bill (Optional)
            </button>

            {showAdvanced && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <input
                  type="text"
                  value={irn}
                  onChange={(e) => setIrn(e.target.value)}
                  placeholder="64-char IRP IRN (only if generated on NIC)"
                  className="sm:col-span-2 px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={ackNo}
                  onChange={(e) => setAckNo(e.target.value)}
                  placeholder="Ack. No."
                  className="px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                />
                <input
                  type="date"
                  value={ackDate}
                  onChange={(e) => setAckDate(e.target.value)}
                  placeholder="Ack. Date"
                  className="px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={signedQrCode}
                  onChange={(e) => setSignedQrCode(e.target.value)}
                  placeholder="Signed QR payload string from NIC IRP"
                  className="sm:col-span-2 px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                />
                {customerType === 'Export' && (
                  <>
                    <input
                      type="text"
                      value={shippingBillNo}
                      onChange={(e) => setShippingBillNo(e.target.value)}
                      placeholder="Shipping Bill No."
                      className="px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                    />
                    <input
                      type="date"
                      value={shippingBillDate}
                      onChange={(e) => setShippingBillDate(e.target.value)}
                      className="px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      value={portCode}
                      onChange={(e) => setPortCode(e.target.value.toUpperCase())}
                      placeholder="Port Code (e.g. INGGN6)"
                      className="px-3 py-2 font-mono-num border border-slate-300 rounded-lg"
                    />
                  </>
                )}
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Internal remarks"
                  className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            )}
          </div>
        </div>

        {/* Invoice Totals Summary Box */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2.5 text-sm">
            <h3 className="text-sm font-bold text-slate-900 pb-2 border-b border-slate-100">Invoice Tax Summary</h3>
            <div className="flex justify-between text-slate-600">
              <span>Items Subtotal</span>
              <span className="font-mono-num">₹{formatINR(totals.itemsSubtotal, 2)}</span>
            </div>
            {totals.totalDiscount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Total Discount</span>
                <span className="font-mono-num">- ₹{formatINR(totals.totalDiscount, 2)}</span>
              </div>
            )}
            <div className="flex justify-between font-medium text-slate-800">
              <span>Taxable Value</span>
              <span className="font-mono-num">₹{formatINR(totals.taxableTotal, 2)}</span>
            </div>

            {taxDecision.isInterState ? (
              <div className="flex justify-between text-slate-700">
                <span>IGST Total</span>
                <span className="font-mono-num">₹{formatINR(totals.igstTotal, 2)}</span>
              </div>
            ) : (
              <>
                <div className="flex justify-between text-slate-700">
                  <span>CGST Total</span>
                  <span className="font-mono-num">₹{formatINR(totals.cgstTotal, 2)}</span>
                </div>
                <div className="flex justify-between text-slate-700">
                  <span>SGST Total</span>
                  <span className="font-mono-num">₹{formatINR(totals.sgstTotal, 2)}</span>
                </div>
              </>
            )}

            {totals.cessTotal > 0 && (
              <div className="flex justify-between text-slate-700">
                <span>Cess Total</span>
                <span className="font-mono-num">₹{formatINR(totals.cessTotal, 2)}</span>
              </div>
            )}

            <div className="flex justify-between text-slate-500 text-xs">
              <span>Round Off</span>
              <span className="font-mono-num">
                {totals.roundOff >= 0 ? '+' : ''}
                {totals.roundOff.toFixed(2)}
              </span>
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-between items-baseline">
              <span className="text-base font-bold text-slate-900">Grand Total</span>
              <span className="text-2xl font-extrabold text-[#0F294A] font-mono-num">
                ₹{formatINR(totals.grandTotal, 2)}
              </span>
            </div>

            <div className="text-xs font-medium text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
              {amountToIndianWords(totals.grandTotal)}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-[#0F294A] text-white text-sm font-semibold hover:bg-[#163A66] disabled:opacity-60 transition-colors cursor-pointer min-h-[48px]"
          >
            {saving ? (
              <span>Saving Invoice...</span>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>{editingInvoice ? 'Update Invoice & View PDF' : 'Save Tax Invoice & View PDF'}</span>
                <CheckCircle2 className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>
    </form>

    <InvoiceImportModal
      open={showImportModal}
      defaultTargetType="sales"
      allowSwitchTarget={false}
      onClose={() => setShowImportModal(false)}
      onImport={(data) => {
        applyExtractedData(data);
        setShowImportModal(false);
      }}
    />
    </>
  );
};
