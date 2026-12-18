import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

// ---- Wholesale credit sales. Status of invoices and receipts: 1 Saved, 2 Posted, 3 Cancelled. ----

export interface PriceLevel {
  priceLevelId: number;
  priceLevelNameAr: string | null;
  priceLevelNameEn: string | null;
  priceLevelName?: string | null;   // in the user's language
  isActive: boolean;
  sortOrder: number;
  customers?: number;
  products?: number;
}

export interface ProductUnitPrice {
  unitId: number;
  priceLevelId: number;
  price: number | null;             // null = no price on the level (the unit's sell price applies)
}

// One product unit on the wholesale prices page, with its price on the chosen list
export interface PriceListRow {
  productId: number;
  productName: string | null;
  productActive: boolean;
  categoryId: number | null;
  categoryName: string | null;
  unitId: number;
  unitName: string | null;
  factor: number;
  barcode: string | null;
  unitPurchasePrice: number;
  unitSell: number;
  price: number | null;             // null = no price on the list (the sell price applies)
}

export interface ProductLevelPrices {
  levels: PriceLevel[];
  prices: ProductUnitPrice[];
}

// A customer's credit: the settings and where it stands
export interface CustomerCredit {
  customerId: number;
  customerName: string | null;
  customerStatusId: number | null;
  priceLevelId: number | null;
  priceLevelName: string | null;
  allowCredit: boolean;
  creditLimit: number | null;       // null = no limit
  paymentTermDays: number | null;
  accountId: number | null;         // null = the location's Receivables account
  accountCode: string | null;
  accountName: string | null;
  balance: number;                  // posted invoices still owed
  overdueAmount: number;
  overdueInvoices: number;
  oldestDue: string | null;
  available: number | null;         // limit - balance (null = no limit)
  savedInvoices: number;            // saved, not yet posted
}

export interface CustomerCreditSave {
  priceLevelId: number | null;
  allowCredit: boolean;
  creditLimit: number | null;
  paymentTermDays: number | null;
  accountId: number | null;
}

export interface AccountOption {
  accountId: number;
  accountCode: string | null;
  accountNameEn: string | null;
  accountNameAr: string | null;
}

// A product's unit for the invoice: the customer's level price (else the sell price) and the stock
export interface InvoicePrice {
  productId: number;
  productName: string | null;
  unitId: number;
  unitName: string | null;
  factor: number;
  barcode: string | null;
  unitSell: number;
  levelPrice: number | null;
  price: number;
  onHandBase: number;
  isKilogram: boolean;
  taxRate?: number;          // percent; 0 while taxes are off
}

export interface SalesInvoiceLineInput {
  itemId: number;
  unitId: number;
  quantity: number;
  unitPrice: number;
  discountPercent: number | null;
  discountAmount: number | null;
}

export interface SalesInvoiceSave {
  invoiceDate: string | null;
  dueDate: string | null;           // null = invoice date + the customer's terms
  customerId: number;
  locationId: number;
  customerReference: string | null;
  discountPercent: number | null;
  discountAmount: number | null;
  note: string | null;
  paymentType: PaymentType;
  paymentMethodId: number | null;     // CASH: how it was paid
  paymentReference: string | null;    // CASH: cheque / transfer number ...
  lines: SalesInvoiceLineInput[];
  serials?: { itemId: number; serialNo: string }[];   // products tracked by serial: the units that leave
  salesRepId?: number | null;          // the sales rep (Sales > Sales reps)
}

// CREDIT: the customer owes it until receipts pay it; CASH: paid when posted (a receipt is made for it)
export type PaymentType = 'CREDIT' | 'CASH';

export interface SalesInvoiceLine {
  serialNumber: number;
  itemId: number;
  productName: string | null;
  unitId: number;
  unitName: string | null;
  barcode: string | null;
  factor: number;
  quantity: number;
  unitPrice: number;
  discountPercent: number | null;
  discountAmount: number;
  lineTotal: number;
  taxRate?: number | null;
  taxAmount?: number;
  unitCost: number | null;
  isKilogram: boolean;
  onHandBase: number;
}

