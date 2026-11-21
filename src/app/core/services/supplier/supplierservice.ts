import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Supplier, SupplierAccountOption, SupplierSave } from '../../../shared/interfaces/supplier';
import { environment } from '../../environments/environment';
import { SupplierStatus } from '../../../shared/interfaces/supplier-status';
import { SupplierType } from '../../../shared/interfaces/supplier-type';

@Injectable({
  providedIn: 'root',
})
export class Supplierservice {
  private readonly httpClient = inject(HttpClient)

  getSuppliers(): Observable<Supplier[]> {
    return this.httpClient.get<Supplier[]>(`${environment.baseUrl}/api/suppliers`);
  }

  getSupplier(id: number): Observable<Supplier> {
    return this.httpClient.get<Supplier>(`${environment.baseUrl}/api/suppliers/${id}`);
  }

  addSupplier(supplier: SupplierSave): Observable<Supplier> {
    return this.httpClient.post<Supplier>(`${environment.baseUrl}/api/suppliers`, supplier);
  }

  updateSupplier(supplier: SupplierSave): Observable<Supplier> {
    return this.httpClient.put<Supplier>(`${environment.baseUrl}/api/suppliers/`, supplier);
  }

  deleteSupplier(id: number): Observable<void> {
    return this.httpClient.delete<void>(`${environment.baseUrl}/api/suppliers/${id}`);
  }

  // Accounts the supplier form can link to (needs the suppliers permission)
  getAccountOptions(): Observable<SupplierAccountOption[]> {
    return this.httpClient.get<SupplierAccountOption[]>(`${environment.baseUrl}/api/suppliers/accounts`);
  }

  getSupplierStatus(): Observable<SupplierStatus[]> {
    return this.httpClient.get<SupplierStatus[]>(`${environment.baseUrl}/api/suppliers/supplierstatus`);
  }

  getSupplierTypes(): Observable<SupplierType[]> {
    return this.httpClient.get<SupplierType[]>(`${environment.baseUrl}/api/suppliers/suppliertype`);
  }

  // Supplier types screen: changes return the list again
  saveSupplierType(t: SupplierType): Observable<SupplierType[]> {
    return t.supplierTypeId
      ? this.httpClient.put<SupplierType[]>(`${environment.baseUrl}/api/suppliers/suppliertype/${t.supplierTypeId}`, t)
      : this.httpClient.post<SupplierType[]>(`${environment.baseUrl}/api/suppliers/suppliertype`, t);
  }

  deleteSupplierType(id: number): Observable<SupplierType[]> {
    return this.httpClient.delete<SupplierType[]>(`${environment.baseUrl}/api/suppliers/suppliertype/${id}`);
  }

}
