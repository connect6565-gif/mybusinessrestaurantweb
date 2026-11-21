import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { environment } from '../../../../core/environments/environment';
import { NoticeService } from '../../../../core/services/notice/notice-service';

export interface EosTier { fromYears: number; amount: number; unit: 'D' | 'M'; }
export interface EosResignTier { fromYears: number; percent: number; }
export interface EosPlan {
  capMonths: number;       // at most this many months' wage (0 = no cap)
  endPercent: number;      // the share when the employer ends the service / the contract ends
  daysPerMonth: number;    // read only (HR settings): the daily wage = the monthly wage / this
  tiers: EosTier[];
  resignTiers: EosResignTier[];
}

// Kuwait Labor Law No. 6 of 2010, art. 51 and 53
const KUWAIT: Omit<EosPlan, 'daysPerMonth'> = {
  capMonths: 18, endPercent: 100,
  tiers: [{ fromYears: 0, amount: 15, unit: 'D' }, { fromYears: 5, amount: 1, unit: 'M' }],
  resignTiers: [{ fromYears: 0, percent: 0 }, { fromYears: 3, percent: 50 }, { fromYears: 5, percent: 66.67 }, { fromYears: 10, percent: 100 }],
};

// HR settings > End-of-service plan (api/hrorg/eosplan): the indemnity for each year of service by bands (days' or
// months' wage a year), the cap, and the share paid on resignation by years of service. Kuwait law until changed;
// the end-of-service page calculates with it (SP_HrEosCalc). An example shows what the plan gives.
@Component({
  selector: 'app-hr-eos-plan',
  imports: [TranslocoDirective, DecimalPipe],
  templateUrl: './eos-plan.html',
  host: { class: 'block' },
})
export class HrEosPlanPanel implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly http = inject(HttpClient);
  private readonly transloco = inject(TranslocoService);
  private readonly url = `${environment.baseUrl}/api/hrorg/eosplan`;

  readonly plan = signal<EosPlan | null>(null);
  readonly isSaving = signal(false);
  readonly exampleYears = signal(7);
  readonly exampleWage = signal(500);

  // The example: what the plan gives for the years and monthly wage typed (on termination and on resignation)
  readonly example = computed(() => {
    const p = this.plan();
    if (!p) return null;
    const years = Math.max(0, this.exampleYears() || 0);
    const monthly = Math.max(0, this.exampleWage() || 0);
    const daily = monthly / (p.daysPerMonth || 26);
    const tiers = [...p.tiers].sort((a, b) => a.fromYears - b.fromYears);
    let full = 0;
    tiers.forEach((t, i) => {
      const to = i + 1 < tiers.length ? tiers[i + 1].fromYears : Infinity;
      const inBand = Math.max(0, Math.min(years, to) - t.fromYears);
      full += inBand * (t.unit === 'M' ? t.amount * monthly : t.amount * daily);
    });
    if (p.capMonths > 0) full = Math.min(full, monthly * p.capMonths);
    const share = (pct: number) => pct === 66.67 ? full * 2 / 3 : full * pct / 100;
    const resign = [...p.resignTiers].sort((a, b) => b.fromYears - a.fromYears).find(r => r.fromYears <= years)?.percent ?? 0;
    return { full, end: share(p.endPercent), endPercent: p.endPercent, resign: share(resign), resignPercent: resign };
  });

  ngOnInit(): void {
    this.http.get<EosPlan>(this.url).subscribe({ next: (p) => this.plan.set(p), error: (e) => this.showError(e) });
  }

  num(raw: string): number {
    const n = Number(String(raw).replace(',', '.'));
    return isNaN(n) ? 0 : n;
  }

  patch(change: Partial<EosPlan>): void {
    this.plan.update(p => p ? { ...p, ...change } : p);
  }

  // the band's last year: the next band's first year
  tierTo(i: number): number | null {
    const tiers = this.plan()?.tiers ?? [];
    return i + 1 < tiers.length ? tiers[i + 1].fromYears : null;
  }

  resignTo(i: number): number | null {
    const tiers = this.plan()?.resignTiers ?? [];
    return i + 1 < tiers.length ? tiers[i + 1].fromYears : null;
  }

  setTier(i: number, change: Partial<EosTier>): void {
    this.plan.update(p => p ? { ...p, tiers: p.tiers.map((t, k) => k === i ? { ...t, ...change } : t) } : p);
  }

  addTier(): void {
    this.plan.update(p => {
      if (!p) return p;
      const last = p.tiers[p.tiers.length - 1];
      return { ...p, tiers: [...p.tiers, { fromYears: (last?.fromYears ?? 0) + 5, amount: last?.amount ?? 15, unit: last?.unit ?? 'D' }] };
    });
  }

  removeTier(i: number): void {
    this.plan.update(p => p ? { ...p, tiers: p.tiers.filter((_, k) => k !== i) } : p);
  }

  setResign(i: number, change: Partial<EosResignTier>): void {
    this.plan.update(p => p ? { ...p, resignTiers: p.resignTiers.map((t, k) => k === i ? { ...t, ...change } : t) } : p);
  }

  addResign(): void {
    this.plan.update(p => {
      if (!p) return p;
      const last = p.resignTiers[p.resignTiers.length - 1];
      return { ...p, resignTiers: [...p.resignTiers, { fromYears: (last?.fromYears ?? 0) + 5, percent: 100 }] };
    });
  }

  removeResign(i: number): void {
    this.plan.update(p => p ? { ...p, resignTiers: p.resignTiers.filter((_, k) => k !== i) } : p);
  }

  async kuwaitLaw(): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('hr.eosPlan.confirmKuwait')))) return;
    this.plan.update(p => p ? { ...p, ...structuredClone(KUWAIT) } : p);
  }

  save(): void {
    const p = this.plan();
    if (!p) return;
    const problems: string[] = [];
    const tiers = [...p.tiers].sort((a, b) => a.fromYears - b.fromYears);
    const resign = [...p.resignTiers].sort((a, b) => a.fromYears - b.fromYears);
    if (!tiers.length || tiers[0].fromYears !== 0) problems.push(this.transloco.translate('hr.eosPlan.firstBand'));
    if (new Set(tiers.map(t => t.fromYears)).size !== tiers.length || new Set(resign.map(t => t.fromYears)).size !== resign.length)
      problems.push(this.transloco.translate('hr.eosPlan.sameYear'));
    if (tiers.some(t => t.amount < 0 || t.fromYears < 0) || resign.some(t => t.fromYears < 0 || t.percent < 0 || t.percent > 100))
      problems.push(this.transloco.translate('hr.eosPlan.badValue'));
    if (p.capMonths < 0 || p.endPercent < 0 || p.endPercent > 100) problems.push(this.transloco.translate('hr.eosPlan.badValue'));
    if (problems.length) { this.notice.warning(this.transloco.translate('hr.eosPlan.checkTitle'), null, problems); return; }
    this.isSaving.set(true);
    this.http.put<EosPlan>(this.url, { ...p, tiers, resignTiers: resign }).subscribe({
      next: (r) => { this.isSaving.set(false); this.plan.set(r); this.notice.say(this.transloco.translate('hr.eosPlan.saved'), 'success'); },
      error: (e) => { this.isSaving.set(false); this.showError(e); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
