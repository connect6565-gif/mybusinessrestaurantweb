import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { HeldOrder, HeldOrderSave, OrderDto, OrderSearch, PaymentMethod } from '../../../shared/dto/order-dto';
import { environment } from '../../environments/environment';
import { OrderDetailsView } from '../../../shared/dto/order-details';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class Order {

  private readonly httpClient = inject(HttpClient);

  saveOrder(order: OrderDto): Observable<{ id: number, message: string }> {
    return this.httpClient.post<{ id: number, message: string }>(`${environment.baseUrl}/api/orders`, order);
  }

  // Payment methods offered at the till (Cash, CreditCard)
  getPaymentMethods(): Observable<PaymentMethod[]> {
    return this.httpClient.get<PaymentMethod[]>(`${environment.baseUrl}/api/orders/payment-methods`);
  }

  // Online order: 3 Processing, 4 Shipped, 5 Delivered (forward only; delivered once paid)
  setOrderStatus(orderId: number, statusId: number): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/orders/${orderId}/status`, { statusId });
  }

  // The courier handed in the cash of a cash-on-delivery order: paid and delivered, on the user's X / Z
  collectCashOnDelivery(orderId: number): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/orders/${orderId}/collect-cod`, {});
  }

  // One order with its lines and payments (order details page)
  getOrderDetails(orderId: number): Observable<OrderDetailsView> {
    return this.httpClient.get<OrderDetailsView>(`${environment.baseUrl}/api/orders/${orderId}/details`);
  }

  // Orders of the user's locations matching the filters, newest first (up to 500)
  searchOrders(filters: OrderSearch): Observable<any[]> {
    return this.httpClient.post<any[]>(`${environment.baseUrl}/api/orders/search`, filters);
  }

  getOrders(): Observable<Order[]> {
    return this.httpClient.get<Order[]>(`${environment.baseUrl}/api/orders`);
  }

  // ---- POS held orders (no stock or payment until the resumed cart is saved) ----
  getHeldOrders(locationId: number): Observable<HeldOrder[]> {
    return this.httpClient.get<HeldOrder[]>(`${environment.baseUrl}/api/orders/held`, { params: { locationId } });
  }

  holdOrder(held: HeldOrderSave): Observable<{ id: number }> {
    return this.httpClient.post<{ id: number }>(`${environment.baseUrl}/api/orders/held`, held);
  }

  // Removes the held order and returns it with its cart (404 if another till resumed it first)
  takeHeldOrder(heldOrderId: number): Observable<HeldOrder> {
    return this.httpClient.post<HeldOrder>(`${environment.baseUrl}/api/orders/held/${heldOrderId}/take`, {});
  }

  discardHeldOrder(heldOrderId: number): Observable<any> {
    return this.httpClient.delete(`${environment.baseUrl}/api/orders/held/${heldOrderId}`);
  }

  // 80 mm POS receipt as a PDF; lang = 'ar' or 'en'
  getReceipt(orderId: number, lang: string): Observable<Blob> {
    return this.httpClient.get(`${environment.baseUrl}/api/orders/${orderId}/receipt`, {
      params: { lang },
      responseType: 'blob'
    });
  }

  // Status -> Cancelled; the POS sale goes back into the location's stock
  cancelOrder(orderId: number): Observable<{ message: string }> {
    return this.httpClient.post<{ message: string }>(`${environment.baseUrl}/api/orders/${orderId}/cancel`, {});
  }

  // Returns the sale to stock, then removes the order (refused when it has payments)
  deleteOrder(orderId: number): Observable<{ message: string }> {
    return this.httpClient.delete<{ message: string }>(`${environment.baseUrl}/api/orders/${orderId}`);
  }

}
