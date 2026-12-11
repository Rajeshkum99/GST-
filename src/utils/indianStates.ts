export interface IndianState {
  code: string;
  name: string;
  ut?: boolean;
}

export const INDIAN_STATES: IndianState[] = [
  { code: '01', name: 'Jammu & Kashmir', ut: true },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh', ut: true },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi', ut: true },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu', ut: true },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep', ut: true },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry', ut: true },
  { code: '35', name: 'Andaman & Nicobar Islands', ut: true },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh', ut: true },
  { code: '96', name: 'Other Country (Export)' },
  { code: '97', name: 'Other Territory' },
];

export function getStateByCode(code: string): IndianState | undefined {
  return INDIAN_STATES.find((s) => s.code === code.padStart(2, '0'));
}

export function formatStateLabel(code: string): string {
  const st = getStateByCode(code);
  return st ? `${st.name} (${st.code})` : code;
}

export const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28];

export const UNIT_TO_UQC: Record<string, string> = {
  'Pcs.': 'PCS-PIECES',
  Pcs: 'PCS-PIECES',
  PCS: 'PCS-PIECES',
  Nos: 'NOS-NUMBERS',
  NOS: 'NOS-NUMBERS',
  Box: 'BOX-BOX',
  BOX: 'BOX-BOX',
  Set: 'SET-SETS',
  SET: 'SET-SETS',
  Kg: 'KGS-KILOGRAMS',
  KGS: 'KGS-KILOGRAMS',
  Mtr: 'MTR-METRES',
  MTR: 'MTR-METRES',
  Roll: 'ROL-ROLLS',
  Pkt: 'PAC-PACKS',
  Bag: 'BAG-BAGS',
  Ltr: 'LTR-LITRES',
};

export function getUqcCode(unit: string): string {
  return UNIT_TO_UQC[unit] || UNIT_TO_UQC[unit.trim()] || 'OTH-OTHERS';
}

export const STANDARD_UNITS = ['Pcs.', 'Nos', 'Box', 'Set', 'Mtr', 'Kg', 'Roll', 'Pkt', 'Ltr'];

export function getFinancialYearFromDate(dateStr: string): string {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '2026-27';
  const month = d.getMonth() + 1;
  const year = d.getFullYear();
  const startYear = month >= 4 ? year : year - 1;
  const endYearShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endYearShort}`;
}

export const AVAILABLE_FINANCIAL_YEARS = ['2024-25', '2025-26', '2026-27', '2027-28'];
