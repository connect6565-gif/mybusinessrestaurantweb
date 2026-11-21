import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpEvent, HttpEventType } from '@angular/common/http';
import { map, Observable } from 'rxjs';
import { Product } from '../../../shared/interfaces/product';
import { environment } from '../../environments/environment';
import { BarcodeDto } from '../../../shared/dto/barcode-dto';
import { ProductSearchDto } from '../../../shared/dto/product-search-dto';
import { ProductDto } from '../../../shared/dto/product-dto';
import { UnitDto } from '../../../shared/dto/unit-dto';
import { ProductUnitDto } from '../../../shared/dto/product-unit-dto';
import { PosCatalogItem } from '../../../shared/interfaces/pos-catalog-item';


export interface ProductImage {
  imageId: number;
  productId: number;
  imageUrl: string;
}

export interface UploadResult {
  fileName: string;
  success: boolean;
  message: string;
  filePath?: string;
  imageId?: number;
}


import { ProductLocation, ProductLocationSave } from '../../../shared/interfaces/product-location';

// Products > Export products (POST api/products/export)
export interface ProductExportRequest {
  columns: string[];                                   // column keys, in the file's order
  sort: { key: string; descending: boolean }[];        // up to 3 levels
  rowsPer: 'product' | 'unit';                         // one row per product (its base unit) or per unit
  encoding: 'utf8bom' | 'utf8' | 'ansi';               // ANSI = Windows-1256 (Arabic)
  separator: ',' | ';';
  includeInactive: boolean;
  // Which products (null = all)
  search?: string | null;                              // name, product code or a barcode
  categoryId?: number | null;                          // with all its sub-categories
  brandId?: number | null;
  productTypeId?: number | null;
  productNatureId?: number | null;
  countryId?: number | null;                           // country of origin
  isActive?: boolean | null;                           // false = inactive products only (with includeInactive)
  isWeighed?: boolean | null;                          // sold by weight or not
}

@Injectable({
  providedIn: 'root',
})
export class Productservice {

  private readonly httpClient = inject(HttpClient)

  productGetAll(): Observable<ProductDto[]> {
    return this.httpClient.get<ProductDto[]>(`${environment.baseUrl}/api/products`);
  }

  // Refused (400 { message }) while any transaction has the product
  productDelete(id: number): Observable<void> {
    return this.httpClient.delete<void>(`${environment.baseUrl}/api/products/${id}`);
  }

  // The picture POS: one tile per active selling unit
  // Priced at the till's location (special, location or the unit's own price)
  // The CSV file (a blob; an error also comes as a blob holding { message })
  exportProducts(request: ProductExportRequest): Observable<Blob> {
    return this.httpClient.post(`${environment.baseUrl}/api/products/export`, request, { responseType: 'blob' });
  }

  // ---- Products > Import products: an Excel (.xlsx) or CSV file, a row per unit ----
  importTemplate(lang: string): Observable<Blob> {
    return this.httpClient.get(`${environment.baseUrl}/api/products/import/template`, { params: { lang }, responseType: 'blob' });
  }

  // Checks the file (nothing saved) or imports it; 400 { message } for a file that cannot be read
  importProducts(file: File, lang: string, save: boolean): Observable<ProductImportResult> {
    const form = new FormData();
    form.append('file', file, file.name);
    form.append('lang', lang);
    return this.httpClient.post<ProductImportResult>(`${environment.baseUrl}/api/products/import${save ? '' : '/check'}`, form);
  }

  productPosCatalog(locationId?: number | null): Observable<PosCatalogItem[]> {
    const query = locationId ? `?locationId=${locationId}` : '';
    return this.httpClient.get<PosCatalogItem[]>(`${environment.baseUrl}/api/products/pos-catalog${query}`);
  }

  // The shop's product list: active products, without cost (shop customers may call it)
  productShopGetAll(): Observable<ProductDto[]> {
    return this.httpClient.get<ProductDto[]>(`${environment.baseUrl}/api/products/shop`);
  }

  productHomePageGetAll(): Observable<Product[]> {
    return this.httpClient.get<Product[]>(`${environment.baseUrl}/api/products/homepage`);
  }

  productInsert(formData: FormData) {
    return this.httpClient.post(`${environment.baseUrl}/api/products`, formData);

  }

  productUpdate(id: number, formData: FormData) {
    return this.httpClient.put(`${environment.baseUrl}/api/products/product/${id}`, formData);

  }

  productGetById(id: number): Observable<Product> {
    return this.httpClient.get<Product>(`${environment.baseUrl}/api/products/${id}`)
  }

  // Unit types for the "add a unit row" dropdown on the product form.
  unitTypeGetForDropdown(): Observable<UnitDto[]> {
    return this.httpClient.get<UnitDto[]>(`${environment.baseUrl}/api/products/unittype/dropdown`);
  }

  // Units defined for a single product (with each unit's factor, cost and sell price).
  // The extra barcodes of one saved product unit (all of them; an empty list clears them)
  saveUnitBarcodes(productId: number, unitId: number, barcodes: string[]): Observable<{ unitId: number; extraBarcodes: string | null }> {
    return this.httpClient.put<{ unitId: number; extraBarcodes: string | null }>(
      `${environment.baseUrl}/api/products/${productId}/units/${unitId}/barcodes`, { barcodes });
  }

