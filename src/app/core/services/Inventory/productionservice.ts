import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  Production, ProductionListItem, ProductionPlan, ProductionSave, ProductionSearch, Recipe, RecipeListItem, RecipeSave
} from '../../../shared/interfaces/production';

// Inventory > Recipes and Production (api/production). Rule errors are 400 { message }.
@Injectable({
  providedIn: 'root',
})
export class Productionservice {
  private readonly httpClient = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/production`;

  // ---- Recipes ----
  recipes(search?: string | null): Observable<RecipeListItem[]> {
    const query = search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    return this.httpClient.get<RecipeListItem[]>(`${this.url}/recipes${query}`);
  }

  // A product and its recipe (hasRecipe false: none yet); also how a material is shown (name, unit, cost)
  recipe(productId: number): Observable<Recipe> {
    return this.httpClient.get<Recipe>(`${this.url}/recipes/${productId}`);
  }

  saveRecipe(productId: number, dto: RecipeSave): Observable<Recipe> {
    return this.httpClient.put<Recipe>(`${this.url}/recipes/${productId}`, dto);
  }

  deleteRecipe(productId: number): Observable<unknown> {
    return this.httpClient.delete(`${this.url}/recipes/${productId}`);
  }

  // ---- Productions ----
  // What making quantity of the product needs at the location (nothing saved)
  plan(productId: number, quantity: number, locationId: number | null): Observable<ProductionPlan> {
    return this.httpClient.post<ProductionPlan>(`${this.url}/plan`, { productId, quantity, locationId });
  }

  search(dto: ProductionSearch): Observable<ProductionListItem[]> {
    return this.httpClient.post<ProductionListItem[]>(`${this.url}/search`, dto);
  }

  get(id: number): Observable<Production> {
    return this.httpClient.get<Production>(`${this.url}/${id}`);
  }

  create(dto: ProductionSave): Observable<Production> {
    return this.httpClient.post<Production>(this.url, dto);
  }

  update(id: number, dto: ProductionSave): Observable<Production> {
    return this.httpClient.put<Production>(`${this.url}/${id}`, dto);
  }

  post(id: number): Observable<Production> {
    return this.httpClient.post<Production>(`${this.url}/${id}/post`, {});
  }

  unpost(id: number): Observable<Production> {
    return this.httpClient.post<Production>(`${this.url}/${id}/unpost`, {});
  }

  cancel(id: number): Observable<Production> {
    return this.httpClient.post<Production>(`${this.url}/${id}/cancel`, {});
  }
}
