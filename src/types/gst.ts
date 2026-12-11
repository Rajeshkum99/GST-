export type CustomerType = 'Registered' | 'Unregistered' | 'Composition' | 'SEZ' | 'Export';
export type SupplyCategory = 'Taxable' | 'Nil Rated' | 'Exempt' | 'Non-GST';
export type RoundingRule = 'nearest' | 'up' | 'down' | 'none';
export type InvoiceCopyType =
  | 'ORIGINAL FOR RECIPIENT'
  | 'DUPLICATE FOR TRANSPORTER'
  | 'TRIPLICATE FOR SUPPLIER';

export interface StateBranch {
  id: string;
  branchLabel: string;
  stateName: string;
  stateCode: string;
  gstin: string;
  address: string;
  godown?: string;
  invoiceSuffix?: string;
  isPrimary?: boolean;
}

export interface CompanyProfile {
  id: string;
  name: string;
  address: string;
  godown: string;
  pan: string;
  gstin: string;
  stateName: string;
  stateCode: string;
  telephone: string;
  email: string;
  bankName: string;
  accountNumber: string;
  ifsc: string;
  branchAddress: string;
  termsAndConditions: string[];
  defaultMadeBy: string;
  signatureImage?: string;
  signatureSignatoryName?: string;
  signatureDesignation?: string;
  enableDigitalSignatureByDefault?: boolean;
  logoImage?: string;
  showLogoOnInvoice?: boolean;
  stateBranches: StateBranch[];
  updatedAt: string;
}