  getProductUnits(productId: number): Observable<ProductUnitDto[]> {
    return this.httpClient.get<ProductUnitDto[]>(`${environment.baseUrl}/api/products/${productId}/units`);
  }

  // Checks a set of unit barcodes against the database, returning whichever ones
  // already belong to another product. excludeProductId should be the product's own
  // id when checking on an edit, so its own unchanged barcodes aren't flagged.
  checkUnitBarcodes(barcodes: string[], excludeProductId?: number): Observable<{ existingBarcodes: string[] }> {
    return this.httpClient.post<{ existingBarcodes: string[] }>(
      `${environment.baseUrl}/api/products/unitbarcode/check`,
      { barcodes, excludeProductId: excludeProductId ?? null }
    );
  }



  getProductImages(productId: number): Observable<ProductImage[]> {
    return this.httpClient.get<ProductImage[]>(`${environment.baseUrl}/api/products/images/${productId}`);
  }

  // Get a single image by ID
  getProductImageById(imageId: number): Observable<ProductImage> {
    return this.httpClient.get<ProductImage>(`${environment.baseUrl}/api/products/images/${imageId}`);
  }

  uploadImages(files: File[], productId: number): Observable<number | UploadResult[]> {
    debugger;
    const formData = new FormData();
    files.forEach(file => {
      formData.append('files', file, file.name);
    });
    formData.append('productId', productId.toString());

    return this.httpClient.post<UploadResult[]>(`${environment.baseUrl}/api/products/upload`, formData, {
      reportProgress: true,
      observe: 'events'
    }).pipe(
      map(event => {
        if (event.type === HttpEventType.UploadProgress) {
          return Math.round(100 * event.loaded / (event.total || 1));
        } else if (event.type === HttpEventType.Response) {
          return event.body as UploadResult[];
        }
        return 0;
      })
    );
  }

  // Delete a single image
  deleteImage(imageId: number): Observable<{ message: string }> {
    return this.httpClient.delete<{ message: string }>(`${environment.baseUrl}/api/products/images/${imageId}`);
  }

  // Delete all images for a product
  deleteAllProductImages(productId: number): Observable<{ message: string; deletedCount: number }> {
    return this.httpClient.delete<{ message: string; deletedCount: number }>(`${environment.baseUrl}/api/products/images/product/${productId}`);
  }

  // Get image count for a product
  getImageCount(productId: number): Observable<{ productId: number; imageCount: number }> {
    return this.httpClient.get<{ productId: number; imageCount: number }>(`${environment.baseUrl}/api/products/images/product/${productId}/count`);
  }

  getSpecificProduct(id: string): Observable<any> {
    return this.httpClient.get(`${environment.baseUrl}/api/products/view/${id}`)
  }

  // New in-store EAN-13 barcodes (prefix 20) for units without a manufacturer barcode; nothing is saved.
  // exclude: barcodes already on the form, so the same one is not given twice.
  // The next PLU of a scale department (department 1: 10001, 10002 ...) for a scale item's base unit
  generatePlu(scaleDepartmentId: number, exclude: string[]): Observable<{ barcode: string }> {
    return this.httpClient.post<{ barcode: string }>(`${environment.baseUrl}/api/products/unitbarcode/generate-plu`, { scaleDepartmentId, exclude });
  }

  generateUnitBarcodes(count: number, exclude: string[]): Observable<{ barcodes: string[] }> {
    return this.httpClient.post<{ barcodes: string[] }>(`${environment.baseUrl}/api/products/unitbarcode/generate`, { count, exclude });
  }

  productGetByBarcode(dto: BarcodeDto): Observable<ProductDto> {
    return this.httpClient.post<ProductDto>(`${environment.baseUrl}/api/products/by-barcode`, dto);
  }

  // The product at each of the user's stock locations (id 0: a new product)
  getLocations(productId: number): Observable<ProductLocation[]> {
    return this.httpClient.get<ProductLocation[]>(`${environment.baseUrl}/api/products/product/${productId}/locations`);
  }

  saveLocations(productId: number, rows: ProductLocationSave[]): Observable<unknown> {
    return this.httpClient.put(`${environment.baseUrl}/api/products/product/${productId}/locations`, rows);
  }

  productGetByName(dto: ProductSearchDto): Observable<ProductDto[]> {
    return this.httpClient.post<ProductDto[]>(`${environment.baseUrl}/api/products/by-name`, dto);
  }

}

// Products > Import products (api/products/import). Status of a row: new, exists (its barcode / product code is
// already in the system: skipped), duplicate (twice in the file), error, skipped (another row of the product has a
// problem), created, failed (the database refused it)
export type ProductImportStatus = 'new' | 'exists' | 'duplicate' | 'error' | 'skipped' | 'created' | 'failed';

export interface ProductImportRow {
  rowNo: number;
  productCode: string | null;
  nameEn: string | null;
  nameAr: string | null;
  category: string | null;
  unit: string | null;
  factor: number | null;
  barcode: string | null;
  purchasePrice: number | null;
  sellPrice: number | null;
  isBaseUnit: boolean;
  status: ProductImportStatus;
  message: string | null;
  productId: number | null;
  createdCode: string | null;
}

export interface ProductImportResult {
  imported: boolean;
  rowCount: number;
  products: number;
  newProducts: number;
  existingProducts: number;
  errorProducts: number;
  created: number;
  failed: number;
  unknownColumns: string[];
  rows: ProductImportRow[];
}
