import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Category } from '../../../shared/interfaces/category';
import { environment } from '../../environments/environment';
import { CategoryDto } from '../../../shared/dto/category-dto';
import { CategoryProductOption } from '../../../shared/interfaces/category-product-option';

@Injectable({
  providedIn: 'root',
})
export class Categoryservice {

  constructor(private http: HttpClient) { }

  getAll(): Observable<Category[]> {
    return this.http.get<Category[]>(`${environment.baseUrl}/api/categories`);
  }

  getById(id: number): Observable<Category> {
    return this.http.get<Category>(`${environment.baseUrl}/api/categories/${id}`);
  }

  create(formData: FormData): Observable<number> {
    return this.http.post<number>(`${environment.baseUrl}/api/categories`, formData);
  }

  update(id: number, formData: FormData): Observable<any> {

    return this.http.put<any>(`${environment.baseUrl}/api/categories/${id}`, formData);
  }

  delete(id: number): Observable<number> {
    return this.http.delete<number>(`${environment.baseUrl}/api/categories/${id}`);
  }

  getCategories(searchTerm: string): Observable<Category[]> {
    if (!searchTerm) {
      // If empty search, return all categories
      return this.getAll();
    }
    return this.http.get<Category[]>(`${environment.baseUrl}/api/categories/search?search=${searchTerm}`);
  }

  categoryGetActive(categoryLevel: number): Observable<Category[]> {
    return this.http.get<Category[]>(`${environment.baseUrl}/api/categories/active?categoryLevel=${categoryLevel}`);
  }

  // The product screen's categories, each with whether it can take products (the last level only)
  productOptions(): Observable<CategoryProductOption[]> {
    return this.http.get<CategoryProductOption[]>(`${environment.baseUrl}/api/categories/product-options`);
  }

  getCategoryTree(): Observable<CategoryDto[]> {
    return this.http.get<CategoryDto[]>(`${environment.baseUrl}/api/categories/tree`);
  }

  updateCategory(formData: FormData): Observable<any> {
    debugger;
    return this.http.put(`${environment.baseUrl}/api/categories/update`, formData);
  }

}
