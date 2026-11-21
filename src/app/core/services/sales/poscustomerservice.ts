import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { LoyaltyPosMember } from '../../../shared/interfaces/loyalty';
import { MyAccountPoints } from '../../../shared/interfaces/my-account';

// The POS customer account view (api/poscustomers/{id}/account): the sale's customer with their totals, membership,
// latest orders (the cashier's locations) and points history
export interface PosCustomerAccount {
  customerId: number;
  customerName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  customerSince: string | null;
  isActive: boolean;
  orderCount: number;
  totalSpent: number;             // the orders less what was returned
  lastOrderDate: string | null;
  member: LoyaltyPosMember | null;
  orders: PosCustomerOrder[];
  points: MyAccountPoints[];
}

export interface PosCustomerOrder {
  orderId: number;
  orderDate: string;
  orderTypeId: number;            // 1 in store, 2 online
  orderStatusId: number;
  paymentStatusId: number;
  totalAmount: number;
  itemCount: number;
  locationId: number;
  locationName: string | null;
  returnedAmount: number;
}

// An order's lines and payments (api/orders/{id}/details)
export interface PosOrderDetails {
  orderId: number;
  lines: { productNameEn: string | null; productNameAr: string | null; quantity: number; unitPrice: number; discountAmount: number; lineTotal: number }[];
  payments: { paymentMethodNameEn: string | null; paymentMethodNameAr: string | null; amountPaid: number }[];
}

@Injectable({
  providedIn: 'root',
})
export class PosCustomerService {
  private readonly http = inject(HttpClient);

  account(customerId: number): Observable<PosCustomerAccount> {
    return this.http.get<PosCustomerAccount>(`${environment.baseUrl}/api/poscustomers/${customerId}/account`);
  }

  orderDetails(orderId: number): Observable<PosOrderDetails> {
    return this.http.get<PosOrderDetails>(`${environment.baseUrl}/api/orders/${orderId}/details`);
  }
}
