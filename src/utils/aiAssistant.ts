import * as XLSX from 'xlsx';

export interface AiHsnLookupResult {
  hsnCode: string;
  isService: boolean;
  suggestedGstRate: number;
  suggestedUnit: string;
  officialDescription: string;
  confidenceNote: string;
}

export interface AiValidationIssue {
  field: string;
  severity: 'error' | 'warning' | 'suggestion';
  currentValue: string;
  suggestedValue: string;
  reason: string;
  autoFixable: boolean;
}

export interface AiLineCorrection {
  index: number;
  hsnCode?: string;
  gstRate?: number;
  unit?: string;
  description?: string;
}

export interface AiValidationResult {
  isValid: boolean;
  summary: string;
  issues: AiValidationIssue[];
  correctedFields: {
    gstin?: string;
    pan?: string;
    stateCode?: string;
    placeOfSupplyCode?: string;
    customerType?: string;
    vehicleNo?: string;
    mobile?: string;
    email?: string;
    hsnCode?: string;
    gstRate?: number;
    unit?: string;
    description?: string;
    lineCorrections?: AiLineCorrection[];
  };
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('You are offline. AI HSN lookup and validation require an internet connection.');
  }

  let lastResponse: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    });
    lastResponse = response;
    const contentType = (response.headers.get('content-type') || '').toLowerCase();

    if (contentType.includes('application/json')) {
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || typeof data !== 'object') {
        throw new Error((data as { error?: string } | null)?.error || `AI request failed (${response.status})`);
      }
      return data as T;
    }

    // If proxy returned an HTML warmup or cookie-check page, pause briefly and retry once
    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 1200));
      continue;
    }

    const bodySnippet = await response.text().catch(() => '');
    if (response.url.includes('cookie_check') || response.url.includes('auth-bridge') || bodySnippet.includes('cookie_check')) {
      throw new Error('Session cookie check interrupted the AI request. Please refresh the page and retry.');
    }
    if (bodySnippet.toLowerCase().includes('warmup') || bodySnippet.toLowerCase().includes('starting')) {
      throw new Error('Server was waking up or temporarily busy. Please click retry.');
    }
    throw new Error(`AI server returned an unexpected response (${response.status}). Please retry.`);
  }

  throw new Error(`AI server returned an unexpected response (${lastResponse?.status || 500}). Please retry.`);
}

export function fetchHsnWithAi(params: {
  itemName: string;
  description?: string;
  currentHsn?: string;
  currentGstRate?: number;
}): Promise<AiHsnLookupResult> {
  return postJson<AiHsnLookupResult>('/api/ai/hsn-lookup', params);
}

export interface AiGstinLookupResult {
  gstin: string;
  checksumValid: boolean;
  checksumMessage: string;
  pan: string;
  stateCode: string;
  stateName: string;
  entityCategory: string;
  registrationCount: string;
  foundPublicRecord: boolean;
  legalName: string;
  tradeName: string;
  address: string;
  status: string;
  taxpayerType: string;
  registrationDate: string;
  note: string;
  sources: Array<{ url: string; title: string }>;
}

export async function validateAndCorrectWithAi(
  mode: 'invoice' | 'customer' | 'product',
  payload: Record<string, unknown>
): Promise<AiValidationResult> {
  const res = await postJson<Partial<AiValidationResult>>('/api/ai/validate-correct', { mode, payload });
  return {
    isValid: Boolean(res.isValid),
    summary: res.summary || 'AI check completed.',
    issues: Array.isArray(res.issues) ? res.issues : [],
    correctedFields: res.correctedFields && typeof res.correctedFields === 'object' ? res.correctedFields : {},
  };
}

export async function fetchGstinDetails(gstin: string): Promise<AiGstinLookupResult> {
  const res = await postJson<Partial<AiGstinLookupResult>>('/api/ai/gstin-lookup', { gstin });
  return {
    gstin: res.gstin || gstin.trim().toUpperCase(),
    checksumValid: Boolean(res.checksumValid),
    checksumMessage: res.checksumMessage || '',
    pan: res.pan || '',
    stateCode: res.stateCode || '',
    stateName: res.stateName || '',
    entityCategory: res.entityCategory || '',
    registrationCount: res.registrationCount || '',
    foundPublicRecord: Boolean(res.foundPublicRecord),
    legalName: res.legalName || '',
    tradeName: res.tradeName || '',
    address: res.address || '',
    status: res.status || 'Unknown',
    taxpayerType: res.taxpayerType || 'Unknown',
    registrationDate: res.registrationDate || '',
    note: res.note || '',
    sources: Array.isArray(res.sources) ? res.sources : [],
  };
}

export interface ExtractedPartyInfo {
  name: string;
  gstin: string;
  pan: string;
  address: string;
  mobile: string;
  stateCode: string;
}

export interface ExtractedLineItem {
  description: string;
  hsnCode: string;
  qty: number;
  unit: string;
  price: number;
  discountPercent: number;
  gstRate: number;
  cessRate: number;
  supplyCategory: string;
}

