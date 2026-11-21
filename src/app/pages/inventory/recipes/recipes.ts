import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { Productionservice } from '../../../core/services/Inventory/productionservice';
import { RecipeListItem } from '../../../shared/interfaces/production';
import { Pager } from '../../../shared/components/pager/pager';
import { PricePipe } from '../../../shared/pipes/price.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
// Inventory > Recipes: the finished products that have a recipe, a page at a time, with Edit (the recipe
// page), Produce (a production of it) and Delete beside each. New opens the recipe page to create one.
@Component({
  selector: 'app-recipes',
  imports: [ToolbarBack, PricePipe, Pager, CommonModule, ReactiveFormsModule, RouterLink, TranslocoDirective],
  templateUrl: './recipes.html',
})
export class Recipes implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Productionservice);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);

  readonly listSearch = new FormControl('');
  recipes = signal<RecipeListItem[]>([]);
  listLoading = signal(false);

  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.recipes().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));

  ngOnInit(): void {
    this.load();
    this.listSearch.valueChanges.pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.page.set(1);
        this.load();
      });
  }

  load(): void {
    this.listLoading.set(true);
    this.service.recipes(this.listSearch.value).subscribe({
      next: (list) => { this.recipes.set(list ?? []); this.listLoading.set(false); },
      error: (err) => { this.listLoading.set(false); this.showError(err); }
    });
  }

  async remove(r: RecipeListItem): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('recipes.messages.confirmDelete', { name: r.productName }), { danger: true }))) return;
    this.service.deleteRecipe(r.productId).subscribe({
      next: () => this.load(),
      error: (err) => this.showError(err)
    });
  }

  private showError(err: any): void {
    if (err?.status === 403) return;   // already reported by the interceptor
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
