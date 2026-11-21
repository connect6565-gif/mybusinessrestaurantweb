import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

// The home page dashboard (api/dashboard), for the user's locations. A part the user's pages do not
// allow is null.
export interface Dashboard {
  sales: DashboardSales | null;
  pendingOnlineOrders: number | null;
  receivables: { outstanding: number; overdue: number; overdueCount: number } | null;
  stock: { value: number; lowStock: number; outOfStock: number } | null;
  openPurchaseOrders: number | null;
}

export interface DashboardSales {
  today: number;
  todayCount: number;
  yesterday: number;
  month: number;
  monthCount: number;
  lastMonth: number;
  todayReturns: number;
  monthReturns: number;
  days: { date: string; amount: number; sales: number }[];                       // the last 14 days
  topProducts: { productId: number; productName: string | null; quantity: number; amount: number }[];
  locations: { locationId: number; locationName: string | null; amount: number; sales: number }[];
}

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly http = inject(HttpClient);

  get(): Observable<Dashboard> {
    return this.http.get<Dashboard>(`${environment.baseUrl}/api/dashboard`);
  }
}
