import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

// 38x25 / 50x30 mm: label printer rolls (one label per page); a4: sheet of 24 labels (3 x 8); custom: the user's stock
export type LabelSize = '38x25' | '50x30' | 'a4' | 'custom';

// The user's label stock: a roll (the page is one row of labels) or an A4 / Letter sheet of rows x columns
export interface CustomLabelLayout {
  paper: 'roll' | 'a4' | 'letter';
  widthMm: number;
  heightMm: number;
  columns: number;        // labels across
  rows: number;           // a sheet: rows of labels
  gapXMm: number;         // between two labels across
  gapYMm: number;         // a sheet: between two rows
  marginTopMm: number;    // a sheet: above the first row
  marginLeftMm: number;   // a sheet: before the first column; a roll: on each side
}

export interface BarcodeLabelItem {
  productId: number;
  unitId: number;
  copies: number;
}

export interface BarcodeLabelRequest {
  items: BarcodeLabelItem[];
  labelSize: LabelSize;
  showName: boolean;
  showPrice: boolean;
  lang: 'en' | 'ar';
  textScale: number;              // 0.5 .. 2 (1 = as laid out)
  custom?: CustomLabelLayout | null;
}

// The product picker: every active unit with a barcode, the categories (a tree) and the brands
export interface LabelCatalogUnit {
  productId: number;
  productNameEn: string | null;
  productNameAr: string | null;
  categoryId: number | null;
  brandId: number | null;
  unitId: number;
  unitNameEn: string | null;
  unitNameAr: string | null;
  unitFactor: number;
  unitBarcode: string;
  unitSell: number;
}

export interface LabelCatalog {
  units: LabelCatalogUnit[];
  categories: { categoryId: number; parentId: number | null; nameEn: string | null; nameAr: string | null }[];
  brands: { brandId: number; nameEn: string | null; nameAr: string | null }[];
}

@Injectable({ providedIn: 'root' })
export class BarcodeLabelsService {
  private readonly httpClient = inject(HttpClient);

  // The labels as a PDF (Code 128 barcode, name, price); 400 { message } for a unit without a barcode
  print(request: BarcodeLabelRequest): Observable<Blob> {
    return this.httpClient.post(`${environment.baseUrl}/api/barcodelabels`, request, { responseType: 'blob' });
  }

  catalog(): Observable<LabelCatalog> {
    return this.httpClient.get<LabelCatalog>(`${environment.baseUrl}/api/barcodelabels/catalog`);
  }
}
