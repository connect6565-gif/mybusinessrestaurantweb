import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { OfferListItem, OfferService } from '../../core/services/sales/offerservice';
import { Pager } from '../../shared/components/pager/pager';
import { offerSummary } from './offer-summary';
import { NoticeService } from '../../core/services/notice/notice-service';
import { ToolbarBack } from '../../shared/components/toolbar-back/toolbar-back';

// Products > Offers: the POS offers (buy 1 get 1 free, buy X get another item, mix & match, 3 for 10 ...),
// a page at a time, with Edit and Delete beside each. New opens the offer page.
@Component({
  selector: 'app-offers',
  imports: [ToolbarBack, Pager, CommonModule, ReactiveFormsModule, RouterLink, TranslocoDirective],
  templateUrl: './offers.html',
})
export class Offers implements OnInit {
  private readonly service = inject(OfferService);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notice = inject(NoticeService);

  readonly search = new FormControl('');
  state = signal(0);
  offers = signal<OfferListItem[]>([]);
  loading = signal(false);

  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.offers().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly states = [0, 1, 2, 3, 4];

  ngOnInit(): void {
    this.load();
    this.search.valueChanges.pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => { this.page.set(1); this.load(); });
  }

  setState(value: string): void {
    this.state.set(Number(value) || 0);
    this.page.set(1);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.service.search(this.search.value?.trim() || null, this.state()).subscribe({
      next: (list) => { this.offers.set(list ?? []); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  summary(o: OfferListItem): string {
    return offerSummary(this.transloco, o);
  }

  // current / upcoming / ended / inactive
  status(o: OfferListItem): 'current' | 'upcoming' | 'ended' | 'inactive' {
    if (!o.isActive) return 'inactive';
    const today = new Date().toISOString().substring(0, 10);
    if (o.endDate && o.endDate.substring(0, 10) < today) return 'ended';
    if (o.startDate && o.startDate.substring(0, 10) > today) return 'upcoming';
    return 'current';
  }

  async remove(o: OfferListItem): Promise<void> {
    const ok = await this.notice.confirm({
      title: this.transloco.translate('offers.messages.confirmDelete', { name: o.name ?? '' }),
      message: this.transloco.translate('offers.messages.deleteHint'),
      okText: this.transloco.translate('common.delete'),
      danger: true,
    });
    if (!ok) return;
    this.service.delete(o.offerId).subscribe({
      next: () => this.load(),
      error: (err) => this.showError(err)
    });
  }

  private showError(err: any): void {
    if (err?.status === 403) return;   // already reported by the interceptor
    this.notice.error(this.transloco.translate('offers.messages.failed'),
      err?.error?.message || this.transloco.translate('messages.unexpectedError'));
  }
}
