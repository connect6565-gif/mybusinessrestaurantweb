import { Directive, inject, OnInit, signal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { Shiftreadservice } from '../../core/services/sales/shiftreadservice';
import { LocationService } from '../../core/services/location/locationservice';
import { LanguageService } from '../../core/i18n/languageservice';
import { openPdf } from '../../shared/utils/open-pdf';
import { ILocation } from '../../shared/interfaces/location';
import { ShiftCashier, ShiftRead, ShiftTerminal } from '../../shared/interfaces/shift-read';

import { NoticeService } from '../../core/services/notice/notice-service';
// What the X Read and Z Read screens share: the location (last level only) and whose sales are read:
// one user's, or one POS terminal's (choosing one clears the other), or the whole location's.
@Directive()
export abstract class ShiftScope implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  protected readonly service = inject(Shiftreadservice);
  protected readonly transloco = inject(TranslocoService);
  private readonly locationService = inject(LocationService);
  private readonly language = inject(LanguageService);

  locations = signal<ILocation[]>([]);
  locationId = signal<number | null>(null);
  cashiers = signal<ShiftCashier[]>([]);
  cashierId = signal<string | null>(null);
  terminals = signal<ShiftTerminal[]>([]);
  terminalId = signal<number | null>(null);

  // The read on screen
  read = signal<ShiftRead | null>(null);
  isLoading = signal(false);

  // Called when the location or the user changes
  protected abstract scopeChanged(): void;

  ngOnInit(): void {
    this.locationService.getAssigned().subscribe({
      next: (all) => {
        const list = all.filter(l => l.isLeaf !== false)
          .sort((a, b) => (a.locationName ?? '').localeCompare(b.locationName ?? ''));
        this.locations.set(list);
        if (list.length === 1) this.selectLocation(list[0].locationId);
      },
      error: (err) => console.error('Failed to load locations', err)
    });
  }

  selectLocation(id: number | null): void {
    this.locationId.set(id);
    this.cashierId.set(null);
    this.terminalId.set(null);
    this.cashiers.set([]);
    this.terminals.set([]);
    this.read.set(null);
    if (id) this.loadCashiers();
    this.scopeChanged();
  }

  selectCashier(id: string | null): void {
    this.cashierId.set(id || null);
    if (id) this.terminalId.set(null);
    this.read.set(null);
    this.scopeChanged();
  }

  selectTerminal(id: number | null): void {
    this.terminalId.set(id || null);
    if (id) this.cashierId.set(null);
    this.read.set(null);
    this.scopeChanged();
  }

  loadCashiers(): void {
    const id = this.locationId();
    if (!id) return;
    this.service.cashiers(id).subscribe({
      next: (list) => this.cashiers.set(list),
      error: (err) => console.error('Failed to load users', err)
    });
    this.service.terminals(id).subscribe({
      next: (list) => this.terminals.set(list),
      error: (err) => console.error('Failed to load terminals', err)
    });
  }

  // X read of the chosen scope (on the Z screen: what a Z would close now)
  loadX(): void {
    const id = this.locationId();
    if (!id) return;
    this.isLoading.set(true);
    this.service.xRead(id, this.cashierId(), this.terminalId()).subscribe({
      next: (read) => {
        this.isLoading.set(false);
        this.read.set(read);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.showError(err);
      }
    });
  }

  print(read: ShiftRead | null = this.read()): void {
    if (!read) return;
    const lang = this.language.current();
    const request = read.zReportId
      ? this.service.zPrint(read.zReportId, lang)
      : this.service.xPrint(read.locationId, read.cashierId, lang, read.terminalId ?? null);
    openPdf(request, (err) => this.showError(err), this.transloco);
  }

  printZById(zReportId: number): void {
    openPdf(this.service.zPrint(zReportId, this.language.current()), (err) => this.showError(err), this.transloco);
  }

  locationName(): string {
    return this.locations().find(l => l.locationId === this.locationId())?.locationName ?? '';
  }

  // The chosen scope in words: "Main store - all users" / "Main store - Ahmad" / "Main store - POS01"
  scopeName(): string {
    const terminal = this.terminals().find(x => x.terminalId === this.terminalId());
    if (terminal) return `${this.locationName()} - ${terminal.code}${terminal.name ? ' ' + terminal.name : ''}`;
    const cashier = this.cashiers().find(c => c.userId === this.cashierId());
    const who = cashier ? (cashier.userName ?? cashier.userId) : this.transloco.translate('shiftRead.allUsers');
    return `${this.locationName()} - ${who}`;
  }

  protected showError(err: any): void {
    if (err.status === 403) return; // already reported by the interceptor
    this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