export interface SalesInvoice {
  invoiceId: number;
  invoiceCode: string;
  invoiceDate: string;
  dueDate: string;
  customerId: number;
  customerName: string | null;
  customerPhone: string | null;
  locationId: number;
  locationName: string | null;
  priceLevelId: number | null;
  priceLevelName: string | null;
  statusId: number;
  customerReference: string | null;
  subTotal: number;
  lineDiscount: number;
  discountPercent: number | null;
  discountAmount: number;
  totalAmount: number;
  taxAmount?: number;          // 0 when taxes were off
  taxIncluded?: boolean | null; // true inside the prices, false added on top, null off
  paymentType: PaymentType;
  paymentMethodId: number | null;
  paymentMethodName: string | null;
  paymentReference: string | null;
  receiptId: number | null;          // CASH, posted: the receipt that paid it
  paymentReceiptCode: string | null;
  costAmount: number | null;
  paid: number;
  returned?: number;                 // posted returns given back on credit
  outstanding: number;
  note: string | null;
  isPostedToAccounting: boolean;
  createdByName: string | null;
  createdAt: string;
  updatedByName: string | null;
  updatedAt: string | null;
  postedByName: string | null;
  postedAt: string | null;
  salesRepId?: number | null;
  salesRepCode?: string | null;
  salesRepName?: string | null;
  lines: SalesInvoiceLine[];
  serials?: { itemId: number; serialNo: string }[];
  receipts: { receiptId: number; receiptCode: string; receiptDate: string; statusId: number; amount: number }[];
  returns?: { returnId: number; returnCode: string; returnDate: string; statusId: number; refundType: RefundType; totalAmount: number }[];
}

export interface SalesInvoiceListItem {
  invoiceId: number;
  invoiceCode: string;
  invoiceDate: string;
  dueDate: string;
  customerId: number;
  customerName: string | null;
  locationId: number;
  locationName: string | null;
  statusId: number;
  paymentType: PaymentType;
  totalAmount: number;
  paid: number;
  outstanding: number;
  isOverdue: boolean;
  customerReference: string | null;
  createdByName: string | null;
  salesRepId?: number | null;
  salesRepName?: string | null;
}

export interface DocumentSearch {
  dateFrom?: string | null;
  dateTo?: string | null;
  locationId?: number | null;
  customerId?: number | null;
  statusId?: number | null;
  onlyOpen?: boolean;
  search?: string | null;
  salesRepId?: number | null;       // sales invoices: one rep's
}

// Sales > Sales reps (api/salesreps): who made a sales invoice
export interface SalesRep {
  salesRepId: number;
  repCode: string | null;
  nameEn: string | null;
  nameAr: string | null;
  name?: string | null;             // in the user's language
  phone: string | null;
  employeeId: number | null;        // an HR employee, when the rep is one
  employeeCode?: string | null;
  employeeName?: string | null;
  isActive: boolean;
  invoices: number;                 // invoices naming the rep (then it can only be made inactive)
}

export interface ReceiptMethod {
  paymentMethodId: number;
  nameEn: string | null;
  name: string | null;
}

export interface OpenInvoice {
  invoiceId: number;
  invoiceCode: string;
  invoiceDate: string;
  dueDate: string;
  totalAmount: number;
  paid: number;
  outstanding: number;
  pending: number;        // allocated by other saved receipts
  thisReceipt: number;    // allocated by the receipt being edited
  isOverdue: boolean;
}

export interface ReceiptAllocation {
  invoiceId: number;
  invoiceCode?: string | null;
  invoiceDate?: string | null;
  dueDate?: string | null;
  totalAmount?: number | null;
  amount: number;
}

export interface CustomerReceiptSave {
  receiptDate: string | null;
  customerId: number;
  locationId: number;
  paymentMethodId: number;
  amount: number;
  reference: string | null;
  note: string | null;
  allocations: ReceiptAllocation[];
}

export interface CustomerReceipt {
  receiptId: number;
  receiptCode: string;
  receiptDate: string;
  customerId: number;
  customerName: string | null;
  locationId: number;
  locationName: string | null;
  paymentMethodId: number;
  paymentMethodName: string | null;
  amount: number;
  reference: string | null;
  statusId: number;
  note: string | null;
  isPostedToAccounting: boolean;
  createdByName: string | null;
  createdAt: string;
  postedByName: string | null;
  postedAt: string | null;
  allocations: ReceiptAllocation[];
}

export interface CustomerReceiptListItem {
  receiptId: number;
  receiptCode: string;
  receiptDate: string;
  customerId: number;
  customerName: string | null;
  locationId: number;
  locationName: string | null;
  paymentMethodName: string | null;
  amount: number;
  reference: string | null;
  statusId: number;
  invoices: number;
  createdByName: string | null;
}

// ---- Sales invoice returns (api/salesinvoicereturns): items of a posted invoice that come back. CREDIT: the invoice
// owes less (never below 0); CASH: the money is paid back with a payment method. The amounts are the server's. ----
export type RefundType = 'CREDIT' | 'CASH';