export interface ExtractedInvoiceData {
  invoiceNo: string;
  invoiceDate: string;
  invoiceTime?: string;
  vehicleNo?: string;
  poNumber?: string;
  poDate?: string;
  madeBy?: string;
  reverseCharge: 'Y' | 'N' | string;
  placeOfSupplyCode: string;
  customerType: string;
  seller: ExtractedPartyInfo;
  billedTo: ExtractedPartyInfo;
  shippedTo: ExtractedPartyInfo;
  items: ExtractedLineItem[];
  irn?: string;
  ackNo?: string;
  ackDate?: string;
  ewayBillNo?: string;
  grandTotal: number;
  extractionNotes: string;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

async function compressLargeImageToBase64(file: File): Promise<{ base64Data: string; mimeType: string } | null> {
  // Compress huge mobile camera photos (> 3MB) so extraction stays fast and under payload limits
  if (!file.type.startsWith('image/') || file.size <= 3 * 1024 * 1024) return null;
  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const maxDim = 2000;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        URL.revokeObjectURL(objectUrl);
        resolve({ base64Data: dataUrl.split(',')[1] || '', mimeType: 'image/jpeg' });
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(null);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

function normalizeExtractedInvoice(res: Partial<ExtractedInvoiceData>): ExtractedInvoiceData {
  const emptyParty: ExtractedPartyInfo = { name: '', gstin: '', pan: '', address: '', mobile: '', stateCode: '' };
  return {
    invoiceNo: res.invoiceNo || '',
    invoiceDate: res.invoiceDate || '',
    invoiceTime: res.invoiceTime || '',
    vehicleNo: res.vehicleNo || '',
    poNumber: res.poNumber || '',
    poDate: res.poDate || '',
    madeBy: res.madeBy || '',
    reverseCharge: res.reverseCharge === 'Y' ? 'Y' : 'N',
    placeOfSupplyCode: res.placeOfSupplyCode || '',
    customerType: res.customerType || 'Registered',
    seller: { ...emptyParty, ...(res.seller || {}) },
    billedTo: { ...emptyParty, ...(res.billedTo || {}) },
    shippedTo: { ...emptyParty, ...(res.shippedTo || {}) },
    items: Array.isArray(res.items) ? res.items : [],
    irn: res.irn || '',
    ackNo: res.ackNo || '',
    ackDate: res.ackDate || '',
    ewayBillNo: res.ewayBillNo || '',
    grandTotal: Number(res.grandTotal) || 0,
    extractionNotes: res.extractionNotes || 'Invoice data extracted successfully.',
  };
}

export async function extractInvoiceFromFile(
  file: File,
  targetType: 'sales' | 'purchase'
): Promise<ExtractedInvoiceData> {
  const lower = file.name.toLowerCase();
  const mime = (file.type || '').toLowerCase();

  // 1. Spreadsheets (.xlsx, .xls, .ods) -> convert to CSV text via SheetJS
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.ods') || mime.includes('spreadsheet') || mime.includes('excel')) {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const sheetsText = wb.SheetNames.map((name) => `--- Sheet: ${name} ---\n${XLSX.utils.sheet_to_csv(wb.Sheets[name])}`).join('\n\n');
    const res = await postJson<Partial<ExtractedInvoiceData>>('/api/ai/extract-invoice', {
      targetType,
      fileName: file.name,
      mimeType: 'text/csv',
      textContent: sheetsText,
    });
    return normalizeExtractedInvoice(res);
  }

  // 2. Text-based readable formats (.csv, .txt, .json, .xml, .html, .md)
  if (
    lower.endsWith('.csv') ||
    lower.endsWith('.txt') ||
    lower.endsWith('.json') ||
    lower.endsWith('.xml') ||
    lower.endsWith('.html') ||
    lower.endsWith('.htm') ||
    lower.endsWith('.md') ||
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml'
  ) {
    const textContent = await file.text();
    const res = await postJson<Partial<ExtractedInvoiceData>>('/api/ai/extract-invoice', {
      targetType,
      fileName: file.name,
      mimeType: mime || 'text/plain',
      textContent,
    });
    return normalizeExtractedInvoice(res);
  }

  // 3. PDF & Image files (JPG, PNG, WEBP, GIF, HEIC, BMP/other image types)
  const inferredMime =
    mime ||
    (lower.endsWith('.pdf')
      ? 'application/pdf'
      : lower.endsWith('.png')
      ? 'image/png'
      : lower.endsWith('.webp')
      ? 'image/webp'
      : lower.endsWith('.heic')
      ? 'image/heic'
      : 'image/jpeg');

  if (file.size > 14 * 1024 * 1024 && !inferredMime.startsWith('image/')) {
    throw new Error('PDF file exceeds 14 MB limit. Please upload a smaller or split PDF.');
  }

  const compressed = await compressLargeImageToBase64(file);
  const payload = compressed || {
    base64Data: await readFileAsBase64(file),
    mimeType: inferredMime,
  };

  const res = await postJson<Partial<ExtractedInvoiceData>>('/api/ai/extract-invoice', {
    targetType,
    fileName: file.name,
    mimeType: payload.mimeType,
    base64Data: payload.base64Data,
  });
  return normalizeExtractedInvoice(res);
}
