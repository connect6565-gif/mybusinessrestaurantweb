import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ICustomer } from '../../../shared/interfaces/customer';
import { environment } from '../../environments/environment';

// The shop account a customer belongs to, or a possible match (an account with the same email)
export interface CustomerAccountLink {
    customerId: number;
    userId: string | null;
    accountEmail: string | null;
    accountName: string | null;
    matchUserId: string | null;
    matchEmail: string | null;
    matchName: string | null;
}

export interface ShopAccount {
    userId: string;
    email: string | null;
    userFullName: string | null;
    phoneNumber: string | null;
    linkedCustomerId: number | null;     // the customer record the account has now
    linkedCustomerName: string | null;
}

@Injectable({
    providedIn: 'root',
})
export class Customerservice {

    private readonly httpClient = inject(HttpClient);

    /**
     * Get all customers
     */
    customerGetAll(): Observable<ICustomer[]> {
        return this.httpClient.get<ICustomer[]>(`${environment.baseUrl}/api/customers`);
    }

    /**
     * Get customer by ID
     */
    customerGetById(id: number): Observable<ICustomer> {
        return this.httpClient.get<ICustomer>(`${environment.baseUrl}/api/customers/${id}`);
    }

    /**
     * Create a new customer
     */
    customerInsert(customer: ICustomer): Observable<ICustomer> {
        debugger;
        return this.httpClient.post<ICustomer>(`${environment.baseUrl}/api/customers`, customer);
    }

    /**
     * Update an existing customer
     */
    customerUpdate(id: number, customer: ICustomer): Observable<ICustomer> {
        return this.httpClient.put<ICustomer>(`${environment.baseUrl}/api/customers/${id}`, customer);
    }

    /**
     * Delete a customer
     */
    customerDelete(id: number): Observable<void> {
        return this.httpClient.delete<void>(`${environment.baseUrl}/api/customers/${id}`);
    }

    // ---- Shop accounts: every account has one customer record ----
    getAccountLinks(): Observable<CustomerAccountLink[]> {
        return this.httpClient.get<CustomerAccountLink[]>(`${environment.baseUrl}/api/customers/accounts`);
    }

    searchShopAccounts(q: string): Observable<ShopAccount[]> {
        return this.httpClient.get<ShopAccount[]>(`${environment.baseUrl}/api/customers/shop-accounts`, { params: { q } });
    }

    // The account's own record is merged into this customer (its orders and returns move over)
    linkAccount(customerId: number, userId: string): Observable<any> {
        return this.httpClient.post(`${environment.baseUrl}/api/customers/${customerId}/link-account`, { userId });
    }

    unlinkAccount(customerId: number): Observable<any> {
        return this.httpClient.post(`${environment.baseUrl}/api/customers/${customerId}/unlink-account`, {});
    }
}