export interface InvoiceReturnSourceLine {
  invoiceSerialNumber: number;
  itemId: number;
  productName: string | null;
  unitId: number;
  unitName: string | null;
  barcode: string | null;
  factor: number;
  soldQuantity: number;
  unitPrice: number;
  invoiceLineTotal: number;
  returnedQuantity: number;          // by the other saved / posted returns
  leftQuantity: number;
  isKilogram: boolean;
}

export interface InvoiceReturnSource {
  invoiceId: number;
  invoiceCode: string;
  invoiceDate: string;
  statusId: number;
  customerId: number;
  customerName: string | null;
  locationId: number;
  locationName: string | null;
  paymentType: PaymentType;
  totalAmount: number;
  taxAmount: number;
  taxIncluded: boolean | null;
  paid: number;
  returned: number;
  outstanding: number;
  lines: InvoiceReturnSourceLine[];
}

// invoiceId null: a return without an invoice (customerId, locationId and the items with their price and discount)
export interface InvoiceReturnSave {
  returnDate: string | null;
  invoiceId: number | null;
  customerId?: number | null;
  locationId?: number | null;
  refundType: RefundType;
  paymentMethodId: number | null;
  paymentReference: string | null;
  reason: string | null;
  lines: { invoiceSerialNumber?: number | null; quantity: number; itemId?: number | null; unitId?: number | null;
           unitPrice?: number | null; discountAmount?: number | null }[];
}

export interface InvoiceReturnPreview {
  subTotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  // lineNo: the line's place (1-based) in the lines sent
  lines: { lineNo: number; invoiceSerialNumber: number | null; quantity: number; gross: number; lineTotal: number; taxAmount: number }[];
}

export interface InvoiceReturnLine {
  serialNumber: number;
  invoiceSerialNumber: number | null;
  itemId: number;
  productName: string | null;
  unitId: number;
  unitName: string | null;
  barcode: string | null;
  factor: number;
  quantity: number;
  unitPrice: number;
  discountAmount: number;
  taxRate: number | null;
  taxAmount: number;
  lineTotal: number;
  unitCost: number | null;
  isKilogram: boolean;
}

export interface InvoiceReturn {
  returnId: number;
  returnCode: string;
  returnDate: string;
  invoiceId: number | null;          // null: without an invoice
  invoiceCode: string | null;
  invoiceDate: string | null;
  invoicePaymentType: PaymentType;
  invoiceTotal: number;
  invoiceOutstanding: number;
  customerId: number;
  customerName: string | null;
  locationId: number;
  locationName: string | null;
  statusId: number;
  refundType: RefundType;
  paymentMethodId: number | null;
  paymentMethodName: string | null;
  paymentReference: string | null;
  reason: string | null;
  subTotal: number;
  discountAmount: number;
  taxAmount: number;
  taxIncluded: boolean | null;
  totalAmount: number;
  costAmount: number | null;
  isPostedToAccounting: boolean;
  createdByName: string | null;
  createdAt: string;
  updatedByName: string | null;
  updatedAt: string | null;
  postedByName: string | null;
  postedAt: string | null;
  lines: InvoiceReturnLine[];
}

export interface InvoiceReturnListItem {
  returnId: number;
  returnCode: string;
  returnDate: string;
  invoiceId: number | null;
  invoiceCode: string | null;
  customerId: number;
  customerName: string | null;
  locationId: number;
  locationName: string | null;
  statusId: number;
  refundType: RefundType;
  paymentMethodName: string | null;
  totalAmount: number;
  reason: string | null;
  createdByName: string | null;
}

export interface InvoiceReturnSearch {
  dateFrom?: string | null;
  dateTo?: string | null;
  locationId?: number | null;
  customerId?: number | null;
  statusId?: number | null;
  invoiceId?: number | null;
  search?: string | null;
}

// Sales > Sales invoices (api/salesinvoices), Customer receipts (api/customerreceipts),
// Products > Price levels (api/pricelevels) and the customer's credit (api/customercredit)
@Injectable({
  providedIn: 'root',
})
export class SalesInvoiceService {
  private readonly httpClient = inject(HttpClient);
  private readonly base = environment.baseUrl;

  // ---- Price levels ----
  priceLevels(): Observable<PriceLevel[]> {
    return this.httpClient.get<PriceLevel[]>(`${this.base}/api/pricelevels`);
  }

