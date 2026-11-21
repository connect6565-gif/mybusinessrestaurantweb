// Voucher periods (fixed): every voucher is a normal entry, an opening balance or a closing entry
export const VOUCHER_PERIODS = [1, 2, 3] as const;   // 1 Normal, 2 Opening, 3 Closing (i18n voucher.periods.<id>)

// Accounting > Voucher types: JV, RV, PV and any added; the prefix starts the voucher codes (JV-2026-000001)
export interface VoucherTypeItem {
  voucherTypeId: number;
  prefixCode: string;
  nameEn: string;
  nameAr: string;
  name?: string | null;       // in the user's language (read)
  isActive: boolean;
  voucherCount?: number;      // vouchers of the type (read): it cannot be deleted and its prefix is fixed
}

// Type 1 (Journal Voucher) is the one the system's vouchers use: it stays active and cannot be deleted
export const SYSTEM_VOUCHER_TYPE_ID = 1;
// Receipt (2) and payment (3) vouchers have pages of their own (Accounting > Receipt / Payment vouchers); every
// other type is entered on the journal voucher page
export const RECEIPT_VOUCHER_TYPE_ID = 2;
export const PAYMENT_VOUCHER_TYPE_ID = 3;
export const CASH_VOUCHER_TYPE_IDS = [RECEIPT_VOUCHER_TYPE_ID, PAYMENT_VOUCHER_TYPE_ID];

// A payment method's voucher settings (Settings > Receipt & payment vouchers): offered on receipt / payment vouchers,
// and the account type of the cash / bank accounts offered for it (null: any posting account)
export interface VoucherPaymentMethod {
  paymentMethodId: number;
  nameEn?: string | null;
  nameAr?: string | null;
  name?: string | null;          // in the user's language (read)
  isVoucherEnabled: boolean;
  receiptAccountTypeId?: number | null;
  paymentAccountTypeId?: number | null;
  voucherSortOrder: number;
  isCheque?: boolean;            // vouchers paid by it have a cheque no., date and payee (payment vouchers print the cheque)
  voucherCount?: number;
}

// The cheque book of a bank account (Settings > Cheque numbers): numbered automatically or typed on each voucher
export interface ChequeSequence {
  accountId: number;
  accountCode?: string | null;
  accountName?: string | null;
  isSetUp?: boolean;
  isAuto: boolean;
  nextNumber: number;          // the next physical cheque
  digits: number;              // zeros in front (0 = none)
  lastChequeNo?: string | null;
}

// The next cheque number as it will be printed
export function formatChequeNo(n: number, digits: number): string {
  const s = String(Math.trunc(n));
  return digits > 0 && s.length < digits ? s.padStart(digits, '0') : s;
}

// A cheque layout (Accounting > Settings > Cheque layouts): the size of a bank's cheque and the fields printed on it,
// placed over the physical cheque (millimetres from its top-left corner)
export interface ChequeLayout {
  chequeLayoutId: number;
  name: string;
  widthMm: number;
  heightMm: number;
  offsetXMm: number;            // moves every field (printer margins)
  offsetYMm: number;
  fontSize: number;             // points: the fields without their own size
  isDefault: boolean;
  isActive: boolean;
  hasBackground?: boolean;      // a scan of the real cheque (designer and test print only)
  accountIds: number[];         // the bank accounts whose cheques use it
  fields: ChequeField[];
}

export type ChequeFieldType = 'date' | 'day' | 'month' | 'year' | 'payee' | 'amount' | 'words' | 'acPayee'
  | 'chequeNo' | 'voucherCode' | 'description' | 'company' | 'currency' | 'text';
export const CHEQUE_FIELD_TYPES: ChequeFieldType[] =
  ['date', 'day', 'month', 'year', 'payee', 'amount', 'words', 'acPayee', 'chequeNo', 'voucherCode', 'description', 'company', 'currency', 'text'];

export interface ChequeField {
  id: string;
  type: ChequeFieldType;
  x: number; y: number; w: number; h: number;
  fontSize?: number | null;     // null: the layout's
  bold?: boolean;
  align?: 'start' | 'center' | 'end';
  letterSpacing?: number;       // em: spreads the characters (boxed dates and numbers)
  lang?: 'auto' | 'ar' | 'en';  // words / A/C payee
  format?: string;              // date
  stars?: boolean;              // amount: **1,234.500**
  lines?: boolean;              // a line above and below (the A/C payee crossing)
  text?: string | null;         // text: what it prints; A/C payee: another wording
  prefix?: string | null;
  suffix?: string | null;
}
export const CHEQUE_DATE_FORMATS = ['dd-MM-yyyy', 'dd/MM/yyyy', 'dd.MM.yyyy', 'ddMMyyyy', 'dd MM yyyy', 'yyyy-MM-dd'];

// A file kept with a voucher
export interface VoucherAttachment {
  attachmentId: number;
  voucherId: number;
  fileName: string;
  contentType?: string | null;
  sizeBytes: number;
  uploadedByName?: string | null;
  uploadedAt: string;
}
