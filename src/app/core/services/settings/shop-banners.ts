import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

// HERO: a slide of the shop home page carousel; SIDE: one of the two images beside it
export type BannerPlacement = 'HERO' | 'SIDE';

export interface ShopBanner {
  bannerId: number;
  placement: BannerPlacement;
  titleEn: string | null;
  titleAr: string | null;
  subtitleEn: string | null;
  subtitleAr: string | null;
  imageUrl: string;
  linkUrl: string | null;        // a shop page ("/productdetails/12") or an https:// address
  sortOrder: number;
  isActive: boolean;
}

export interface ShopBannerSave {
  placement: BannerPlacement;
  titleEn: string;
  titleAr: string;
  subtitleEn: string;
  subtitleAr: string;
  linkUrl: string;
  sortOrder: number;
  isActive: boolean;
  image: File | null;            // required to add, optional to change
}

@Injectable({ providedIn: 'root' })
export class ShopBannersService {
  private readonly httpClient = inject(HttpClient);
  private readonly baseUrl = `${environment.baseUrl}/api/shopbanners`;

  getAll(): Observable<ShopBanner[]> {
    return this.httpClient.get<ShopBanner[]>(this.baseUrl);
  }

  // The shop home page (no account needed)
  getActive(): Observable<ShopBanner[]> {
    return this.httpClient.get<ShopBanner[]>(`${this.baseUrl}/active`);
  }

  // id null = add; 400 { message } for a missing image or a bad link
  save(id: number | null, banner: ShopBannerSave): Observable<ShopBanner> {
    const form = new FormData();
    form.append('placement', banner.placement);
    form.append('titleEn', banner.titleEn ?? '');
    form.append('titleAr', banner.titleAr ?? '');
    form.append('subtitleEn', banner.subtitleEn ?? '');
    form.append('subtitleAr', banner.subtitleAr ?? '');
    form.append('linkUrl', banner.linkUrl ?? '');
    form.append('sortOrder', String(banner.sortOrder ?? 0));
    form.append('isActive', String(banner.isActive));
    if (banner.image) form.append('image', banner.image);
    return id
      ? this.httpClient.put<ShopBanner>(`${this.baseUrl}/${id}`, form)
      : this.httpClient.post<ShopBanner>(this.baseUrl, form);
  }

  delete(id: number): Observable<any> {
    return this.httpClient.delete(`${this.baseUrl}/${id}`);
  }
}