  savePriceLevel(l: PriceLevel): Observable<PriceLevel[]> {
    return l.priceLevelId
      ? this.httpClient.put<PriceLevel[]>(`${this.base}/api/pricelevels/${l.priceLevelId}`, l)
      : this.httpClient.post<PriceLevel[]>(`${this.base}/api/pricelevels`, l);
  }

  deletePriceLevel(id: number): Observable<PriceLevel[]> {
    return this.httpClient.delete<PriceLevel[]>(`${this.base}/api/pricelevels/${id}`);
  }

  // Wholesale prices page: every product unit with its price on the list; saving returns the list again
  listPrices(priceLevelId: number): Observable<PriceListRow[]> {
    return this.httpClient.get<PriceListRow[]>(`${this.base}/api/pricelevels/${priceLevelId}/prices`);
  }

  saveListPrices(priceLevelId: number, prices: { productId: number; unitId: number; price: number | null }[]): Observable<PriceListRow[]> {
    return this.httpClient.put<PriceListRow[]>(`${this.base}/api/pricelevels/${priceLevelId}/prices`, prices);
  }

  productPrices(productId: number): Observable<ProductLevelPrices> {
    return this.httpClient.get<ProductLevelPrices>(`${this.base}/api/pricelevels/product/${productId}`);
  }

  saveProductPrices(productId: number, prices: ProductUnitPrice[]): Observable<ProductLevelPrices> {
    return this.httpClient.put<ProductLevelPrices>(`${this.base}/api/pricelevels/product/${productId}`, prices);
  }

  // ---- Customer credit ----
  credit(customerId: number): Observable<CustomerCredit> {
    return this.httpClient.get<CustomerCredit>(`${this.base}/api/customercredit/${customerId}`);
  }

  saveCredit(customerId: number, dto: CustomerCreditSave): Observable<CustomerCredit> {
    return this.httpClient.put<CustomerCredit>(`${this.base}/api/customercredit/${customerId}`, dto);
  }

  creditAccountOptions(): Observable<AccountOption[]> {
    return this.httpClient.get<AccountOption[]>(`${this.base}/api/customercredit/accountoptions`);
  }

  // ---- Sales reps ----
  salesReps(): Observable<SalesRep[]> {
    return this.httpClient.get<SalesRep[]>(`${this.base}/api/salesreps`);
  }

  saveSalesRep(r: SalesRep): Observable<SalesRep[]> {
    return r.salesRepId
      ? this.httpClient.put<SalesRep[]>(`${this.base}/api/salesreps/${r.salesRepId}`, r)
      : this.httpClient.post<SalesRep[]>(`${this.base}/api/salesreps`, r);
  }

  deleteSalesRep(id: number): Observable<SalesRep[]> {
    return this.httpClient.delete<SalesRep[]>(`${this.base}/api/salesreps/${id}`);
  }

  // ---- Sales invoices ----
  searchInvoices(filter: DocumentSearch): Observable<SalesInvoiceListItem[]> {
    return this.httpClient.post<SalesInvoiceListItem[]>(`${this.base}/api/salesinvoices/search`, filter);
  }

  getInvoice(id: number): Observable<SalesInvoice> {
    return this.httpClient.get<SalesInvoice>(`${this.base}/api/salesinvoices/${id}`);
  }

  saveInvoice(id: number, dto: SalesInvoiceSave): Observable<SalesInvoice> {
    return id
      ? this.httpClient.put<SalesInvoice>(`${this.base}/api/salesinvoices/${id}`, dto)
      : this.httpClient.post<SalesInvoice>(`${this.base}/api/salesinvoices`, dto);
  }

  invoiceAction(id: number, action: 'post' | 'unpost' | 'cancel'): Observable<SalesInvoice> {
    return this.httpClient.post<SalesInvoice>(`${this.base}/api/salesinvoices/${id}/${action}`, {});
  }

  printInvoice(id: number, lang: string): Observable<Blob> {
    return this.httpClient.get(`${this.base}/api/salesinvoices/${id}/print`, { params: { lang }, responseType: 'blob' });
  }

  // ---- Lines from Excel: the template, and the rows of a file (the page matches them; nothing is saved) ----
  invoiceImportTemplate(lang: string): Observable<Blob> {
    return this.httpClient.get(`${this.base}/api/salesinvoices/import/template`, { params: { lang }, responseType: 'blob' });
  }

