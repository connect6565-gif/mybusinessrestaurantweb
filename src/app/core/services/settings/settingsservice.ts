import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export type TreeName = 'Category' | 'Location';

// Level limit of one tree. maxLevels 0 = unlimited; currentDepth = deepest level that exists now.
export interface TreeLevelSetting {
  treeName: TreeName;
  maxLevels: number;
  currentDepth: number;
}

// Online shop: where online orders are sold and shipped from, and the shipping rule
// One receiving type x product type of Settings > Receiving: allowed = that receiving type accepts that product type
export interface ReceivingProductType {
  receivingTypeId: number;
  receivingTypeName: string | null;
  productTypeId: number;
  productTypeName: string | null;
  allowed: boolean;
}

export interface ShopSettings {
  shopLocationId: number | null;   // null = not set: the shop takes no orders
  shippingFee: number;
  freeShippingFrom: number;        // orders from this subtotal ship free; 0 = never
}

// Scale stickers (EAN-13): prefix + item code (the product's scale code) + value + check digit
export interface ScaleSettings {
  prefixes: string;          // "21,22,...": the first digits that mark a scale sticker
  itemCodeLength: number;    // digits of the item code
  valueType: 'WEIGHT' | 'PRICE';   // the value is the weight in grams, or the price
  priceDecimals: number;     // PRICE: decimals of the price
}

// Taxes: off, or on with prices that include the tax / the tax added on top (GET api/settings/tax)
export interface TaxSettings {
  enabled: boolean;
  pricesInclude: boolean;       // true: prices include the tax; false: the tax is added on top
  defaultClassId: number | null; // products without a class use it
  defaultRate?: number | null;  // read only
  taxNumber: string | null;     // the company's tax registration number, printed
}

// A tax rate a product can take
export interface TaxClass {
  taxClassId: number;           // 0 = new
  code: string | null;
  nameEn: string | null;
  nameAr: string | null;
  rate: number;                 // percent
  isActive: boolean;
  products?: number;            // products using it (read only)
}

// A department of the scale; its number builds the PLUs (department 1: 10001, 10002 ...)
export interface ScaleDepartment {
  scaleDepartmentId: number;
  nameEn: string | null;
  nameAr: string | null;
  isActive: boolean;
  products?: number;         // products in it (read only)
}

@Injectable({
  providedIn: 'root',
})
export class Settingsservice {
  private readonly httpClient = inject(HttpClient);
  private readonly baseUrl = `${environment.baseUrl}/api/settings`;

  getTreeLevels(): Observable<TreeLevelSetting[]> {
    return this.httpClient.get<TreeLevelSetting[]>(`${this.baseUrl}/tree-levels`);
  }

  // 400 { message } when a limit is below the levels that already exist
  saveTreeLevels(categoryMaxLevels: number, locationMaxLevels: number, userId: string): Observable<any> {
    return this.httpClient.put(`${this.baseUrl}/tree-levels`, { categoryMaxLevels, locationMaxLevels, userId });
  }

  getShop(): Observable<ShopSettings> {
    return this.httpClient.get<ShopSettings>(`${this.baseUrl}/shop`);
  }

  // 400 { message } for a location with sub-locations or a negative amount
  saveShop(settings: ShopSettings): Observable<any> {
    return this.httpClient.put(`${this.baseUrl}/shop`, settings);
  }

  // The product types each receiving type accepts (receiving refuses the others)
  getReceivingProductTypes(): Observable<ReceivingProductType[]> {
    return this.httpClient.get<ReceivingProductType[]>(`${this.baseUrl}/receiving-product-types`);
  }

  saveReceivingProductTypes(rows: ReceivingProductType[]): Observable<ReceivingProductType[]> {
    return this.httpClient.put<ReceivingProductType[]>(`${this.baseUrl}/receiving-product-types`, rows);
  }

  getScale(): Observable<ScaleSettings> {
    return this.httpClient.get<ScaleSettings>(`${this.baseUrl}/scale`);
  }

  // 400 { message } for a layout that does not fit an EAN-13 sticker
  saveScale(settings: ScaleSettings): Observable<any> {
    return this.httpClient.put(`${this.baseUrl}/scale`, settings);
  }

  getScaleDepartments(): Observable<ScaleDepartment[]> {
    return this.httpClient.get<ScaleDepartment[]>(`${this.baseUrl}/scale-departments`);
  }

  // Adds the department or changes its names / active flag
  saveScaleDepartment(department: ScaleDepartment): Observable<any> {
    return this.httpClient.put(`${this.baseUrl}/scale-departments`, department);
  }

  // 400 { message } when products use it
  deleteScaleDepartment(id: number): Observable<any> {
    return this.httpClient.delete(`${this.baseUrl}/scale-departments/${id}`);
  }

  getTax(): Observable<TaxSettings> {
    return this.httpClient.get<TaxSettings>(`${this.baseUrl}/tax`);
  }

  // 400 { message } when switched on without a default class
  saveTax(settings: TaxSettings): Observable<TaxSettings> {
    return this.httpClient.put<TaxSettings>(`${this.baseUrl}/tax`, settings);
  }

  getTaxClasses(): Observable<TaxClass[]> {
    return this.httpClient.get<TaxClass[]>(`${this.baseUrl}/tax-classes`);
  }

  // Adds (taxClassId 0) or changes a class; 400 { message } for a bad rate or a duplicate code
  saveTaxClass(taxClass: TaxClass): Observable<{ taxClassId: number }> {
    return this.httpClient.post<{ taxClassId: number }>(`${this.baseUrl}/tax-classes`, taxClass);
  }

  // 400 { message } when products use it or it is the default
  deleteTaxClass(id: number): Observable<any> {
    return this.httpClient.delete(`${this.baseUrl}/tax-classes/${id}`);
  }

  // Max levels of one tree (0 = unlimited), for the tree pages
  maxLevelsOf(settings: TreeLevelSetting[], tree: TreeName): number {
    return settings.find(s => s.treeName === tree)?.maxLevels ?? 0;
  }
}
