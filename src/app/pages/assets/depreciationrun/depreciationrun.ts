import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AssetService } from '../../../core/services/asset/assetservice';
import { AssetDepRun } from '../../../shared/interfaces/asset';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { NoticeService } from '../../../core/services/notice/notice-service';

// Fixed assets > Depreciation > a run (/assetdepreciation/:id): what each active asset is depreciated by this month.
// A draft can be calculated again (after assets were registered or changed) and is posted as one journal voucher
// (posting calculates it again first). The latest posted run can be reversed: a reversing voucher, and the month
// can be run again.
@Component({
  selector: 'app-depreciationrun',
  imports: [CommonModule, RouterLink, TranslocoDirective, PricePipe],
  templateUrl: './depreciationrun.html',
})
export class DepreciationRunPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(AssetService);
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  run = signal<AssetDepRun | null>(null);
  notes = signal('');
  loading = signal(false);
  busy = signal(false);
  search = signal('');

  readonly isDraft = computed(() => this.run()?.statusId === 1);
  readonly lines = computed(() => {
    const q = this.search().trim().toLowerCase();
    const all = this.run()?.lines ?? [];
    return !q ? all : all.filter(l => `${l.assetCode} ${l.assetName ?? ''} ${l.categoryName ?? ''} ${l.locationName ?? ''}`.toLowerCase().includes(q));
  });
  // Subtotals by category
  readonly byCategory = computed(() => {
    const map = new Map<string, { name: string; count: number; amount: number }>();
    for (const l of this.run()?.lines ?? []) {
      const key = l.categoryName ?? '';
      const row = map.get(key) ?? { name: key, count: 0, amount: 0 };
      row.count++;
      row.amount = Math.round((row.amount + l.amount) * 1000) / 1000;
      map.set(key, row);
    }
    return [...map.values()];
  });

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = Number(p.get('id'));
      if (id > 0) this.open(id);
    });
  }

  private open(id: number): void {
    this.loading.set(true);
    this.service.run(id).subscribe({
      next: (r) => { this.loading.set(false); this.load(r); },
      error: (e) => { this.loading.set(false); this.showError(e); }
    });
  }

  private load(r: AssetDepRun): void {
    this.run.set(r);
    this.notes.set(r.notes ?? '');
  }

  backToList(): void {
    this.router.navigate(['/assetdepreciation']);
  }

  saveNotes(): void {
    const r = this.run();
    if (!r) return;
    this.busy.set(true);
    this.service.saveRunNotes(r.runId, this.notes().trim() || null).subscribe({
      next: (x) => { this.busy.set(false); this.load(x); this.notice.say(this.transloco.translate('assets.runs.saved'), 'success'); },
      error: (e) => { this.busy.set(false); this.showError(e); }
    });
  }

  async act(action: 'calculate' | 'post' | 'cancel' | 'reverse'): Promise<void> {
    const r = this.run();
    if (!r) return;
    if (action !== 'calculate') {
      const ok = await this.notice.ask(this.transloco.translate('assets.runs.confirm_' + action,
        { code: r.runCode, amount: r.totalAmount.toFixed(3) }), { danger: action !== 'post' });
      if (!ok) return;
    }
    this.busy.set(true);
    this.service.runAction(r.runId, action).subscribe({
      next: (x) => {
        this.busy.set(false);
        this.load(x);
        this.notice.say(this.transloco.translate('assets.runs.done_' + action, { code: x.runCode }), 'success');
      },
      error: (e) => { this.busy.set(false); this.showError(e); }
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
