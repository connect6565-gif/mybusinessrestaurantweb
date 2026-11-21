import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LocationService } from '../../../core/services/location/locationservice';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { RestaurantService } from '../../../core/services/restaurant/restaurant-service';
import { ILocation } from '../../../shared/interfaces/location';
import { KitchenTicket, ServiceType } from '../../../shared/interfaces/restaurant';

// Restaurant > Kitchen screen: the tickets sent by the restaurant POS, by station. A ticket goes New -> Preparing ->
// Ready (the POS floor shows the bell) -> Served; a served one can be recalled for a while. A VOID ticket (dishes
// taken off after they were sent) is shown in red. The screen refreshes itself and beeps when a ticket comes in.
@Component({
  selector: 'app-kitchen',
  imports: [ToolbarBack, TranslocoDirective, DatePipe],
  templateUrl: './kitchen.html',
})
export class KitchenPage implements OnInit {
  private readonly restaurant = inject(RestaurantService);
  private readonly locationService = inject(LocationService);
  private readonly userState = inject(UserStateService);
  private readonly notice = inject(NoticeService);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);

  locations = signal<ILocation[]>([]);
  locationId = signal<number | null>(null);
  // undefined = every station, '' = the tickets without a station
  station = signal<string | undefined>(undefined);
  stations = signal<string[]>([]);
  tickets = signal<KitchenTicket[]>([]);
  loaded = signal(false);
  busy = signal<number | null>(null);
  sound = signal(this.remembered('sound') !== '0');
  showServed = signal(false);
  now = signal(Date.now());
  private seen = new Set<number>();
  private firstLoad = true;

  readonly columns = computed(() => [
    { status: 1, key: 'new', tickets: this.tickets().filter(t => t.statusId === 1) },
    { status: 2, key: 'preparing', tickets: this.tickets().filter(t => t.statusId === 2) },
    { status: 3, key: 'ready', tickets: this.tickets().filter(t => t.statusId === 3) },
  ]);
  readonly served = computed(() => this.tickets().filter(t => t.statusId === 4).reverse());

  ngOnInit(): void {
    this.locationService.getAssigned().subscribe({
      next: (all) => {
        const list = all.filter(l => l.isLeaf !== false);
        this.locations.set(list);
        const remembered = Number(this.remembered('location')) || null;
        this.locationId.set((list.find(l => l.locationId === remembered) ?? list[0])?.locationId ?? null);
        const station = this.remembered('station');
        this.station.set(station === null || station === '*' ? undefined : station);
        this.load();
      },
      error: (err) => this.showError(err)
    });
    this.restaurant.getPosMenu().subscribe({
      next: (menu) => this.stations.set([...new Set(menu.items.map(i => (i.kitchenStation ?? '').trim()).filter(s => !!s))].sort()),
      error: () => this.stations.set([])
    });
    const timer = setInterval(() => {
      this.now.set(Date.now());
      if (!document.hidden) this.load();
    }, 8_000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  load(): void {
    const locationId = this.locationId();
    if (!locationId) { this.loaded.set(true); return; }
    this.restaurant.getKitchen(locationId, this.station()).subscribe({
      next: (list) => {
        if (this.locationId() !== locationId) return;
        const fresh = list.filter(t => t.statusId === 1 && !this.seen.has(t.ticketId));
        list.forEach(t => this.seen.add(t.ticketId));
        if (fresh.length && !this.firstLoad && this.sound()) this.beep();
        this.firstLoad = false;
        this.tickets.set(list);
        this.loaded.set(true);
      },
      error: (err) => { this.loaded.set(true); this.showError(err); }
    });
  }

  setLocation(value: string): void {
    this.locationId.set(Number(value) || null);
    this.remember('location', value);
    this.resetSeen();
    this.load();
  }

  setStation(value: string): void {
    this.station.set(value === '*' ? undefined : value);
    this.remember('station', value);
    this.resetSeen();
    this.load();
  }

  toggleSound(): void {
    this.sound.set(!this.sound());
    this.remember('sound', this.sound() ? '1' : '0');
    if (this.sound()) this.beep();
  }

  private resetSeen(): void {
    this.seen.clear();
    this.firstLoad = true;
  }

  // The next step of a ticket (or back one: a ticket bumped by mistake)
  setStatus(t: KitchenTicket, statusId: number): void {
    if (statusId < 1 || statusId > 4) return;
    this.busy.set(t.ticketId);
    this.restaurant.setKitchenStatus(t.ticketId, statusId).subscribe({
      next: () => {
        this.busy.set(null);
        this.tickets.update(list => list.map(x => x.ticketId === t.ticketId
          ? { ...x, statusId, servedAt: statusId === 4 ? new Date().toISOString() : null } : x));
        this.load();
      },
      error: (err) => { this.busy.set(null); this.showError(err); }
    });
  }

  nextLabel(statusId: number): string {
    return this.transloco.translate(statusId === 1 ? 'kitchen.start' : statusId === 2 ? 'kitchen.markReady' : 'kitchen.markServed');
  }

  // Minutes since the ticket came in
  age(t: KitchenTicket): number {
    return Math.max(0, Math.floor((this.now() - new Date(t.createdAt).getTime()) / 60000));
  }

  ageClass(t: KitchenTicket): string {
    const m = this.age(t);
    return m >= 20 ? 'bg-red-600' : m >= 10 ? 'bg-amber-500' : 'bg-green-600';
  }

  where(t: KitchenTicket): string {
    const service = (type: ServiceType) => this.transloco.translate(type === 1 ? 'restaurant.dineIn' : type === 3 ? 'restaurant.delivery' : 'restaurant.takeaway');
    const place = t.serviceType === 1 && t.tableName ? this.transloco.translate('restaurant.tableN', { table: t.tableName }) : service(t.serviceType);
    return t.checkLabel ? `${place} · ${t.checkLabel}` : place;
  }

  abs(value: number): number {
    return Math.abs(value);
  }

  toggleFullScreen(): void {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => { /* not allowed: stays as it is */ });
  }

  // A short two-tone beep (no sound file needed)
  private beep(): void {
    try {
      const ctx = new AudioContext();
      [880, 1320].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = freq;
        osc.connect(gain);
        gain.connect(ctx.destination);
        gain.gain.setValueAtTime(0.2, ctx.currentTime + i * 0.18);
        osc.start(ctx.currentTime + i * 0.18);
        osc.stop(ctx.currentTime + i * 0.18 + 0.15);
      });
      setTimeout(() => ctx.close(), 1000);
    } catch { /* no audio: silent */ }
  }

  private remembered(key: string): string | null {
    try {
      return localStorage.getItem(`kitchen.${key}.${this.userState.currentUser()?.userId ?? ''}`);
    } catch {
      return null;
    }
  }

  private remember(key: string, value: string): void {
    try {
      localStorage.setItem(`kitchen.${key}.${this.userState.currentUser()?.userId ?? ''}`, value);
    } catch { /* storage unavailable: not remembered */ }
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
