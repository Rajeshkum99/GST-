import { IDBPDatabase, openDB } from 'idb';
import {
  AppSettings,
  CompanyProfile,
  CreditDebitNote,
  Customer,
  EWayBillRecord,
  GSTReturnLog,
  Invoice,
  InvoiceItem,
  InvoiceWithItems,
  PaymentRecord,
  Product,
  PurchaseBill,
} from '../types/gst';

const DB_NAME = 'ak_enterprises_gst_db';
const DB_VERSION = 2;

export type StoreName =
  | 'company'
  | 'customers'
  | 'products'
  | 'invoices'
  | 'invoiceItems'
  | 'creditNotes'
  | 'debitNotes'
  | 'purchases'
  | 'payments'
  | 'gstReturns'
  | 'ewayBills'
  | 'settings';

let dbPromise: Promise<IDBPDatabase> | null = null;

export function getDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('company')) {
          db.createObjectStore('company', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('customers')) {
          const store = db.createObjectStore('customers', { keyPath: 'id' });
          store.createIndex('name', 'name');
          store.createIndex('gstin', 'gstin');
        }
        if (!db.objectStoreNames.contains('products')) {
          const store = db.createObjectStore('products', { keyPath: 'id' });
          store.createIndex('hsnCode', 'hsnCode');
        }
        if (!db.objectStoreNames.contains('invoices')) {
          const store = db.createObjectStore('invoices', { keyPath: 'id' });
          store.createIndex('invoiceNo', 'invoiceNo', { unique: true });
          store.createIndex('financialYear', 'financialYear');
          store.createIndex('invoiceDate', 'invoiceDate');
          store.createIndex('customerId', 'customerId');
        }
        if (!db.objectStoreNames.contains('invoiceItems')) {
          const store = db.createObjectStore('invoiceItems', { keyPath: 'id' });
          store.createIndex('invoiceId', 'invoiceId');
        }
        if (!db.objectStoreNames.contains('creditNotes')) {
          const store = db.createObjectStore('creditNotes', { keyPath: 'id' });
          store.createIndex('financialYear', 'financialYear');
        }
        if (!db.objectStoreNames.contains('debitNotes')) {
          const store = db.createObjectStore('debitNotes', { keyPath: 'id' });
          store.createIndex('financialYear', 'financialYear');
        }
        if (!db.objectStoreNames.contains('purchases')) {
          const store = db.createObjectStore('purchases', { keyPath: 'id' });
          store.createIndex('financialYear', 'financialYear');
        }
        if (!db.objectStoreNames.contains('payments')) {
          const store = db.createObjectStore('payments', { keyPath: 'id' });
          store.createIndex('documentId', 'documentId');
        }
        if (!db.objectStoreNames.contains('gstReturns')) {
          db.createObjectStore('gstReturns', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('ewayBills')) {
          const store = db.createObjectStore('ewayBills', { keyPath: 'id' });
          store.createIndex('invoiceId', 'invoiceId');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export const DEFAULT_COMPANY: CompanyProfile = {
  id: 'primary-company',
  name: 'A.K. ENTERPRISES',
  address: '122 Sec-4 Urban Estate, Gurgaon - 122001',
  godown: '375/20, Shanti Nagar, Near Rajiv Chowk, Sec 11, Gurgaon 122001',
  pan: 'AGAPP8534A',
  gstin: '06AGAPP8534A1ZP',
  stateName: 'Haryana',
  stateCode: '06',
  telephone: '0124-2252025, 4070025',
  email: 'abhinav.akenterprises@yahoo.com',
  bankName: 'ICICI BANK LTD',
  accountNumber: '244805000399',
  ifsc: 'ICIC0002448',
  branchAddress: 'Huda Shopping Complex Sec 04 Ggn 122001',
  termsAndConditions: [
    'E. & O.E.',
    '1. Goods once sold will not be taken back.',
    '2. Interest @ 18% p.a. will be charged if the payment is not made within the stipulated time.',
    "3. Subject to 'Haryana' Jurisdiction only.",
  ],
  defaultMadeBy: 'Mohit',
  signatureSignatoryName: 'Authorised Signatory',
  signatureDesignation: 'Proprietor / Authorised Signatory',
  enableDigitalSignatureByDefault: false,
  stateBranches: [
    {
      id: 'branch-hr-06',
      branchLabel: 'Gurgaon Head Office (Haryana)',
      stateName: 'Haryana',
      stateCode: '06',
      gstin: '06AGAPP8534A1ZP',
      address: '122 Sec-4 Urban Estate, Gurgaon - 122001',
      godown: '375/20, Shanti Nagar, Near Rajiv Chowk, Sec 11, Gurgaon 122001',
      invoiceSuffix: '/AK',
      isPrimary: true,
    },
  ],
  updatedAt: new Date().toISOString(),
};

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'app-settings',
  activeCompanyId: 'primary-company',
  activeFinancialYear: '2026-27',
  roundingRule: 'nearest',
  defaultInvoiceTemplate: 'ak-classic',
  fyConfigs: {
    '2025-26': {
      financialYear: '2025-26',
      nextNumber: 4401,
      prefix: '',
      suffix: '/AK',
      padLength: 4,
      nextCreditNoteNumber: 1,
      nextDebitNoteNumber: 1,
    },
    '2026-27': {
      financialYear: '2026-27',
      nextNumber: 4478,
      prefix: '',
      suffix: '/AK',
      padLength: 4,
      nextCreditNoteNumber: 2,
      nextDebitNoteNumber: 1,
    },
    '2027-28': {
      financialYear: '2027-28',
      nextNumber: 1,
      prefix: '',
      suffix: '/AK',
      padLength: 4,
      nextCreditNoteNumber: 1,
      nextDebitNoteNumber: 1,
    },
  },
  compliance: {
    effectiveDate: '2024-08-01',
    b2clThreshold: 100000,
    eInvoiceTurnoverCrores: 5,
    eWayBillThreshold: 50000,
    gstr1DueDay: 11,
    hsnMinDigitsUnder5Cr: 4,
    hsnMinDigitsAbove5Cr: 6,
    enforceStrictGstinChecksum: true,
    schemaVersion: 'GST3.1.6',
    ewbSchemaVersion: '1.0.0823',
  },
  updatedAt: new Date().toISOString(),
};

const SKIP_AUTO_SEED_KEY = 'gst_skip_auto_seed';

export function createBlankCompanyProfile(id = `company-${Date.now()}`): CompanyProfile {
  return {
    id,
    name: '',
    address: '',
    godown: '',
    pan: '',
    gstin: '',
    stateName: 'Haryana',
    stateCode: '06',
    telephone: '',
    email: '',
    bankName: '',
    accountNumber: '',
    ifsc: '',
    branchAddress: '',
    termsAndConditions: [
      'E. & O.E.',
      '1. Goods once sold will not be taken back.',
      '2. Interest @ 18% p.a. will be charged if the payment is not made within the stipulated time.',
    ],
    defaultMadeBy: '',
    signatureSignatoryName: 'Authorised Signatory',
    signatureDesignation: 'Proprietor / Authorised Signatory',
    enableDigitalSignatureByDefault: false,
    stateBranches: [],
    updatedAt: new Date().toISOString(),
  };
}

export async function seedInitialDataIfEmpty(): Promise<void> {
  const db = await getDB();
  const skipAutoSeed =
    typeof window !== 'undefined' && window.localStorage?.getItem(SKIP_AUTO_SEED_KEY) === 'true';

  const existingSettings = await db.get('settings', 'app-settings');
  if (!existingSettings) {
    await db.put('settings', DEFAULT_SETTINGS);
  }

  const allCompanies = await db.getAll('company');
  if (allCompanies.length === 0 && !skipAutoSeed) {
    await db.put('company', DEFAULT_COMPANY);
  }

  const customerCount = await db.count('customers');
  if (customerCount === 0 && !skipAutoSeed) {
    const now = new Date().toISOString();
    const sampleCustomers: Customer[] = [
      {
        id: 'cust-safexpress',
        name: 'M/S SAFEXPRESS PRIVATE LIMITED',
        gstin: '06AAECS4363H1ZC',
        pan: 'AAECS4363H',
        billingAddress: 'Vill-Binola NH-8, 58th Milestone, Delhi-Jaipur Highway, Binola, Haryana 122413',
        shippingAddress: 'Vill-Binola NH-8, 58th Milestone, Delhi-Jaipur Highway, Binola, Haryana 122413',
        stateCode: '06',
        stateName: 'Haryana',
        mobile: '9414210638',
        email: 'billing@safexpress.example.com',
        placeOfSupplyCode: '06',
        customerType: 'Registered',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cust-delhi-infra',
        name: 'APEX ELECTRICALS & INFRA PVT LTD',
        gstin: '07AABCA8921F1Z5',
        pan: 'AABCA8921F',
        billingAddress: 'Plot 44, Okhla Industrial Estate Phase III, New Delhi - 110020',
        shippingAddress: 'Plot 44, Okhla Industrial Estate Phase III, New Delhi - 110020',
        stateCode: '07',
        stateName: 'Delhi',
        mobile: '9811044210',
        email: 'accounts@apexinfra.example.com',
        placeOfSupplyCode: '07',
        customerType: 'Registered',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'cust-walkin',
        name: 'SHARMA HARDWARE & LIGHTING (RETAIL)',
        gstin: '',
        pan: '',
        billingAddress: 'Shop 18, Sadar Bazar, Gurgaon, Haryana - 122001',
        shippingAddress: 'Shop 18, Sadar Bazar, Gurgaon, Haryana - 122001',
        stateCode: '06',
        stateName: 'Haryana',
        mobile: '9810233445',
        email: '',
        placeOfSupplyCode: '06',
        customerType: 'Unregistered',
        createdAt: now,
        updatedAt: now,
      },
    ];
    for (const c of sampleCustomers) {
      await db.put('customers', c);
    }

    const sampleProducts: Product[] = [
      {
        id: 'prod-philips-dn296b',
        name: 'DN296B LED15S 6500 PHILIPS (919515816939)',
        description: 'Philips GreenPerform LED Downlight 15W 6500K',
        hsnCode: '94051100',
        unit: 'Pcs.',
        purchasePrice: 460,
        salesPrice: 575,
        gstRate: 18,
        cessRate: 0,
        stockQuantity: 240,
        supplyCategory: 'Taxable',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-crompton-fan',
        name: 'CROMPTON HIGH SPEED CEILING FAN 1200MM',
        description: 'Crompton Aura Prime 1200mm Anti-Dust Ceiling Fan',
        hsnCode: '84145120',
        unit: 'Pcs.',
        purchasePrice: 1750,
        salesPrice: 2150,
        gstRate: 18,
        cessRate: 0,
        stockQuantity: 85,
        supplyCategory: 'Taxable',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-racold-geyser',
        name: 'RACOLD PRONTO NEO 3L INSTANT WATER HEATER',
        description: 'Racold 3 Litre 3KW Instant Electric Water Heater',
        hsnCode: '85161000',
        unit: 'Pcs.',
        purchasePrice: 2850,
        salesPrice: 3450,
        gstRate: 18,
        cessRate: 0,
        stockQuantity: 42,
        supplyCategory: 'Taxable',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-led-batten',
        name: 'PHILIPS T-BULB / 20W LED BATTEN 4FT 6500K',
        description: 'Philips SlimLine 20W Cool Daylight LED Batten',
        hsnCode: '94054200',
        unit: 'Pcs.',
        purchasePrice: 210,
        salesPrice: 280,
        gstRate: 18,
        cessRate: 0,
        stockQuantity: 350,
        supplyCategory: 'Taxable',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-copper-cable',
        name: 'FR-LSH 2.5 SQMM COPPER FLEXIBLE CABLE 90M',
        description: 'Flame Retardant Low Smoke Copper Wire Coil 90m',
        hsnCode: '85444999',
        unit: 'Roll',
        purchasePrice: 1890,
        salesPrice: 2320,
        gstRate: 18,
        cessRate: 0,
        stockQuantity: 60,
        supplyCategory: 'Taxable',
        createdAt: now,
        updatedAt: now,
      },
    ];
    for (const p of sampleProducts) {
      await db.put('products', p);
    }

    // Sample Invoice #1: Reference PDF 4477/2026-27/AK (marked isSample: true)
    const inv1: Invoice = {
      id: 'inv-sample-4477',
      invoiceNo: '4477/2026-27/AK',
      financialYear: '2026-27',
      sequenceNumber: 4477,
      invoiceDate: '2026-12-08',
      invoiceTime: '06:13 PM',
      vehicleNo: '',
      poNumber: 'SAFEX/COIMBATORE/2026-27/0906',
      poDate: '2026-12-05',
      madeBy: 'Mohit',
      placeOfSupplyCode: '06',
      placeOfSupplyName: 'Haryana',
      reverseCharge: 'N',
      customerId: 'cust-safexpress',
      customerType: 'Registered',
      billedTo: {
        name: 'M/S SAFEXPRESS PRIVATE LIMITED',
        address: 'Vill-Binola NH-8, 58th Milestone, Delhi-Jaipur Highway, Binola Haryana 122413',
        pan: 'AAECS4363H',
        mobile: '9414210638',
        stateCode: '06',
        stateName: 'Haryana',
        gstin: '06AAECS4363H1ZC',
      },
      shippedTo: {
        name: 'M/S SAFEXPRESS PRIVATE LIMITED',
        address: 'Vill-Binola NH-8, 58th Milestone, Delhi-Jaipur Highway, Binola Haryana 122413',
        pan: 'AAECS4363H',
        mobile: '9414210638',
        stateCode: '06',
        stateName: 'Haryana',
        gstin: '06AAECS4363H1ZC',
      },
      supplyType: 'B2B',
      isInterState: false,
      taxTreatmentReason: 'Place of Supply (06) matches Supplier State (06) — Intra-state CGST + SGST',
      itemsSubtotal: 27600,
      totalDiscount: 0,
      taxableTotal: 27600,
      cgstTotal: 2484,
      sgstTotal: 2484,
      igstTotal: 0,
      cessTotal: 0,
      roundOff: 0,
      grandTotal: 32568,
      status: 'Active',
      paymentStatus: 'Paid',
      amountPaid: 32568,
      isSample: true,
      notes: 'Sample reference invoice matching uploaded A.K. Enterprises tax invoice PDF (without synthetic IRN).',
      createdAt: now,
      updatedAt: now,
    };

    const inv1Item: InvoiceItem = {
      id: 'item-sample-4477-1',
      invoiceId: 'inv-sample-4477',
      productId: 'prod-philips-dn296b',
      description: 'DN296B LED15S 6500 PHILIPS(919515816939',
      hsnCode: '94051100',
      qty: 48,
      unit: 'Pcs.',
      price: 575,
      discountPercent: 0,
      discountAmount: 0,
      taxableAmount: 27600,
      gstRate: 18,
      cgstRate: 9,
      cgstAmount: 2484,
      sgstRate: 9,
      sgstAmount: 2484,
      igstRate: 0,
      igstAmount: 0,
      cessRate: 0,
      cessAmount: 0,
      lineTotal: 32568,
      supplyCategory: 'Taxable',
    };

    // Sample Invoice #2: Inter-state IGST supply to Delhi
    const inv2: Invoice = {
      id: 'inv-sample-4476',
      invoiceNo: '4476/2026-27/AK',
      financialYear: '2026-27',
      sequenceNumber: 4476,
      invoiceDate: '2026-12-03',
      invoiceTime: '02:40 PM',
      vehicleNo: 'HR55AT8841',
      poNumber: 'APEX/PO/26-27/114',
      poDate: '2026-12-01',
      madeBy: 'Mohit',
      placeOfSupplyCode: '07',
      placeOfSupplyName: 'Delhi',
      reverseCharge: 'N',
      customerId: 'cust-delhi-infra',
      customerType: 'Registered',
      billedTo: {
        name: 'APEX ELECTRICALS & INFRA PVT LTD',
        address: 'Plot 44, Okhla Industrial Estate Phase III, New Delhi - 110020',
        pan: 'AABCA8921F',
        mobile: '9811044210',
        stateCode: '07',
        stateName: 'Delhi',
        gstin: '07AABCA8921F1Z5',
      },
      shippedTo: {
        name: 'APEX ELECTRICALS & INFRA PVT LTD',
        address: 'Plot 44, Okhla Industrial Estate Phase III, New Delhi - 110020',
        pan: 'AABCA8921F',
        mobile: '9811044210',
        stateCode: '07',
        stateName: 'Delhi',
        gstin: '07AABCA8921F1Z5',
      },
      supplyType: 'B2B',
      isInterState: true,
      taxTreatmentReason: 'Place of Supply (07) differs from Supplier State (06) — Inter-state IGST',
      itemsSubtotal: 44600,
      totalDiscount: 0,
      taxableTotal: 44600,
      cgstTotal: 0,
      sgstTotal: 0,
      igstTotal: 8028,
      cessTotal: 0,
      roundOff: 0,
      grandTotal: 52628,
      status: 'Active',
      paymentStatus: 'Unpaid',
      amountPaid: 0,
      isSample: true,
      notes: 'Sample inter-state IGST invoice.',
      createdAt: now,
      updatedAt: now,
    };

    const inv2Item1: InvoiceItem = {
      id: 'item-sample-4476-1',
      invoiceId: 'inv-sample-4476',
      productId: 'prod-crompton-fan',
      description: 'CROMPTON HIGH SPEED CEILING FAN 1200MM',
      hsnCode: '84145120',
      qty: 12,
      unit: 'Pcs.',
      price: 2150,
      discountPercent: 0,
      discountAmount: 0,
      taxableAmount: 25800,
      gstRate: 18,
      cgstRate: 0,
      cgstAmount: 0,
      sgstRate: 0,
      sgstAmount: 0,
      igstRate: 18,
      igstAmount: 4644,
      cessRate: 0,
      cessAmount: 0,
      lineTotal: 30444,
      supplyCategory: 'Taxable',
    };

    const inv2Item2: InvoiceItem = {
      id: 'item-sample-4476-2',
      invoiceId: 'inv-sample-4476',
      productId: 'prod-racold-geyser',
      description: 'RACOLD PRONTO NEO 3L INSTANT WATER HEATER',
      hsnCode: '85161000',
      qty: 4,
      unit: 'Pcs.',
      price: 3450,
      discountPercent: 0,
      discountAmount: 0,
      taxableAmount: 13800,
      gstRate: 18,
      cgstRate: 0,
      cgstAmount: 0,
      sgstRate: 0,
      sgstAmount: 0,
      igstRate: 18,
      igstAmount: 2484,
      cessRate: 0,
      cessAmount: 0,
      lineTotal: 16284,
      supplyCategory: 'Taxable',
    };

    const inv2Item3: InvoiceItem = {
      id: 'item-sample-4476-3',
      invoiceId: 'inv-sample-4476',
      productId: 'prod-led-batten',
      description: 'PHILIPS T-BULB / 20W LED BATTEN 4FT 6500K',
      hsnCode: '94054200',
      qty: 20,
      unit: 'Pcs.',
      price: 250,
      discountPercent: 0,
      discountAmount: 0,
      taxableAmount: 5000,
      gstRate: 18,
      cgstRate: 0,
      cgstAmount: 0,
      sgstRate: 0,
      sgstAmount: 0,
      igstRate: 18,
      igstAmount: 900,
      cessRate: 0,
      cessAmount: 0,
      lineTotal: 5900,
      supplyCategory: 'Taxable',
    };

    // Sample Invoice #3: B2C Small Retail
    const inv3: Invoice = {
      id: 'inv-sample-4475',
      invoiceNo: '4475/2026-27/AK',
      financialYear: '2026-27',
      sequenceNumber: 4475,
      invoiceDate: '2026-11-24',
      invoiceTime: '11:20 AM',
      vehicleNo: '',
      poNumber: '',
      poDate: '',
      madeBy: 'Mohit',
      placeOfSupplyCode: '06',
      placeOfSupplyName: 'Haryana',
      reverseCharge: 'N',
      customerId: 'cust-walkin',
      customerType: 'Unregistered',
      billedTo: {
        name: 'SHARMA HARDWARE & LIGHTING (RETAIL)',
        address: 'Shop 18, Sadar Bazar, Gurgaon, Haryana - 122001',
        pan: '',
        mobile: '9810233445',
        stateCode: '06',
        stateName: 'Haryana',
        gstin: '',
      },
      shippedTo: {
        name: 'SHARMA HARDWARE & LIGHTING (RETAIL)',
        address: 'Shop 18, Sadar Bazar, Gurgaon, Haryana - 122001',
        pan: '',
        mobile: '9810233445',
        stateCode: '06',
        stateName: 'Haryana',
        gstin: '',
      },
      supplyType: 'B2CS',
      isInterState: false,
      taxTreatmentReason: 'Place of Supply (06) matches Supplier State (06) — Intra-state CGST + SGST',
      itemsSubtotal: 11600,
      totalDiscount: 0,
      taxableTotal: 11600,
      cgstTotal: 1044,
      sgstTotal: 1044,
      igstTotal: 0,
      cessTotal: 0,
      roundOff: 0,
      grandTotal: 13688,
      status: 'Active',
      paymentStatus: 'Paid',
      amountPaid: 13688,
      isSample: true,
      notes: 'Sample B2C retail invoice.',
      createdAt: now,
      updatedAt: now,
    };

    const inv3Item1: InvoiceItem = {
      id: 'item-sample-4475-1',
      invoiceId: 'inv-sample-4475',
      productId: 'prod-copper-cable',
      description: 'FR-LSH 2.5 SQMM COPPER FLEXIBLE CABLE 90M',
      hsnCode: '85444999',
      qty: 5,
      unit: 'Roll',
      price: 2320,
      discountPercent: 0,
      discountAmount: 0,
      taxableAmount: 11600,
      gstRate: 18,
      cgstRate: 9,
      cgstAmount: 1044,
      sgstRate: 9,
      sgstAmount: 1044,
      igstRate: 0,
      igstAmount: 0,
      cessRate: 0,
      cessAmount: 0,
      lineTotal: 13688,
      supplyCategory: 'Taxable',
    };

    await db.put('invoices', inv1);
    await db.put('invoices', inv2);
    await db.put('invoices', inv3);
    await db.put('invoiceItems', inv1Item);
    await db.put('invoiceItems', inv2Item1);
    await db.put('invoiceItems', inv2Item2);
    await db.put('invoiceItems', inv2Item3);
    await db.put('invoiceItems', inv3Item1);

    // Sample Purchase Bill for Purchase Register & ITC report
    const samplePurchase: PurchaseBill = {
      id: 'pur-sample-1',
      billNo: 'PHL/HR/26-27/8821',
      billDate: '2026-12-01',
      financialYear: '2026-27',
      supplierName: 'SIGNIFY INNOVATIONS INDIA LTD (PHILIPS)',
      supplierGstin: '06AABCS1429B1Z2',
      supplierStateCode: '06',
      placeOfSupplyCode: '06',
      isInterState: false,
      reverseCharge: 'N',
      itcEligible: true,
      items: [
        {
          id: 'pitem-1',
          description: 'DN296B LED15S 6500 PHILIPS',
          hsnCode: '94051100',
          qty: 100,
          unit: 'Pcs.',
          price: 460,
          taxableAmount: 46000,
          gstRate: 18,
          cgstAmount: 4140,
          sgstAmount: 4140,
          igstAmount: 0,
          cessAmount: 0,
          lineTotal: 54280,
        },
      ],
      taxableTotal: 46000,
      cgstTotal: 4140,
      sgstTotal: 4140,
      igstTotal: 0,
      cessTotal: 0,
      grandTotal: 54280,
      paymentStatus: 'Paid',
      amountPaid: 54280,
      isSample: true,
      notes: 'Sample inward purchase bill for ITC & Purchase Register.',
      createdAt: now,
    };
    await db.put('purchases', samplePurchase);

    const samplePayment: PaymentRecord = {
      id: 'pay-sample-1',
      partyType: 'Customer',
      partyId: 'cust-safexpress',
      partyName: 'M/S SAFEXPRESS PRIVATE LIMITED',
      documentId: 'inv-sample-4477',
      documentNo: '4477/2026-27/AK',
      paymentDate: '2026-12-09',
      amount: 32568,
      mode: 'NEFT/RTGS',
      referenceNo: 'ICICN2612098412',
      notes: 'Sample receipt against 4477/2026-27/AK',
      createdAt: now,
    };
    await db.put('payments', samplePayment);
  }
}

export async function getAllCompanies(): Promise<CompanyProfile[]> {
  const db = await getDB();
  const list: CompanyProfile[] = await db.getAll('company');
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getCompany(preferredId?: string): Promise<CompanyProfile> {
  const db = await getDB();
  if (preferredId) {
    const preferred = await db.get('company', preferredId);
    if (preferred) return preferred;
  }
  const all: CompanyProfile[] = await db.getAll('company');
  if (all.length > 0) return all[0];
  return createBlankCompanyProfile('primary-company');
}

export async function saveCompany(profile: CompanyProfile): Promise<CompanyProfile> {
  const db = await getDB();
  const id = profile.id?.trim() || `company-${Date.now()}`;
  const stateCode = profile.stateCode || (profile.gstin?.length >= 2 ? profile.gstin.slice(0, 2) : '06');
  const branches =
    profile.stateBranches && profile.stateBranches.length > 0
      ? profile.stateBranches
      : [
          {
            id: `branch-primary-${id}`,
            branchLabel: `${profile.name || 'Head Office'} (${profile.stateName || stateCode})`,
            stateName: profile.stateName || stateCode,
            stateCode,
            gstin: profile.gstin,
            address: profile.address,
            godown: profile.godown,
            invoiceSuffix: '/INV',
            isPrimary: true,
          },
        ];
  const saved: CompanyProfile = {
    ...profile,
    id,
    stateBranches: branches,
    updatedAt: new Date().toISOString(),
  };
  await db.put('company', saved);
  return saved;
}

export async function deleteCompany(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('company', id);
  if (typeof window !== 'undefined') {
    window.localStorage?.setItem(SKIP_AUTO_SEED_KEY, 'true');
  }
}

export async function clearAllBusinessData(): Promise<void> {
  const db = await getDB();
  const storesToClear: StoreName[] = [
    'company',
    'customers',
    'products',
    'invoices',
    'invoiceItems',
    'creditNotes',
    'debitNotes',
    'purchases',
    'payments',
    'gstReturns',
    'ewayBills',
  ];
  const tx = db.transaction(storesToClear, 'readwrite');
  for (const s of storesToClear) {
    await tx.objectStore(s).clear();
  }
  await tx.done;
  if (typeof window !== 'undefined') {
    window.localStorage?.setItem(SKIP_AUTO_SEED_KEY, 'true');
  }
}

export async function getSettings(): Promise<AppSettings> {
  const db = await getDB();
  return (await db.get('settings', 'app-settings')) || DEFAULT_SETTINGS;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDB();
  await db.put('settings', { ...settings, id: 'app-settings', updatedAt: new Date().toISOString() });
}

export async function getAllCustomers(): Promise<Customer[]> {
  const db = await getDB();
  const list: Customer[] = await db.getAll('customers');
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveCustomer(customer: Customer): Promise<void> {
  const db = await getDB();
  await db.put('customers', customer);
}

export async function deleteCustomer(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('customers', id);
}

export async function getAllProducts(): Promise<Product[]> {
  const db = await getDB();
  const list: Product[] = await db.getAll('products');
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveProduct(product: Product): Promise<void> {
  const db = await getDB();
  await db.put('products', product);
}

export async function deleteProduct(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('products', id);
}

export async function getAllInvoicesWithItems(): Promise<InvoiceWithItems[]> {
  const db = await getDB();
  const [invoices, allItems] = await Promise.all([
    db.getAll('invoices') as Promise<Invoice[]>,
    db.getAll('invoiceItems') as Promise<InvoiceItem[]>,
  ]);
  const itemsByInvoice = new Map<string, InvoiceItem[]>();
  for (const item of allItems) {
    const arr = itemsByInvoice.get(item.invoiceId) || [];
    arr.push(item);
    itemsByInvoice.set(item.invoiceId, arr);
  }
  return invoices
    .map((inv) => ({
      ...inv,
      items: itemsByInvoice.get(inv.id) || [],
    }))
    .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate) || b.sequenceNumber - a.sequenceNumber);
}

export async function saveInvoiceWithItems(invoice: Invoice, items: InvoiceItem[]): Promise<void> {
  const db = await getDB();
  // Enforce unique invoice number check
  const allInvoices: Invoice[] = await db.getAll('invoices');
  const duplicate = allInvoices.find(
    (inv) => inv.invoiceNo.trim().toLowerCase() === invoice.invoiceNo.trim().toLowerCase() && inv.id !== invoice.id
  );
  if (duplicate) {
    throw new Error(`Duplicate invoice number "${invoice.invoiceNo}" already exists.`);
  }

  const tx = db.transaction(['invoices', 'invoiceItems'], 'readwrite');
  const existingItems = await tx.objectStore('invoiceItems').index('invoiceId').getAll(invoice.id);
  for (const oldItem of existingItems) {
    await tx.objectStore('invoiceItems').delete(oldItem.id);
  }
  await tx.objectStore('invoices').put(invoice);
  for (const item of items) {
    await tx.objectStore('invoiceItems').put(item);
  }
  await tx.done;
}

export async function deleteInvoiceRecord(invoiceId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['invoices', 'invoiceItems'], 'readwrite');
  const existingItems = await tx.objectStore('invoiceItems').index('invoiceId').getAll(invoiceId);
  for (const oldItem of existingItems) {
    await tx.objectStore('invoiceItems').delete(oldItem.id);
  }
  await tx.objectStore('invoices').delete(invoiceId);
  await tx.done;
}

export async function getAllCreditNotes(): Promise<CreditDebitNote[]> {
  const db = await getDB();
  const list: CreditDebitNote[] = await db.getAll('creditNotes');
  return list.sort((a, b) => b.noteDate.localeCompare(a.noteDate));
}

export async function getAllDebitNotes(): Promise<CreditDebitNote[]> {
  const db = await getDB();
  const list: CreditDebitNote[] = await db.getAll('debitNotes');
  return list.sort((a, b) => b.noteDate.localeCompare(a.noteDate));
}

export async function saveNote(note: CreditDebitNote): Promise<void> {
  const db = await getDB();
  const storeName = note.noteType === 'Credit' ? 'creditNotes' : 'debitNotes';
  await db.put(storeName, note);
}

export async function deleteNote(id: string, noteType: 'Credit' | 'Debit'): Promise<void> {
  const db = await getDB();
  await db.delete(noteType === 'Credit' ? 'creditNotes' : 'debitNotes', id);
}

export async function getAllPurchases(): Promise<PurchaseBill[]> {
  const db = await getDB();
  const list: PurchaseBill[] = await db.getAll('purchases');
  return list.sort((a, b) => b.billDate.localeCompare(a.billDate));
}

export async function savePurchase(bill: PurchaseBill): Promise<void> {
  const db = await getDB();
  await db.put('purchases', bill);
}

export async function deletePurchase(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('purchases', id);
}

export async function getAllPayments(): Promise<PaymentRecord[]> {
  const db = await getDB();
  const list: PaymentRecord[] = await db.getAll('payments');
  return list.sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
}

export async function savePayment(payment: PaymentRecord): Promise<void> {
  const db = await getDB();
  await db.put('payments', payment);
}

export async function deletePayment(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('payments', id);
}

export async function getAllGstReturns(): Promise<GSTReturnLog[]> {
  const db = await getDB();
  const list: GSTReturnLog[] = await db.getAll('gstReturns');
  return list.sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
}

export async function saveGstReturnLog(log: GSTReturnLog): Promise<void> {
  const db = await getDB();
  await db.put('gstReturns', log);
}

export async function getAllEwayBills(): Promise<EWayBillRecord[]> {
  const db = await getDB();
  const list: EWayBillRecord[] = await db.getAll('ewayBills');
  return list.sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
}

export async function saveEwayBill(ewb: EWayBillRecord): Promise<void> {
  const db = await getDB();
  await db.put('ewayBills', ewb);
}

export async function deleteEwayBill(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('ewayBills', id);
}

export interface FullBackupPayload {
  appName: string;
  schemaVersion: number;
  exportedAt: string;
  stores: {
    company: CompanyProfile[];
    customers: Customer[];
    products: Product[];
    invoices: Invoice[];
    invoiceItems: InvoiceItem[];
    creditNotes: CreditDebitNote[];
    debitNotes: CreditDebitNote[];
    purchases: PurchaseBill[];
    payments: PaymentRecord[];
    gstReturns: GSTReturnLog[];
    ewayBills?: EWayBillRecord[];
    settings: AppSettings[];
  };
}

export async function exportFullBackupJson(): Promise<FullBackupPayload> {
  const db = await getDB();
  const [
    company,
    customers,
    products,
    invoices,
    invoiceItems,
    creditNotes,
    debitNotes,
    purchases,
    payments,
    gstReturns,
    ewayBills,
    settings,
  ] = await Promise.all([
    db.getAll('company'),
    db.getAll('customers'),
    db.getAll('products'),
    db.getAll('invoices'),
    db.getAll('invoiceItems'),
    db.getAll('creditNotes'),
    db.getAll('debitNotes'),
    db.getAll('purchases'),
    db.getAll('payments'),
    db.getAll('gstReturns'),
    db.getAll('ewayBills'),
    db.getAll('settings'),
  ]);

  return {
    appName: 'GST TAX INVOICE',
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    stores: {
      company,
      customers,
      products,
      invoices,
      invoiceItems,
      creditNotes,
      debitNotes,
      purchases,
      payments,
      gstReturns,
      ewayBills,
      settings,
    },
  };
}

export async function restoreFullBackupJson(payload: FullBackupPayload): Promise<void> {
  if (!payload || !payload.stores || typeof payload.stores !== 'object') {
    throw new Error('Invalid backup file format: missing "stores" object.');
  }
  const requiredStores: StoreName[] = [
    'company',
    'customers',
    'products',
    'invoices',
    'invoiceItems',
    'creditNotes',
    'debitNotes',
    'purchases',
    'payments',
    'gstReturns',
    'settings',
  ];
  for (const s of requiredStores) {
    if (!Array.isArray(payload.stores[s])) {
      throw new Error(`Invalid backup file: store "${s}" must be an array.`);
    }
  }

  const allStores: StoreName[] = [...requiredStores, 'ewayBills'];
  const db = await getDB();
  const tx = db.transaction(allStores, 'readwrite');
  for (const s of allStores) {
    const store = tx.objectStore(s);
    await store.clear();
    const list = payload.stores[s] || [];
    for (const record of list) {
      await store.put(record);
    }
  }
  await tx.done;
}
