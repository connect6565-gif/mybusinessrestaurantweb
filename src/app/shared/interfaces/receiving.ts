import { ReceivingDetail } from './receiving-detail';

export interface Receiving {
  receivingId: number;
  receivingCode: string;
  receivingDate: string;
  receivingStatusId: number;
  receivingTypeId: number;
  poId?: number | null;
  paymentTypeId: number;
  supplierId: number;
  locationId: number;
  invoiceNumber?: string | null;
  totalCost: number;
  totalSell: number;
  receivingDiscountPercent: number;
  receivingDiscountAmount: number;
  receivingNote?: string | null;
  currencyId?: number | null;        // null: the local currency
  exchangeRate?: number | null;      // one unit in the local currency
  userId?: string;
  details: ReceivingDetail[];
}
