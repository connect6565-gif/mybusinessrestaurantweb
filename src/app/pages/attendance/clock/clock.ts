import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AttendanceService } from '../../../core/services/attendance/attendanceservice';
import { TaClock, TaGeofence, TaPosition } from '../../../shared/interfaces/attendance';
import { NoticeService } from '../../../core/services/notice/notice-service';

// Time attendance > Clock in / out: the signed-in user punches in or out (the server's time is recorded).
// Works when the user is linked to an active employee (Human Resources > the employee's user).
// Geofences (Locations > the geofence): clocking in and out need this device's position inside the geofence of a
// location the employee works at (their location or their user's locations; none of those has one: any location's). The page follows the position and says how far the user is; the API checks it.
@Component({
  selector: 'app-attendance-clock',
  imports: [CommonModule, TranslocoDirective],
  templateUrl: './clock.html',
})
export class AttendanceClockPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(AttendanceService);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);

  clock = signal<TaClock | null>(null);
  now = signal(new Date());
  busy = signal(false);
  loading = signal(true);
  private offset = 0;   // server time - this computer's time

  // This device's position (followed while there are geofences) and the nearest geofence
  position = signal<TaPosition | null>(null);
  positionState = signal<'idle' | 'locating' | 'ok' | 'denied' | 'unavailable'>('idle');
  private watchId: number | null = null;

  readonly nearest = computed<{ fence: TaGeofence; distanceM: number } | null>(() => {
    const p = this.position();
    const fences = this.clock()?.geofences ?? [];
    if (!p || !fences.length) return null;
    return fences
      .map(fence => ({ fence, distanceM: Math.round(distanceM(p.latitude, p.longitude, fence.latitude, fence.longitude)) }))
      .sort((a, b) => (a.distanceM - a.fence.radiusM) - (b.distanceM - b.fence.radiusM))[0];
  });
  readonly fenced = computed(() => !!this.clock()?.geofences?.length);
  readonly inRange = computed(() => { const n = this.nearest(); return !!n && n.distanceM <= n.fence.radiusM; });

  ngOnInit(): void {
    this.load();
    const timer = setInterval(() => this.now.set(new Date(Date.now() + this.offset)), 1000);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      if (this.watchId != null) navigator.geolocation?.clearWatch(this.watchId);
    });
  }

  private follow(): void {
    if (this.watchId != null) return;
    if (!navigator.geolocation) { this.positionState.set('unavailable'); return; }
    this.positionState.set('locating');
    this.watchId = navigator.geolocation.watchPosition(
      p => this.onPosition(p),
      err => this.positionState.set(err.code === err.PERMISSION_DENIED ? 'denied' : (this.position() ? 'ok' : 'unavailable')),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 });
  }

  private onPosition(p: GeolocationPosition): void {
    this.position.set({ latitude: +p.coords.latitude.toFixed(6), longitude: +p.coords.longitude.toFixed(6), accuracyM: Math.round(p.coords.accuracy) });
    this.positionState.set('ok');
  }

  // A fresh position for the punch (the last one when the device cannot give one in time)
  private currentPosition(): Promise<TaPosition | null> {
    if (!navigator.geolocation) return Promise.resolve(this.position());
    return new Promise(resolve => navigator.geolocation.getCurrentPosition(
      p => { this.onPosition(p); resolve(this.position()); },
      err => {
        if (err.code === err.PERMISSION_DENIED) this.positionState.set('denied');
        resolve(this.position());
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }));
  }

  distanceText(m: number): string {
    return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`;
  }

  private load(): void {
    this.service.clock().subscribe({
      next: (c) => { this.loading.set(false); this.set(c); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  private set(c: TaClock): void {
    this.clock.set(c);
    if (c.linked) this.follow();   // every punch keeps where it was made; clocking in needs it with geofences
    const server = new Date(c.serverTime).getTime();
    if (!isNaN(server)) this.offset = server - Date.now();
    this.now.set(new Date(Date.now() + this.offset));
  }

  // In when the last punch of the last 24 hours was out (or none), else out
  nextIsIn(): boolean {
    const last = this.clock()?.punches[0];
    return !last || last.direction === 'O';
  }

  async punch(direction: 'I' | 'O'): Promise<void> {
    this.busy.set(true);
    const position = await this.currentPosition();
    if (this.fenced() && !this.inRange()) {
      this.busy.set(false);
      const n = this.nearest();
      this.notice.say(n
        ? this.transloco.translate('attendance.clock.geofence.outOfRange', { distance: this.distanceText(n.distanceM), location: n.fence.locationName, radius: n.fence.radiusM })
        : this.transloco.translate('attendance.clock.geofence.noPosition', { location: this.clock()?.geofences[0]?.locationName }), 'warning');
      return;
    }
    this.service.clockPunch(direction, position).subscribe({
      next: (c) => {
        this.busy.set(false);
        this.set(c);
        this.notice.say(this.transloco.translate(direction === 'I' ? 'attendance.clock.doneIn' : 'attendance.clock.doneOut'), 'success');
      },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    const e = err?.error;
    if (e?.code === 'geofence.outOfRange' || e?.code === 'geofence.noPosition') {
      this.notice.say(this.transloco.translate('attendance.clock.' + e.code, {
        distance: this.distanceText(e.distanceM ?? 0), location: e.location, radius: e.radiusM }), 'warning');
      return;
    }
    this.notice.say(e?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

// Metres between two points (haversine), as SQL's fn_GeoDistanceM
function distanceM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const d = Math.PI / 180;
  const a = Math.sin((lat2 - lat1) * d / 2) ** 2 + Math.cos(lat1 * d) * Math.cos(lat2 * d) * Math.sin((lon2 - lon1) * d / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, a)));
}
