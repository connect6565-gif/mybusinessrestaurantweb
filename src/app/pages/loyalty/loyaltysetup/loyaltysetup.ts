import { Component, inject, OnInit, signal } from '@angular/core';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LoyaltyService } from '../../../core/services/sales/loyaltyservice';
import { LoyaltySettings, LoyaltyTier } from '../../../shared/interfaces/loyalty';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

// Sales > Loyalty setup: switching loyalty on, the value of one point and the fewest points paid with at a time, and
// the membership tiers (the spend of the last 12 months that reaches each, its points per 1 spent and its discount on
// the member's POS sales). Saving a tier moves every member to the tier their spend reaches (unless set by hand).
// The points post to the location accounts LoyaltyLiability / LoyaltyExpense (Accounting > Location accounts).
@Component({
  selector: 'app-loyaltysetup',
  imports: [ToolbarBack, TranslocoDirective, DecimalPipe, RouterLink, NgTemplateOutlet],
  templateUrl: './loyaltysetup.html',
})
export class LoyaltySetup implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly service = inject(LoyaltyService);
  private readonly transloco = inject(TranslocoService);

  readonly settings = signal<LoyaltySettings | null>(null);
  readonly tiers = signal<LoyaltyTier[]>([]);
  readonly draft = signal<LoyaltyTier>(this.empty());
  readonly busy = signal(false);

  private empty(): LoyaltyTier {
    return { tierId: 0, nameEn: '', nameAr: '', minSpend: 0, earnRate: 1, discountPercent: 0, color: '#6b7280', isActive: true, memberCount: 0 };
  }

  ngOnInit(): void {
    this.service.settings().subscribe({ next: (s) => this.settings.set(s), error: (e) => this.showError(e) });
    this.loadTiers();
  }

  private loadTiers(): void {
    this.service.tiers().subscribe({ next: (l) => this.tiers.set(l ?? []), error: (e) => this.showError(e) });
  }

  setSetting<K extends keyof LoyaltySettings>(field: K, value: LoyaltySettings[K]): void {
    this.settings.update(s => s ? { ...s, [field]: value } : s);
  }

  saveSettings(): void {
    const s = this.settings();
    if (!s) return;
    if (!(Number(s.pointValue) > 0)) {
      this.notice.say(this.transloco.translate('loyalty.setup.pointValueRequired'), 'warning');
      return;
    }
    this.busy.set(true);
    this.service.saveSettings({
      enabled: s.enabled, pointValue: Number(s.pointValue), minRedeem: Math.max(0, Math.floor(Number(s.minRedeem) || 0)),
      expiryMonths: Math.max(0, Math.floor(Number(s.expiryMonths) || 0)),
    })
      .subscribe({
        next: (saved) => { this.busy.set(false); this.settings.set(saved); this.notice.say(this.transloco.translate('loyalty.setup.saved'), 'success'); },
        error: (e) => { this.busy.set(false); this.showError(e); }
      });
  }

  // What a member gets back on 1 spent, in the local currency (points x the value of a point)
  returnPercent(t: LoyaltyTier): number {
    return (Number(t.earnRate) || 0) * (Number(this.settings()?.pointValue) || 0) * 100;
  }

  set<K extends keyof LoyaltyTier>(id: number, field: K, value: LoyaltyTier[K]): void {
    if (!id) { this.draft.update(t => ({ ...t, [field]: value })); return; }
    this.tiers.update(list => list.map(t => t.tierId === id ? { ...t, [field]: value } : t));
  }

  saveTier(t: LoyaltyTier): void {
    if (!(t.nameEn ?? '').trim() && !(t.nameAr ?? '').trim()) {
      this.notice.say(this.transloco.translate('loyalty.setup.nameRequired'), 'warning');
      return;
    }
    this.busy.set(true);
    this.service.saveTier({ ...t, minSpend: Number(t.minSpend) || 0, earnRate: Number(t.earnRate) || 0, discountPercent: Number(t.discountPercent) || 0 })
      .subscribe({
        next: () => {
          this.busy.set(false);
          if (!t.tierId) this.draft.set(this.empty());
          this.loadTiers();
          this.notice.say(this.transloco.translate('loyalty.setup.tierSaved'), 'success');
        },
        error: (e) => { this.busy.set(false); this.showError(e); }
      });
  }

  async removeTier(t: LoyaltyTier): Promise<void> {
    const ok = await this.notice.ask(this.transloco.translate('loyalty.setup.confirmDelete', { name: t.nameEn || t.nameAr }), { danger: true });
    if (!ok) return;
    this.service.deleteTier(t.tierId).subscribe({ next: () => this.loadTiers(), error: (e) => this.showError(e) });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