  invoiceImportRead(file: File): Observable<{ rows: string[][] }> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.httpClient.post<{ rows: string[][] }>(`${this.base}/api/salesinvoices/import/read`, form);
  }

  invoicePrices(productId: number, customerId: number | null, locationId: number | null): Observable<InvoicePrice[]> {
    const params: Record<string, string> = { productId: String(productId) };
    if (customerId) params['customerId'] = String(customerId);
    if (locationId) params['locationId'] = String(locationId);
    return this.httpClient.get<InvoicePrice[]>(`${this.base}/api/salesinvoices/prices`, { params });
  }

  invoiceCredit(customerId: number): Observable<CustomerCredit> {
    return this.httpClient.get<CustomerCredit>(`${this.base}/api/salesinvoices/credit/${customerId}`);
  }

  // ---- Customer receipts ----
  searchReceipts(filter: DocumentSearch): Observable<CustomerReceiptListItem[]> {
    return this.httpClient.post<CustomerReceiptListItem[]>(`${this.base}/api/customerreceipts/search`, filter);
  }

  getReceipt(id: number): Observable<CustomerReceipt> {
    return this.httpClient.get<CustomerReceipt>(`${this.base}/api/customerreceipts/${id}`);
  }

  saveReceipt(id: number, dto: CustomerReceiptSave): Observable<CustomerReceipt> {
    return id
      ? this.httpClient.put<CustomerReceipt>(`${this.base}/api/customerreceipts/${id}`, dto)
      : this.httpClient.post<CustomerReceipt>(`${this.base}/api/customerreceipts`, dto);
  }

  receiptAction(id: number, action: 'post' | 'unpost' | 'cancel'): Observable<CustomerReceipt> {
    return this.httpClient.post<CustomerReceipt>(`${this.base}/api/customerreceipts/${id}/${action}`, {});
  }

  printReceipt(id: number, lang: string): Observable<Blob> {
    return this.httpClient.get(`${this.base}/api/customerreceipts/${id}/print`, { params: { lang }, responseType: 'blob' });
  }

  receiptMethods(): Observable<ReceiptMethod[]> {
    return this.httpClient.get<ReceiptMethod[]>(`${this.base}/api/customerreceipts/methods`);
  }

  openInvoices(customerId: number, receiptId: number | null): Observable<OpenInvoice[]> {
    const params: Record<string, string> = receiptId ? { receiptId: String(receiptId) } : {};
    return this.httpClient.get<OpenInvoice[]>(`${this.base}/api/customerreceipts/openinvoices/${customerId}`, { params });
  }

  // ---- Sales invoice returns ----
  searchInvoiceReturns(filter: InvoiceReturnSearch): Observable<InvoiceReturnListItem[]> {
    return this.httpClient.post<InvoiceReturnListItem[]>(`${this.base}/api/salesinvoicereturns/search`, filter);
  }

  // The invoice with what can still come back of each line (returnId: a saved return's own lines count as left)
  invoiceReturnSource(invoiceId: number, returnId: number | null): Observable<InvoiceReturnSource> {
    const params: Record<string, string> = { invoiceId: String(invoiceId) };
    if (returnId) params['returnId'] = String(returnId);
    return this.httpClient.get<InvoiceReturnSource>(`${this.base}/api/salesinvoicereturns/source`, { params });
  }

  previewInvoiceReturn(returnId: number, dto: InvoiceReturnSave): Observable<InvoiceReturnPreview> {
    return this.httpClient.post<InvoiceReturnPreview>(`${this.base}/api/salesinvoicereturns/preview`, dto, { params: { returnId: String(returnId) } });
  }

  getInvoiceReturn(id: number): Observable<InvoiceReturn> {
    return this.httpClient.get<InvoiceReturn>(`${this.base}/api/salesinvoicereturns/${id}`);
  }

  saveInvoiceReturn(id: number, dto: InvoiceReturnSave): Observable<InvoiceReturn> {
    return id
      ? this.httpClient.put<InvoiceReturn>(`${this.base}/api/salesinvoicereturns/${id}`, dto)
      : this.httpClient.post<InvoiceReturn>(`${this.base}/api/salesinvoicereturns`, dto);
  }

  invoiceReturnAction(id: number, action: 'post' | 'unpost' | 'cancel'): Observable<InvoiceReturn> {
    return this.httpClient.post<InvoiceReturn>(`${this.base}/api/salesinvoicereturns/${id}/${action}`, {});
  }

  printInvoiceReturn(id: number, lang: string): Observable<Blob> {
    return this.httpClient.get(`${this.base}/api/salesinvoicereturns/${id}/print`, { params: { lang }, responseType: 'blob' });
  }
}
