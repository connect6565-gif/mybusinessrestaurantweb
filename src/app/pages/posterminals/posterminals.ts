import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { PosTerminal, PosTerminalService } from '../../core/services/pos/pos-terminal-service';
import { LocationService } from '../../core/services/location/locationservice';
import { Customerservice } from '../../core/services/customer/customerservice';
import { ILocation } from '../../shared/interfaces/location';
import { ICustomer } from '../../shared/interfaces/customer';
import { SearchSelect } from '../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../shared/components/search-select/search-options.pipe';
import { NoticeService } from '../../core/services/notice/notice-service';
import { ToolbarBack } from '../../shared/components/toolbar-back/toolbar-back';

// Administration > POS terminals: the tills of each location and their receipt settings.
//   The web POS terminal of a location (made the first time the browser POS opens there): every browser POS of the
//   location sells as it; its receipt settings and name can change, it can be turned off; no device is linked to it.
//   The terminals of the POS app (Flutter): the one device linked to each (registered in the app). Unlinking stops
//   that device from selling at once.
@Component({
  selector: 'app-posterminals',
  imports: [ToolbarBack, CommonModule, TranslocoDirective, SearchSelect, SearchOptionsPipe],
  templateUrl: './posterminals.html',
})
export class PosTerminalsPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  protected readonly service = inject(PosTerminalService);
  private readonly locationService = inject(LocationService);
  private readonly customerService = inject(Customerservice);
  private readonly transloco = inject(TranslocoService);

  locations = signal<ILocation[]>([]);
  customers = signal<ICustomer[]>([]);
  list = signal<PosTerminal[]>([]);
  locationId = signal<number | null>(null);
  loading = signal(false);
  busy = signal(false);
  form = signal<PosTerminal | null>(null);

  readonly shown = computed(() => this.list().filter(t => !this.locationId() || t.locationId === this.locationId()));

  ngOnInit(): void {
    this.locationService.getAssigned().subscribe({ next: l => this.locations.set((l ?? []).filter(x => x.isLeaf !== false)), error: () => {} });
    this.customerService.customerGetAll().subscribe({ next: l => this.customers.set(l ?? []), error: () => {} });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.service.list().subscribe({
      next: (l) => { this.list.set(l ?? []); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  openNew(): void {
    const loc = this.locationId() ?? (this.locations().length === 1 ? this.locations()[0].locationId : null);
    this.form.set({
      terminalId: 0, code: this.nextCode(), nameEn: '', nameAr: '', locationId: loc ?? 0, isActive: true, receiptHeader: '', receiptFooter: '',
      paperWidthMm: 80, defaultCustomerId: null, printerName: '', autoPrint: true, notes: '', isVirtual: false
    });
  }

  private nextCode(): string {
    const n = this.list().filter(t => !t.isVirtual).map(t => Number(t.code.replace(/\D/g, '')) || 0).reduce((a, b) => Math.max(a, b), 0) + 1;
    return 'POS' + String(n).padStart(2, '0');
  }

  // Saved as the web POS terminal of its location: it stays there
  isSavedWeb(f: PosTerminal): boolean {
    return !!f.terminalId && !!this.list().find(t => t.terminalId === f.terminalId)?.isVirtual;
  }

  edit(t: PosTerminal): void {
    this.form.set({ ...t });
  }

  patch(change: Partial<PosTerminal>): void {
    this.form.update(f => f ? { ...f, ...change } : f);
  }

  save(): void {
    const f = this.form();
    if (!f) return;
    const problems: string[] = [];
    if (!/^[A-Za-z0-9]{1,8}$/.test(f.code.trim())) problems.push(this.transloco.translate('posTerminals.messages.codeRule'));
    if (!f.locationId) problems.push(this.transloco.translate('posTerminals.messages.chooseLocation'));
    if (problems.length) {
      this.notice.warning(this.transloco.translate('posTerminals.messages.checkTitle'), null, problems);
      return;
    }
    this.busy.set(true);
    this.service.save({ ...f, code: f.code.trim().toUpperCase() }).subscribe({
      next: () => { this.busy.set(false); this.form.set(null); this.notice.say(this.transloco.translate('posTerminals.messages.saved'), 'success'); this.load(); },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  async remove(t: PosTerminal): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('posTerminals.messages.confirmDelete', { code: t.code }), { danger: true }))) return;
    this.run(this.service.delete(t.terminalId), 'posTerminals.messages.deleted');
  }

  async unlink(t: PosTerminal): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('posTerminals.messages.confirmUnlink', { code: t.code, device: t.deviceName || t.userAgent || '—' }), { danger: true }))) return;
    this.run(this.service.unlink(t.terminalId), 'posTerminals.messages.unlinked');
  }

  platformIcon(p: string | null | undefined): string {
    return p === 'ANDROID' ? 'fa-brands fa-android' : p === 'WINDOWS' ? 'fa-brands fa-windows' : 'fa-solid fa-globe';
  }

  private run(request: ReturnType<PosTerminalService['unlink']>, done: string, after?: () => void): void {
    this.busy.set(true);
    request.subscribe({
      next: () => { this.busy.set(false); this.notice.say(this.transloco.translate(done), 'success'); after?.(); this.load(); },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
