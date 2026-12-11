import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Please set it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: (modelName: string) => Promise<T>, retries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const model = attempt === retries ? FALLBACK_MODEL : PRIMARY_MODEL;
    try {
      return await fn(model);
    } catch (err: unknown) {
      lastError = err;
      const status = Number((err as { status?: number })?.status);
      const rawMsg = err instanceof Error ? err.message : '';
      const isTransient =
        status === 429 ||
        status === 503 ||
        status === 500 ||
        status === 504 ||
        rawMsg.includes('UNAVAILABLE') ||
        rawMsg.includes('high demand');
      if (!isTransient || attempt === retries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
    }
  }
  throw lastError;
}

function formatAiError(err: unknown): { status: number; message: string } {
  const upstreamStatus = Number((err as { status?: number })?.status) || 500;
  const rawMessage = err instanceof Error ? err.message : 'AI service request failed.';

  // Never forward 403 / 502 / 503 / 504 directly because reverse proxies may intercept
  // those codes and replace JSON bodies with HTML error/warmup pages.
  if (
    rawMessage.includes('GEMINI_API_KEY') ||
    upstreamStatus === 403 ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    upstreamStatus === 400
  ) {
    return {
      status: upstreamStatus === 400 ? 400 : 500,
      message: `${rawMessage} Check your API key in Settings > Secrets.`,
    };
  }
  if (upstreamStatus === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'AI rate limit reached. Please wait a few seconds and try again.',
    };
  }
  if (upstreamStatus === 503 || upstreamStatus === 502 || upstreamStatus === 504 || rawMessage.includes('UNAVAILABLE')) {
    return {
      status: 500,
      message: 'AI service is temporarily experiencing high demand. Please retry in a few seconds.',
    };
  }
  return { status: upstreamStatus >= 400 && upstreamStatus < 500 ? upstreamStatus : 500, message: rawMessage };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // AI Endpoint 1: Fetch Indian GST HSN / SAC code & applicable slab
  app.post('/api/ai/hsn-lookup', async (req, res) => {
    try {
      const { itemName, description, currentHsn, currentGstRate } = req.body || {};
      const cleanName = typeof itemName === 'string' ? itemName.trim() : '';
      const cleanDesc = typeof description === 'string' ? description.trim() : '';

      if (!cleanName && !cleanDesc) {
        res.status(400).json({ error: 'Please enter a product or service name/description first.' });
        return;
      }

      const ai = getAiClient();
      const prompt = [
        `Classify the following Indian business item/service under the official Indian GST HSN (goods, Chapters 01-98) or SAC (services, Chapter 99) tariff.`,
        `Item Name: ${cleanName || '(not provided)'}`,
        cleanDesc ? `Additional Description: ${cleanDesc}` : '',
        currentHsn ? `Current Entered HSN/SAC: ${String(currentHsn)}` : '',
        currentGstRate !== undefined ? `Current Entered GST Rate: ${String(currentGstRate)}%` : '',
        `Return the most accurate 4-to-8 digit numeric HSN or 6-digit SAC code, the standard Indian GST slab (0, 5, 12, 18, or 28), recommended unit (e.g. Pcs., Nos., Box, Kg., Mtr., Ltr., Set, Roll, Service), concise tariff title, and brief justification.`,
      ]
        .filter(Boolean)
        .join('\n');

      const response = await withRetry((modelName) =>
        ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            systemInstruction:
              'You are an Indian GST Tariff & HSN/SAC classification specialist. Output only valid JSON matching the schema. Always use digits only for hsnCode (4, 6, or 8 digits; SAC starts with 99). gstRate must be one of 0, 5, 12, 18, 28.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                hsnCode: { type: Type.STRING, description: 'Numeric 4, 6, or 8 digit HSN or 6 digit SAC code' },
                isService: { type: Type.BOOLEAN, description: 'True if SAC service code (starts with 99), false if goods HSN' },
                suggestedGstRate: { type: Type.NUMBER, description: 'Applicable GST slab: 0, 5, 12, 18, or 28' },
                suggestedUnit: { type: Type.STRING, description: 'Standard UQC-friendly unit like Pcs., Nos., Box, Kg., Mtr., Set, Service' },
                officialDescription: { type: Type.STRING, description: 'Concise official HSN/SAC tariff description' },
                confidenceNote: { type: Type.STRING, description: 'Short explanation of the classification and GST rate' },
              },
              required: ['hsnCode', 'isService', 'suggestedGstRate', 'suggestedUnit', 'officialDescription', 'confidenceNote'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // AI Endpoint 2: Audit & correct wrong data across Invoice, Customer, or Product records
  app.post('/api/ai/validate-correct', async (req, res) => {
    try {
      const { mode, payload } = req.body || {};
      if (!mode || !['invoice', 'customer', 'product'].includes(mode) || !payload || typeof payload !== 'object') {
        res.status(400).json({ error: 'Invalid validation request payload.' });
        return;
      }

      const ai = getAiClient();
      const prompt = [
        `Audit this Indian GST ${mode.toUpperCase()} record for incorrect data, formatting mistakes, GST rule inconsistencies, or wrong HSN/SAC codes.`,
        `Data JSON:\n${JSON.stringify(payload, null, 2)}`,
        `Check carefully for:`,
        mode === 'invoice'
          ? [
              `- GSTIN format (15 chars: 2-digit state + 10-char PAN + 1 entity + Z + checksum) & whether Billed-To PAN matches characters 3..12 of GSTIN.`,
              `- Whether Billed-To stateCode matches first 2 digits of Billed-To GSTIN.`,
              `- CustomerType consistency: Registered/SEZ must have valid GSTIN; Unregistered cannot have a GSTIN; Export should use Place of Supply 96.`,
              `- Dates: PO date should generally not be after Invoice Date; invalid or blank dates.`,
              `- Vehicle number formatting (Indian RTO format without spaces e.g. HR55AT8841).`,
              `- Each line item: check if HSN/SAC code matches item description, verify 4/6/8 digits only, verify GST rate slab (0, 5, 12, 18, 28), check qty/price > 0.`,
              `- Only propose correctedFields / lineCorrections when you have a clear, high-confidence fix.`,
            ].join('\n')
          : mode === 'customer'
          ? [
              `- GSTIN 15-char validity & embedded PAN (chars 3..12) vs pan field.`,
              `- First 2 digits of GSTIN vs stateCode & placeOfSupplyCode.`,
              `- CustomerType consistency (Registered/SEZ/Composition require GSTIN; Export uses stateCode 96).`,
              `- Mobile number formatting (10-digit Indian mobile without +91 spaces), email typos (e.g. .con -> .com, gamil -> gmail), PAN uppercase 10-char format.`,
            ].join('\n')
          : [
              `- HSN/SAC code accuracy for the given product name & description (digits only, 4-8 digits).`,
              `- GST rate slab accuracy (0, 5, 12, 18, 28) for that product under Indian GST.`,
              `- Purchase price > Sales price margin alert, negative prices/stock, or unsuitable unit.`,
            ].join('\n'),
      ].join('\n\n');

      const response = await withRetry((modelName) =>
        ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            systemInstruction:
              'You are an expert Indian Chartered Accountant & GST Compliance Auditor. Inspect user-entered data for errors, typos, mismatched GSTIN/PAN/State codes, wrong HSN/SAC codes, or wrong GST slabs. Return strict JSON matching the schema. Keep suggestedValue concise and exact so it can be auto-applied directly to form inputs. Never invent fake GSTINs or IRNs — only fix clear typos, extract PAN/State from an existing valid GSTIN, fix formatting, or suggest accurate HSN/SAC/GST slabs.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                isValid: { type: Type.BOOLEAN, description: 'True if no errors or warnings requiring correction were found' },
                summary: { type: Type.STRING, description: 'One concise plain-English summary of findings' },
                issues: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      field: { type: Type.STRING },
                      severity: { type: Type.STRING, description: 'error, warning, or suggestion' },
                      currentValue: { type: Type.STRING },
                      suggestedValue: { type: Type.STRING },
                      reason: { type: Type.STRING },
                      autoFixable: { type: Type.BOOLEAN },
                    },
                    required: ['field', 'severity', 'currentValue', 'suggestedValue', 'reason', 'autoFixable'],
                  },
                },
                correctedFields: {
                  type: Type.OBJECT,
                  properties: {
                    gstin: { type: Type.STRING },
                    pan: { type: Type.STRING },
                    stateCode: { type: Type.STRING },
                    placeOfSupplyCode: { type: Type.STRING },
                    customerType: { type: Type.STRING },
                    vehicleNo: { type: Type.STRING },
                    mobile: { type: Type.STRING },
                    email: { type: Type.STRING },
                    hsnCode: { type: Type.STRING },
                    gstRate: { type: Type.NUMBER },
                    unit: { type: Type.STRING },
                    description: { type: Type.STRING },
                    lineCorrections: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          index: { type: Type.INTEGER, description: '0-based line item index' },
                          hsnCode: { type: Type.STRING },
                          gstRate: { type: Type.NUMBER },
                          unit: { type: Type.STRING },
                          description: { type: Type.STRING },
                        },
                        required: ['index'],
                      },
                    },
                  },
                },
              },
              required: ['isValid', 'summary', 'issues', 'correctedFields'],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        isValid: Boolean(parsed?.isValid),
        summary: typeof parsed?.summary === 'string' && parsed.summary.trim()
          ? parsed.summary
          : 'AI audit completed.',
        issues: Array.isArray(parsed?.issues) ? parsed.issues : [],
        correctedFields:
          parsed?.correctedFields && typeof parsed.correctedFields === 'object'
            ? {
                ...parsed.correctedFields,
                lineCorrections: Array.isArray(parsed.correctedFields.lineCorrections)
                  ? parsed.correctedFields.lineCorrections
                  : [],
              }
            : {},
      });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // AI Endpoint 3: Decode & fetch public GSTIN taxpayer details via Google Search grounding
  const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const STATE_CODE_MAP: Record<string, string> = {
    '01': 'Jammu & Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
    '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan',
    '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh',
    '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura',
    '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand',
    '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
    '26': 'Dadra & Nagar Haveli and Daman & Diu', '27': 'Maharashtra', '29': 'Karnataka',
    '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu',
    '34': 'Puducherry', '35': 'Andaman & Nicobar Islands', '36': 'Telangana',
    '37': 'Andhra Pradesh', '38': 'Ladakh', '97': 'Other Territory',
  };
  const PAN_ENTITY_MAP: Record<string, string> = {
    P: 'Individual / Proprietorship',
    C: 'Private / Public Company',
    F: 'Partnership Firm / LLP',
    H: 'Hindu Undivided Family (HUF)',
    A: 'Association of Persons (AOP)',
    B: 'Body of Individuals (BOI)',
    T: 'Trust',
    G: 'Government Body',
    L: 'Local Authority',
    J: 'Artificial Juridical Person',
  };

  app.post('/api/ai/gstin-lookup', async (req, res) => {
    try {
      const clean = typeof req.body?.gstin === 'string' ? req.body.gstin.trim().toUpperCase() : '';
      const regex = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
      if (!regex.test(clean)) {
        res.status(400).json({ error: 'Invalid GSTIN format. Must be 15 characters (e.g. 06AAECS4363H1ZC).' });
        return;
      }

      // Modulo-36 checksum validation
      let factor = 2;
      let sum = 0;
      for (let i = 13; i >= 0; i--) {
        const cp = GSTIN_CHARS.indexOf(clean[i]);
        const addend = factor * cp;
        factor = factor === 2 ? 1 : 2;
        sum += Math.floor(addend / 36) + (addend % 36);
      }
      const expectedCheck = GSTIN_CHARS[(36 - (sum % 36)) % 36];
      const checksumValid = clean[14] === expectedCheck;

      const stateCode = clean.slice(0, 2);
      const stateName = STATE_CODE_MAP[stateCode] || `State (${stateCode})`;
      const pan = clean.slice(2, 12);
      const entityCategory = PAN_ENTITY_MAP[pan[3]] || 'Registered Taxpayer';
      const registrationCount = clean[12];

      const ai = getAiClient();
      const prompt = [
        `Look up publicly indexed Indian GST taxpayer registration details for the exact GSTIN: "${clean}".`,
        `Search public Indian GST directories and company registries for "${clean}".`,
        `Return ONLY a valid JSON object (no markdown fences, no extra text) with these keys:`,
        `{`,
        `  "foundPublicRecord": boolean,`,
        `  "legalName": string (exact legal name from search results, or "" if not found),`,
        `  "tradeName": string (trade/business name from search results, or "" if not found),`,
        `  "address": string (registered principal place of business address from search results, or "" if not found),`,
        `  "status": string ("Active" | "Cancelled" | "Suspended" | "Unknown"),`,
        `  "taxpayerType": string ("Regular" | "Composition" | "SEZ" | "Unknown"),`,
        `  "registrationDate": string (DD-MM-YYYY or "" if not found),`,
        `  "note": string (brief factual summary of what was found or whether public web records had no match)`,
        `}`,
        `CRITICAL RULE: Only populate legalName, tradeName, address, status, taxpayerType, or registrationDate when explicitly observed in search results for "${clean}". Never guess or invent taxpayer details.`,
      ].join('\n');

      const response = await withRetry((modelName) =>
        ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        })
      );

      const rawText = (response.text ?? '{}').trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      let webData: Record<string, unknown> = {};
      if (jsonMatch) {
        try {
          webData = JSON.parse(jsonMatch[0]);
        } catch {
          webData = {};
        }
      }

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources = chunks
        .map((c) => c.web)
        .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
        .slice(0, 5)
        .map((w) => ({ url: w.uri, title: w.title || w.uri }));

      res.json({
        gstin: clean,
        checksumValid,
        checksumMessage: checksumValid
          ? 'Valid 15-character GSTIN & Modulo-36 checksum verified'
          : `Checksum mismatch (expected ${expectedCheck}, got ${clean[14]})`,
        pan,
        stateCode,
        stateName,
        entityCategory,
        registrationCount,
        foundPublicRecord: Boolean(webData.foundPublicRecord && (webData.legalName || webData.tradeName)),
        legalName: typeof webData.legalName === 'string' ? webData.legalName.trim() : '',
        tradeName: typeof webData.tradeName === 'string' ? webData.tradeName.trim() : '',
        address: typeof webData.address === 'string' ? webData.address.trim() : '',
        status: typeof webData.status === 'string' ? webData.status.trim() : 'Unknown',
        taxpayerType: typeof webData.taxpayerType === 'string' ? webData.taxpayerType.trim() : 'Unknown',
        registrationDate: typeof webData.registrationDate === 'string' ? webData.registrationDate.trim() : '',
        note:
          typeof webData.note === 'string' && webData.note.trim()
            ? webData.note.trim()
            : 'Decoded State, PAN & Entity Type from GSTIN. Public web search returned no indexed taxpayer address.',
        sources,
      });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // AI Endpoint 4: Extract structured GST Tax Invoice / Purchase Bill data from PDF, JPG/PNG/WEBP, or Text/Spreadsheet content
  const ALLOWED_MULTIMODAL_MIMES = new Set([
    'application/pdf',
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/gif',
    'image/heic',
    'image/heif',
  ]);

  app.post('/api/ai/extract-invoice', async (req, res) => {
    try {
      const { targetType, fileName, mimeType, base64Data, textContent } = req.body || {};
      const cleanMime = typeof mimeType === 'string' ? mimeType.toLowerCase().trim() : '';
      const hasBinary = typeof base64Data === 'string' && base64Data.length > 0;
      const hasText = typeof textContent === 'string' && textContent.trim().length > 0;

      if (!hasBinary && !hasText) {
        res.status(400).json({ error: 'Uploaded file appears empty or unreadable.' });
        return;
      }

      const normalizedMime = cleanMime === 'image/jpg' ? 'image/jpeg' : cleanMime;
      if (hasBinary && !ALLOWED_MULTIMODAL_MIMES.has(normalizedMime)) {
        res.status(400).json({
          error: `Unsupported binary file type (${cleanMime || 'unknown'}). Upload PDF, JPG, PNG, WEBP, Excel (.xlsx/.xls), CSV, TXT, XML, or JSON.`,
        });
        return;
      }

      const ai = getAiClient();
      const instructions = [
        `Extract all Indian GST invoice fields from the uploaded ${targetType === 'purchase' ? 'supplier purchase bill' : 'tax invoice'} (${typeof fileName === 'string' ? fileName : 'document'}).`,
        `Rules:`,
        `- Convert dates to YYYY-MM-DD format (for example "08-12-2026" or "05.12.2026" -> "2026-12-08" / "2026-12-05").`,
        `- Extract 2-digit Indian GST state codes (e.g. Haryana -> "06", Delhi -> "07", Maharashtra -> "27", Uttar Pradesh -> "09", Export -> "96").`,
        `- Extract seller (supplier/issuer at top of bill), billedTo (buyer), and shippedTo (consignee, or copy billedTo if identical).`,
        `- Extract every line item with description, numeric HSN/SAC code, numeric qty, unit (Pcs., Nos, Box, Kg, Mtr, Set, etc.), unit price (before tax), discountPercent (0 if not shown), total gstRate (e.g. if CGST 9% + SGST 9% -> gstRate is 18; if IGST 18% -> gstRate is 18), cessRate (0 if none), and supplyCategory ("Taxable", "Nil Rated", "Exempt", or "Non-GST").`,
        `- IMPORTANT: If the invoice shows tax-inclusive line totals and price per unit before tax, verify price * qty matches taxable value; if only rate after discount is shown, put that in price and discountPercent: 0.`,
        `- Only populate irn, ackNo, ackDate, or ewayBillNo if literally printed on the document; otherwise return "".`,
        `- For customerType, return one of: "Registered", "Unregistered", "Composition", "SEZ", "Export".`,
      ].join('\n');

      const contents = hasBinary
        ? {
            parts: [
              {
                inlineData: {
                  mimeType: normalizedMime,
                  data: base64Data,
                },
              },
              { text: instructions },
            ],
          }
        : `${instructions}\n\nDocument Text / Tabular Content:\n${String(textContent).slice(0, 50000)}`;

      const partySchema = {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          gstin: { type: Type.STRING },
          pan: { type: Type.STRING },
          address: { type: Type.STRING },
          mobile: { type: Type.STRING },
          stateCode: { type: Type.STRING },
        },
        required: ['name', 'gstin', 'pan', 'address', 'mobile', 'stateCode'],
      };

      const response = await withRetry((modelName) =>
        ai.models.generateContent({
          model: modelName,
          contents,
          config: {
            systemInstruction:
              'You are a precision OCR & Indian GST Invoice Data Extractor. Extract exact numbers, GSTINs, HSN/SAC codes, dates, and line items accurately from PDFs, scanned photos, or spreadsheets. Never invent identifiers that are not present.',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                invoiceNo: { type: Type.STRING },
                invoiceDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
                invoiceTime: { type: Type.STRING },
                vehicleNo: { type: Type.STRING },
                poNumber: { type: Type.STRING },
                poDate: { type: Type.STRING, description: 'YYYY-MM-DD or empty' },
                madeBy: { type: Type.STRING },
                reverseCharge: { type: Type.STRING, description: 'Y or N' },
                placeOfSupplyCode: { type: Type.STRING, description: '2-digit state code' },
                customerType: { type: Type.STRING, description: 'Registered, Unregistered, Composition, SEZ, or Export' },
                seller: partySchema,
                billedTo: partySchema,
                shippedTo: partySchema,
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      description: { type: Type.STRING },
                      hsnCode: { type: Type.STRING },
                      qty: { type: Type.NUMBER },
                      unit: { type: Type.STRING },
                      price: { type: Type.NUMBER },
                      discountPercent: { type: Type.NUMBER },
                      gstRate: { type: Type.NUMBER },
                      cessRate: { type: Type.NUMBER },
                      supplyCategory: { type: Type.STRING, description: 'Taxable, Nil Rated, Exempt, or Non-GST' },
                    },
                    required: ['description', 'hsnCode', 'qty', 'unit', 'price', 'discountPercent', 'gstRate', 'cessRate', 'supplyCategory'],
                  },
                },
                irn: { type: Type.STRING },
                ackNo: { type: Type.STRING },
                ackDate: { type: Type.STRING },
                ewayBillNo: { type: Type.STRING },
                grandTotal: { type: Type.NUMBER },
                extractionNotes: { type: Type.STRING },
              },
              required: [
                'invoiceNo',
                'invoiceDate',
                'reverseCharge',
                'placeOfSupplyCode',
                'customerType',
                'seller',
                'billedTo',
                'shippedTo',
                'items',
                'grandTotal',
                'extractionNotes',
              ],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const emptyParty = { name: '', gstin: '', pan: '', address: '', mobile: '', stateCode: '' };
      res.json({
        invoiceNo: typeof parsed?.invoiceNo === 'string' ? parsed.invoiceNo : '',
        invoiceDate: typeof parsed?.invoiceDate === 'string' ? parsed.invoiceDate : '',
        invoiceTime: typeof parsed?.invoiceTime === 'string' ? parsed.invoiceTime : '',
        vehicleNo: typeof parsed?.vehicleNo === 'string' ? parsed.vehicleNo : '',
        poNumber: typeof parsed?.poNumber === 'string' ? parsed.poNumber : '',
        poDate: typeof parsed?.poDate === 'string' ? parsed.poDate : '',
        madeBy: typeof parsed?.madeBy === 'string' ? parsed.madeBy : '',
        reverseCharge: parsed?.reverseCharge === 'Y' ? 'Y' : 'N',
        placeOfSupplyCode: typeof parsed?.placeOfSupplyCode === 'string' ? parsed.placeOfSupplyCode : '',
        customerType: typeof parsed?.customerType === 'string' ? parsed.customerType : 'Registered',
        seller: { ...emptyParty, ...(parsed?.seller && typeof parsed.seller === 'object' ? parsed.seller : {}) },
        billedTo: { ...emptyParty, ...(parsed?.billedTo && typeof parsed.billedTo === 'object' ? parsed.billedTo : {}) },
        shippedTo: { ...emptyParty, ...(parsed?.shippedTo && typeof parsed.shippedTo === 'object' ? parsed.shippedTo : {}) },
        items: Array.isArray(parsed?.items) ? parsed.items : [],
        irn: typeof parsed?.irn === 'string' ? parsed.irn : '',
        ackNo: typeof parsed?.ackNo === 'string' ? parsed.ackNo : '',
        ackDate: typeof parsed?.ackDate === 'string' ? parsed.ackDate : '',
        ewayBillNo: typeof parsed?.ewayBillNo === 'string' ? parsed.ewayBillNo : '',
        grandTotal: Number(parsed?.grandTotal) || 0,
        extractionNotes:
          typeof parsed?.extractionNotes === 'string' && parsed.extractionNotes.trim()
            ? parsed.extractionNotes
            : 'Invoice data extracted successfully.',
      });
    } catch (err) {
      const formatted = formatAiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Never let unmatched /api routes fall through to SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });

    // Vite 8 injects /@vite/client and unconditionally attempts a WebSocket connection on port 24678
    // even when hmr is false. Strip transport.connect(...) so container/iframe previews have zero WS errors
    // while keeping createHotContext/updateStyle/removeStyle/ErrorOverlay intact.
    app.get('/@vite/client', (req, res, next) => {
      delete req.headers['if-none-match'];
      delete req.headers['if-modified-since'];
      delete req.headers['accept-encoding'];
      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);
      const chunks: Buffer[] = [];

      res.write = ((chunk: unknown, encoding?: unknown, cb?: unknown) => {
        if (chunk) {
          chunks.push(
            Buffer.isBuffer(chunk)
              ? chunk
              : Buffer.from(String(chunk), typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8')
          );
        }
        if (typeof encoding === 'function') (encoding as () => void)();
        else if (typeof cb === 'function') (cb as () => void)();
        return true;
      }) as typeof res.write;

      res.end = ((chunk?: unknown, encoding?: unknown, cb?: unknown) => {
        if (chunk) {
          chunks.push(
            Buffer.isBuffer(chunk)
              ? chunk
              : Buffer.from(String(chunk), typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8')
          );
        }
        let body = Buffer.concat(chunks).toString('utf8');
        if (body.includes('transport.connect(createHMRHandler(handleMessage))')) {
          body = body.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            'transport.send = async () => {}; transport.invoke = async () => {};'
          );
          res.removeHeader('Content-Length');
          res.removeHeader('ETag');
          res.setHeader('Cache-Control', 'no-store');
        }
        res.write = origWrite;
        res.end = origEnd;
        return origEnd(body, 'utf8', typeof encoding === 'function' ? (encoding as () => void) : (cb as (() => void) | undefined));
      }) as typeof res.end;

      next();
    });

    app.use(vite.middlewares);

    // Ensure client-side SPA routes fallback to index.html in dev mode
    app.use('*', async (req, res, next) => {
      const url = req.originalUrl;
      if (url.startsWith('/api') || url.startsWith('/@') || url.includes('.')) {
        return next();
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        let html = fs.readFileSync(indexPath, 'utf-8');
        html = await vite.transformIndexHtml(url, html);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        next(e);
      }
    });
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`GST Tax Invoice server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
