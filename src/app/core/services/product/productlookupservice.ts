import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Country, MeasurementUnit, ProductNature, ProductType, UnitTypeItem } from '../../../shared/interfaces/product-lookups';

// Countries of origin, product types (fixed, read only) and product natures (api/lookups). Changes return the whole list again.
@Injectable({
  providedIn: 'root',
})
export class ProductLookupService {
  private readonly httpClient = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/lookups`;

  countries(): Observable<Country[]> {
    return this.httpClient.get<Country[]>(`${this.url}/countries`);
  }

  saveCountry(c: Country): Observable<Country[]> {
    return c.countryId
      ? this.httpClient.put<Country[]>(`${this.url}/countries/${c.countryId}`, c)
      : this.httpClient.post<Country[]>(`${this.url}/countries`, c);
  }

  deleteCountry(id: number): Observable<Country[]> {
    return this.httpClient.delete<Country[]>(`${this.url}/countries/${id}`);
  }

  productTypes(): Observable<ProductType[]> {
    return this.httpClient.get<ProductType[]>(`${this.url}/producttypes`);
  }

  productNatures(): Observable<ProductNature[]> {
    return this.httpClient.get<ProductNature[]>(`${this.url}/productnatures`);
  }

  saveProductNature(n: ProductNature): Observable<ProductNature[]> {
    return n.productNatureId
      ? this.httpClient.put<ProductNature[]>(`${this.url}/productnatures/${n.productNatureId}`, n)
      : this.httpClient.post<ProductNature[]>(`${this.url}/productnatures`, n);
  }

  deleteProductNature(id: number): Observable<ProductNature[]> {
    return this.httpClient.delete<ProductNature[]>(`${this.url}/productnatures/${id}`);
  }

  // Measurement units of a product's content: Liter, ml, kg, g ... (Products > Product lookups)
  measurementUnits(): Observable<MeasurementUnit[]> {
    return this.httpClient.get<MeasurementUnit[]>(`${this.url}/measurement-units`);
  }

  saveMeasurementUnit(u: MeasurementUnit): Observable<MeasurementUnit[]> {
    return u.measurementUnitId
      ? this.httpClient.put<MeasurementUnit[]>(`${this.url}/measurement-units/${u.measurementUnitId}`, u)
      : this.httpClient.post<MeasurementUnit[]>(`${this.url}/measurement-units`, u);
  }

  deleteMeasurementUnit(id: number): Observable<MeasurementUnit[]> {
    return this.httpClient.delete<MeasurementUnit[]>(`${this.url}/measurement-units/${id}`);
  }

  // Unit types (Products > Unit types)
  unitTypes(): Observable<UnitTypeItem[]> {
    return this.httpClient.get<UnitTypeItem[]>(`${this.url}/unittypes`);
  }

  saveUnitType(u: UnitTypeItem): Observable<UnitTypeItem[]> {
    return u.unitId
      ? this.httpClient.put<UnitTypeItem[]>(`${this.url}/unittypes/${u.unitId}`, u)
      : this.httpClient.post<UnitTypeItem[]>(`${this.url}/unittypes`, u);
  }

  deleteUnitType(id: number): Observable<UnitTypeItem[]> {
    return this.httpClient.delete<UnitTypeItem[]>(`${this.url}/unittypes/${id}`);
  }
}