export interface Customer {
  id: string;
  name: string;
  gstin: string;
  pan: string;
  billingAddress: string;
  shippingAddress: string;
  stateCode: string;
  stateName: string;
  mobile: string;
  email: string;
  placeOfSupplyCode: string;
  customerType: CustomerType;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  hsnCode: string;
  unit: string;
  purchasePrice: number;
  salesPrice: number;
  gstRate: number;
  cessRate: number;
  stockQuantity: number;
  supplyCategory: SupplyCategory;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceItem {
  id: string;
  invoiceId: string;
  productId?: string;
  description: string;
  hsnCode: string;
  qty: number;
  unit: string;
  price: number;
  discountPercent: number;
  discountAmount: number;
  taxableAmount: number;
  gstRate: number;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  cessRate: number;
  cessAmount: number;
  lineTotal: number;
  supplyCategory: SupplyCategory;
}

export type Gstr1SupplyType = 'B2B' | 'B2CL' | 'B2CS' | 'EXPWP' | 'EXPWOP' | 'SEZWP' | 'SEZWOP' | 'NIL';

export interface PartySnapshot {
  name: string;
  address: string;
  pan: string;
  mobile: string;
  stateCode: string;
  stateName: string;
  gstin: string;
}

export interface Invoice {
  id: string;
  invoiceNo: string;
  financialYear: string;
  sequenceNumber: number;
  invoiceDate: string; // YYYY-MM-DD
  invoiceTime: string; // e.g., 06:13 PM
  vehicleNo: string;
  poNumber: string;
  poDate: string;
  madeBy: string;
  originBranchId?: string;
  originStateCode?: string;
  originStateName?: string;
  originGstin?: string;
  originAddress?: string;
  placeOfSupplyCode: string;
  placeOfSupplyName: string;
  reverseCharge: 'Y' | 'N';
  customerId: string;
  customerType: CustomerType;
  billedTo: PartySnapshot;
  shippedTo: PartySnapshot;
  supplyType: Gstr1SupplyType;
  isInterState: boolean;
  taxTreatmentReason: string;
  itemsSubtotal: number;
  totalDiscount: number;
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  cessTotal: number;
  roundOff: number;
  grandTotal: number;
  status: 'Active' | 'Cancelled';
  paymentStatus: 'Paid' | 'Partial' | 'Unpaid';
  amountPaid: number;
  // Optional authentic e-invoice data entered by user (never fabricated)
  irn?: string;
  ackNo?: string;
  ackDate?: string;
  signedQrCode?: string;
  // Optional authentic E-Way Bill details entered after NIC portal generation
  ewayBillNo?: string;
  ewayBillDate?: string;
  ewayBillValidUpto?: string;
  // Export metadata if Export invoice
  shippingBillNo?: string;
  shippingBillDate?: string;
  portCode?: string;
  cancellationReason?: string;
  cancelledAt?: string;
  showDigitalSignature?: boolean;
  digitalSignatureHash?: string;
  digitallySignedAt?: string;
  signatoryName?: string;
  signatoryDesignation?: string;
  isSample?: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type EwbTransportMode = '1' | '2' | '3' | '4'; // 1:Road, 2:Rail, 3:Air, 4:Ship
export type EwbTransactionType = '1' | '2' | '3' | '4'; // 1:Regular, 2:Bill To-Ship To, 3:Bill From-Dispatch From, 4:Combo

export interface EWayBillRecord {
  id: string;
  invoiceId: string;
  invoiceNo: string;
  invoiceDate: string;
  supplyType: 'O' | 'I'; // Outward / Inward
  subSupplyType: '1' | '2' | '3' | '4' | '5' | '8' | '9'; // 1:Supply, 2:Import, 3:Export, etc.
  transactionType: EwbTransactionType;
  fromGstin: string;
  fromTrdName: string;
  fromAddr1: string;
  fromPlace: string;
  fromPincode: string;
  fromStateCode: string;
  actFromStateCode: string;
  toGstin: string;
  toTrdName: string;
  toAddr1: string;
  toPlace: string;
  toPincode: string;
  toStateCode: string;
  actToStateCode: string;
  totalValue: number;
  cgstValue: number;
  sgstValue: number;
  igstValue: number;
  cessValue: number;
  totInvValue: number;
  transMode: EwbTransportMode;
  transDistance: number;
  transporterId: string;
  transporterName: string;
  transDocNo: string;
  transDocDate: string;
  vehicleNo: string;
  vehicleType: 'R' | 'O'; // R:Regular, O:ODC
  // Authentic NIC portal fields (entered by user after portal upload, never fabricated)
  ewbNo?: string;
  ewbDate?: string;
  validUpto?: string;
  status: 'Draft / JSON Ready' | 'Generated on NIC' | 'Cancelled';
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceWithItems extends Invoice {
  items: InvoiceItem[];
}

export interface CreditDebitNote {
  id: string;
  noteNo: string;
  noteType: 'Credit' | 'Debit';
  financialYear: string;
  sequenceNumber: number;
  noteDate: string;
  originalInvoiceId?: string;
  originalInvoiceNo: string;
  originalInvoiceDate: string;
  reason: string;
  customerId: string;
  customerName: string;
  customerGstin: string;
  customerType: CustomerType;
  placeOfSupplyCode: string;
  placeOfSupplyName: string;
  isInterState: boolean;
  reverseCharge: 'Y' | 'N';
  items: InvoiceItem[];
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  cessTotal: number;
  roundOff: number;
  grandTotal: number;
  status: 'Active' | 'Cancelled';
  isSample?: boolean;
  createdAt: string;
}

export interface PurchaseItem {
  id: string;
  description: string;
  hsnCode: string;
  qty: number;
  unit: string;
  price: number;
  taxableAmount: number;
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount: number;
  lineTotal: number;
}

export interface PurchaseBill {
  id: string;
  billNo: string;
  billDate: string;
  financialYear: string;
  supplierName: string;
  supplierGstin: string;
  supplierStateCode: string;
  placeOfSupplyCode: string;
  isInterState: boolean;
  reverseCharge: 'Y' | 'N';
  itcEligible: boolean;
  items: PurchaseItem[];
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  cessTotal: number;
  grandTotal: number;
  paymentStatus: 'Paid' | 'Partial' | 'Unpaid';
  amountPaid: number;
  notes?: string;
  isSample?: boolean;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  partyType: 'Customer' | 'Supplier';
  partyId: string;
  partyName: string;
  documentId?: string;
  documentNo?: string;
  paymentDate: string;
  amount: number;
  mode: 'NEFT/RTGS' | 'UPI' | 'Cheque' | 'Cash' | 'Bank Transfer';
  referenceNo: string;
  notes?: string;
  createdAt: string;
}

export interface GSTReturnLog {
  id: string;
  period: string; // MMYYYY
  periodLabel: string;
  financialYear: string;
  returnType: 'GSTR-1';
  schemaVersion: string;
  generatedAt: string;
  invoiceCount: number;
  noteCount: number;
  totalTaxable: number;
  totalTax: number;
  errorCount: number;
  warningCount: number;
  jsonFilename: string;
  status: 'Prepared' | 'Prepared with Warnings' | 'Blocked (Errors)';
}

export interface FYNumberingConfig {
  financialYear: string;
  nextNumber: number;
  prefix: string;
  suffix: string;
  padLength: number;
  nextCreditNoteNumber: number;
  nextDebitNoteNumber: number;
}

export interface ComplianceRuleConfig {
  effectiveDate: string;
  b2clThreshold: number; // Configurable threshold for B2C Large (e.g., 100000 or 250000)
  eInvoiceTurnoverCrores: number; // Configurable AATO threshold (e.g., 5 Cr)
  eWayBillThreshold: number; // Configurable consignment value threshold under Rule 138 (e.g., 50000)
  gstr1DueDay: number; // Configurable monthly due day (e.g., 11)
  hsnMinDigitsUnder5Cr: number;
  hsnMinDigitsAbove5Cr: number;
  enforceStrictGstinChecksum: boolean;
  schemaVersion: string; // e.g., "GST3.1.6"
  ewbSchemaVersion: string; // e.g., "1.0.0823"
}

export type InvoiceTemplateId = 'ak-classic' | 'zoho-modern' | 'busy-accounting' | 'tally-grid';

export interface AppSettings {
  id: string;
  activeCompanyId?: string;
  activeFinancialYear: string;
  roundingRule: RoundingRule;
  defaultInvoiceTemplate?: InvoiceTemplateId;
  fyConfigs: Record<string, FYNumberingConfig>;
  compliance: ComplianceRuleConfig;
  updatedAt: string;
}

export interface HsnSummaryRow {
  hsnCode: string;
  description: string;
  uqc: string;
  qty: number;
  gstRate: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  cessAmount: number;
  totalTax: number;
  totalValue: number;
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  documentNo?: string;
  field?: string;
  message: string;
  legalRef?: string;
}
