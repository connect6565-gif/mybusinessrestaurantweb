import { Component, computed, effect, input, model } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

// Pages of a list kept in the page (the list is loaded whole; the pager shows a slice of it):
//   <app-pager [total]="list().length" [(page)]="page" [(pageSize)]="pageSize" />
//   rows = computed(() => list().slice((page() - 1) * pageSize(), page() * pageSize()))
// The page goes back into range when the list gets shorter (a search, a delete).
@Component({
  selector: 'app-pager',
  imports: [TranslocoDirective],
  template: `
<ng-container *transloco="let t">
@if (total() > 0) {
<div class="flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm text-gray-600">
    <div class="flex items-center gap-2">
        <span>{{ t('pager.showing', { from: from(), to: to(), total: total() }) }}</span>
        <select class="!w-20 !py-1" [value]="pageSize()" (change)="setSize($any($event.target).value)" [title]="t('pager.perPage')">
            @for (s of sizes(); track s) {
            <option [value]="s" [selected]="s === pageSize()">{{ s }}</option>
            }
        </select>
        <span class="text-xs text-gray-400">{{ t('pager.perPage') }}</span>
    </div>
    @if (pages() > 1) {
    <nav class="flex items-center gap-1" [attr.aria-label]="t('pager.pages')">
        <button type="button" class="pager-btn" (click)="go(1)" [disabled]="page() === 1" [title]="t('pager.first')">
            <i class="fa-solid fa-angles-left rtl:rotate-180"></i></button>
        <button type="button" class="pager-btn" (click)="go(page() - 1)" [disabled]="page() === 1" [title]="t('common.previous')">
            <i class="fa-solid fa-angle-left rtl:rotate-180"></i></button>
        @for (p of window(); track p) {
        <button type="button" class="pager-btn" [class.pager-current]="p === page()" (click)="go(p)">{{ p }}</button>
        }
        <button type="button" class="pager-btn" (click)="go(page() + 1)" [disabled]="page() === pages()" [title]="t('common.next')">
            <i class="fa-solid fa-angle-right rtl:rotate-180"></i></button>
        <button type="button" class="pager-btn" (click)="go(pages())" [disabled]="page() === pages()" [title]="t('pager.last')">
            <i class="fa-solid fa-angles-right rtl:rotate-180"></i></button>
    </nav>
    }
</div>
}
</ng-container>`,
  styles: [`
    .pager-btn { min-width: 2.25rem; height: 2.25rem; padding: 0 .5rem; border: 1px solid #d1d5db; border-radius: .5rem; background: #fff; }
    .pager-btn:hover:not(:disabled) { background: #eef2ff; }
    .pager-btn:disabled { opacity: .4; cursor: not-allowed; }
    .pager-current { background: #4f46e5 !important; border-color: #4f46e5; color: #fff; font-weight: 600; }
  `],
})
export class Pager {
  total = input.required<number>();
  page = model(1);
  pageSize = model(25);
  sizes = input<number[]>([10, 25, 50, 100]);

  readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  readonly from = computed(() => this.total() === 0 ? 0 : (this.page() - 1) * this.pageSize() + 1);
  readonly to = computed(() => Math.min(this.total(), this.page() * this.pageSize()));

  // Up to 5 page numbers around the current one
  readonly window = computed(() => {
    const last = this.pages();
    const start = Math.max(1, Math.min(this.page() - 2, last - 4));
    const end = Math.min(last, start + 4);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  });

  constructor() {
    effect(() => {
      if (this.page() > this.pages()) this.page.set(this.pages());
    });
  }

  go(p: number): void {
    this.page.set(Math.min(Math.max(1, p), this.pages()));
  }

  setSize(value: string): void {
    this.pageSize.set(Number(value) || 25);
    this.page.set(1);
  }
}
