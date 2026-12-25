import { DecimalPipe } from '@angular/common';
import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { FinancialYear } from '../../../../core/services/finance/financialperiodservice';
import { YearClosingLine, YearClosingPreview, YearClosingProblem, YearClosingService } from '../../../../core/services/finance/yearclosingservice';
import { NoticeService } from '../../../../core/services/notice/notice-service';

// Close the year: what is left to do first, the revenue and expense balances that go to zero, the net result and the
// account it goes to; then one closing voucher is made and the year is closed.
@Component({
  selector: 'app-year-closing',
  imports: [TranslocoDirective, DecimalPipe, RouterLink],
  templateUrl: './year-closing.html',
})
export class YearClosing implements OnInit {
  private readonly notice = inject(NoticeService);
  private readonly service = inject(YearClosingService);
  private readonly transloco = inject(TranslocoService);

  readonly year = input.required<FinancialYear>();
  readonly done = output<void>();          // the year was closed
  readonly dismissed = output<void>();

  preview = signal<YearClosingPreview | null>(null);
  loading = signal(false);
  busy = signal(false);

  readonly blockers = computed(() => this.preview()?.problems.filter(p => !p.isWarning) ?? []);
  readonly warnings = computed(() => this.preview()?.problems.filter(p => p.isWarning) ?? []);
  readonly net = computed(() => this.preview()?.net ?? 0);
  // The voucher as it will be: the closing lines, then the net result
  readonly totalDebit = computed(() => this.sum(l => l.balance < 0 ? -l.balance : 0) + Math.max(-this.net(), 0));
  readonly totalCredit = computed(() => this.sum(l => l.balance > 0 ? l.balance : 0) + Math.max(this.net(), 0));

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.service.preview(this.year().financialYearId).subscribe({
      next: (p) => { this.preview.set(p); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); this.dismissed.emit(); }
    });
  }

  private sum(pick: (l: YearClosingLine) => number): number {
    return (this.preview()?.lines ?? []).reduce((s, l) => s + Math.round(pick(l) * 1000), 0) / 1000;
  }

  name(en: string | null | undefined, ar: string | null | undefined): string {
    return (this.transloco.getActiveLang() === 'ar' ? ar || en : en || ar) ?? '';
  }

  problemText(p: YearClosingProblem): string {
    let detail = p.detail ?? '';
    if (p.code === 'saved') detail = this.transloco.translate(`periods.closing.documents.${detail.replaceAll(' ', '')}`);
    if (p.code === 'pending') detail = this.transloco.translate(`acctPost.types.${detail}`);
    return this.transloco.translate(`periods.closing.problems.${p.code}`, { detail, n: p.number ?? 0 });
  }

  // Where it is put right
  problemLink(p: YearClosingProblem): string | null {
    switch (p.code) {
      case 'noAccount': return '/accounting/settings';
      case 'pending': return '/accountingpost';
      case 'badAccount': case 'noNature': return '/accounts';
      default: return null;
    }
  }

  async close(): Promise<void> {
    const p = this.preview();
    if (!p?.canClose || this.busy()) return;
    if (!(await this.notice.ask(this.transloco.translate('periods.closing.confirm', { name: p.year.yearName }), { danger: true }))) return;
    this.busy.set(true);
    this.service.close(p.year.financialYearId, p.net).subscribe({
      next: (r) => {
        this.busy.set(false);
        this.notice.say(this.transloco.translate(r.voucherCode ? 'periods.closing.closed' : 'periods.closing.closedEmpty',
          { name: p.year.yearName, code: r.voucherCode }), 'success');
        this.done.emit();
      },
      error: (err) => { this.busy.set(false); this.showError(err); this.load(); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
