import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LoyaltyService } from '../../../core/services/sales/loyaltyservice';
import { Customerservice } from '../../../core/services/customer/customerservice';
import { LoyaltyMember, LoyaltyMemberListItem, LoyaltyMemberSave, LoyaltyTier } from '../../../shared/interfaces/loyalty';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { SearchOption, SearchSelect } from '../../../shared/components/search-select/search-select';
import { Pager } from '../../../shared/components/pager/pager';
import { LanguageService } from '../../../core/i18n/languageservice';

// Sales > Loyalty members: the customers who are members, by card no. / name / phone, tier and status. A member opens
// beside the list: the card no., expiry, active, the tier (automatic by the spend of the last 12 months, or set by
// hand), points given or taken by hand (with the reason), and the points history with the documents. New makes a
// customer a member (card no. MB + the customer no. unless one is typed, e.g. a printed card's barcode).
@Component({
  selector: 'app-loyalty-members',
  imports: [ToolbarBack, TranslocoDirective, SearchSelect, Pager, DatePipe, DecimalPipe],
  templateUrl: './members.html',
})
export class LoyaltyMembers implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly service = inject(LoyaltyService);
  private readonly customers = inject(Customerservice);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);

  readonly tiers = signal<LoyaltyTier[]>([]);
  readonly list = signal<LoyaltyMemberListItem[]>([]);
  readonly loading = signal(false);
  readonly search = signal('');
  readonly tierId = signal<number | null>(null);
  readonly status = signal<number | null>(1);
  readonly page = signal(1);
  readonly pageSize = signal(25);
  readonly rows = computed(() => this.list().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));

  // The member open beside the list (null: none; enrolling: a customer is chosen first)
  readonly member = signal<LoyaltyMember | null>(null);
  readonly form = signal<LoyaltyMemberSave | null>(null);
  readonly enrolling = signal(false);
  readonly customerOptions = signal<SearchOption[]>([]);
  readonly newCustomerId = signal<number | null>(null);
  readonly adjustPoints = signal<number | null>(null);
  readonly adjustNote = signal('');
  readonly busy = signal(false);

  ngOnInit(): void {
    this.service.tiers().subscribe({ next: (l) => this.tiers.set(l ?? []), error: (e) => this.showError(e) });
    this.load();
  }

  tierName(t: LoyaltyTier): string {
    return (this.language.current() === 'ar' ? (t.nameAr || t.nameEn) : (t.nameEn || t.nameAr)) ?? '';
  }

  load(): void {
    this.loading.set(true);
    this.page.set(1);
    this.service.searchMembers({ search: this.search().trim() || null, tierId: this.tierId(), status: this.status() }).subscribe({
      next: (l) => { this.loading.set(false); this.list.set(l ?? []); },
      error: (e) => { this.loading.set(false); this.showError(e); }
    });
  }

  open(customerId: number): void {
    this.enrolling.set(false);
    this.service.member(customerId).subscribe({ next: (m) => this.show(m), error: (e) => this.showError(e) });
  }

  private show(m: LoyaltyMember): void {
    this.member.set(m);
    this.form.set({
      cardNo: m.cardNo, expiresOn: m.expiresOn ? m.expiresOn.substring(0, 10) : null, isActive: m.isActive,
      tierId: m.tierId, tierLocked: m.tierLocked, notes: m.notes,
    });
    this.adjustPoints.set(null);
    this.adjustNote.set('');
  }

  close(): void {
    this.member.set(null);
    this.form.set(null);
    this.enrolling.set(false);
  }

  // ---- New member: a customer who is not one yet ----
  startEnrol(): void {
    this.close();
    this.enrolling.set(true);
    this.newCustomerId.set(null);
    this.form.set({ cardNo: null, expiresOn: null, isActive: true, tierId: null, tierLocked: false, notes: null });
    if (this.customerOptions().length) return;
    this.customers.customerGetAll().subscribe({
      next: (list) => this.customerOptions.set((list ?? [])
        .filter(c => c.customerStatusId === 1 && (c.customerName ?? '').trim().toLowerCase() !== 'walk-in customer')
        .map(c => ({ id: c.customerId, label: c.customerName, searchText: `${c.phone ?? ''} ${c.email ?? ''}` }))),
      error: (e) => this.showError(e)
    });
  }

  setForm<K extends keyof LoyaltyMemberSave>(field: K, value: LoyaltyMemberSave[K]): void {
    this.form.update(f => f ? { ...f, [field]: value } : f);
  }

  save(): void {
    const f = this.form();
    const id = this.enrolling() ? this.newCustomerId() : this.member()?.customerId;
    if (!f) return;
    if (!id) {
      this.notice.say(this.transloco.translate('loyalty.members.chooseCustomer'), 'warning');
      return;
    }
    if (f.tierLocked && !f.tierId) {
      this.notice.say(this.transloco.translate('loyalty.members.chooseTier'), 'warning');
      return;
    }
    this.busy.set(true);
    this.service.saveMember(id, { ...f, cardNo: (f.cardNo ?? '').trim() || null, notes: (f.notes ?? '').trim() || null }).subscribe({
      next: (m) => {
        this.busy.set(false);
        this.enrolling.set(false);
        this.show(m);
        this.load();
        this.notice.say(this.transloco.translate('loyalty.members.saved', { card: m.cardNo }), 'success');
      },
      error: (e) => { this.busy.set(false); this.showError(e); }
    });
  }

  adjust(): void {
    const m = this.member();
    const points = Math.trunc(Number(this.adjustPoints()) || 0);
    if (!m) return;
    if (!points) {
      this.notice.say(this.transloco.translate('loyalty.members.adjustPointsRequired'), 'warning');
      return;
    }
    if (!this.adjustNote().trim()) {
      this.notice.say(this.transloco.translate('loyalty.members.adjustNoteRequired'), 'warning');
      return;
    }
    this.busy.set(true);
    this.service.adjust(m.customerId, points, this.adjustNote().trim()).subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.show(updated);
        this.load();
        this.notice.say(this.transloco.translate('loyalty.members.adjusted', { points }), 'success');
      },
      error: (e) => { this.busy.set(false); this.showError(e); }
    });
  }

  statusKey(m: LoyaltyMemberListItem): string {
    return !m.isActive ? 'inactive' : m.isExpired ? 'expired' : 'active';
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
