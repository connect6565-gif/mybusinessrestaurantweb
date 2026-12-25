import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Costcenter } from '../../../shared/interfaces/costcenter';
import { BudgetAccount } from '../../../shared/utils/budget';
import { FinancialYear } from './financialperiodservice';

// Amounts as the profit and loss shows them (costs above 0); monthStart = the first day of the month
export interface BudgetLine {
  accountId: number;
  monthStart: string;
  amount: number;
}

export interface Budget {
  budgetId: number;
  financialYearId: number;
  yearName: string;
  dateFrom: string;
  dateTo: string;
  costCenterId: number | null;       // null: the general budget
  costCenterNameEn: string | null;
  costCenterNameAr: string | null;
  notes: string | null;
  revenue: number;
  costs: number;
  changedAt: string | null;
  changedByName: string | null;
  lines?: BudgetLine[] | null;
}

export interface BudgetSave {
  financialYearId: number;
  costCenterId: number | null;
  notes: string | null;
  lines: BudgetLine[];
}

export interface BudgetOptions {
  years: FinancialYear[];
  costCenters: Costcenter[];
  accounts: BudgetAccount[];
}

// Accounting > Budgets (api/budgets)
@Injectable({ providedIn: 'root' })
export class BudgetService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/budgets`;

  list(): Observable<Budget[]> { return this.http.get<Budget[]>(this.url); }
  options(): Observable<BudgetOptions> { return this.http.get<BudgetOptions>(`${this.url}/options`); }
  get(id: number): Observable<Budget> { return this.http.get<Budget>(`${this.url}/${id}`); }

  save(id: number, dto: BudgetSave): Observable<Budget> {
    return id ? this.http.put<Budget>(`${this.url}/${id}`, dto) : this.http.post<Budget>(this.url, dto);
  }

  delete(id: number): Observable<void> { return this.http.delete<void>(`${this.url}/${id}`); }

  // Every account with the months of the year, and the saved amounts of the budget
  excel(yearId: number, budgetId: number, lang: string): Observable<Blob> {
    return this.http.get(`${this.url}/excel`, { params: { yearId, lang, ...(budgetId ? { budgetId } : {}) }, responseType: 'blob' });
  }

  importRead(file: File): Observable<{ rows: string[][] }> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.http.post<{ rows: string[][] }>(`${this.url}/import/read`, form);
  }
}
