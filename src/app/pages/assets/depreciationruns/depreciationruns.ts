import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AssetService } from '../../../core/services/asset/assetservice';
import { AssetDepRunListItem } from '../../../shared/interfaces/asset';
import { Pager } from '../../../shared/components/pager/pager';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { MonthInput } from '../../../shared/components/month-input/month-input';
import { NoticeService } from '../../../core/services/notice/notice-service';

// Fixed assets > Depreciation: the monthly runs, a page at a time. A new run for a month is calculated at once
// from the active assets and opens (/assetdepreciation/:id) to be checked and posted.
@Component({
  selector: 'app-depreciationruns',
  imports: [PricePipe, Pager, CommonModule, RouterLink, TranslocoDirective, MonthInput],
  templateUrl: './depreciationruns.html',
})
export class DepreciationRunsPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(AssetService);
  private readonly transloco = inject(TranslocoService);
  private readonly router = inject(Router);

  readonly years = Array.from({ length: 6 }, (_, i) => new Date().getFullYear() - i);
  year = signal<number | null>(new Date().getFullYear());
  statusId = signal<number | null>(null);
  newMonth = signal(thisMonth());

  runs = signal<AssetDepRunListItem[]>([]);
  loading = signal(false);
  busy = signal(false);
  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.runs().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));

  ngOnInit(): void {
    this.search();
  }

  search(): void {
    this.loading.set(true);
    this.service.runs(this.year(), this.statusId()).subscribe({
      next: (list) => { this.runs.set(list ?? []); this.page.set(1); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  create(): void {
    if (!this.newMonth()) {
      this.notice.say(this.transloco.translate('assets.runs.chooseMonth'), 'warning');
      return;
    }
    this.busy.set(true);
    this.service.createRun(`${this.newMonth()}-01`, null).subscribe({
      next: (r) => { this.busy.set(false); this.router.navigate(['/assetdepreciation', r.runId]); },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  statusClass(statusId: number): string {
    return statusId === 2 ? 'bg-emerald-100 text-emerald-800' : statusId === 3 ? 'bg-gray-200 text-gray-600' : 'bg-amber-100 text-amber-800';
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function thisMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
