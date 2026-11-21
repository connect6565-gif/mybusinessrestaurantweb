import { AfterViewInit, Component, ElementRef, inject, input, OnDestroy, output, signal, viewChild } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

// A point picked on a map
export interface MapPoint {
  latitude: number;
  longitude: number;
}

// A map dialog to pick a point: click (or drag the pin) to place it, search a place, or use this device's position.
// The radius (metres) is drawn around the point. Leaflet + OpenStreetMap tiles are loaded the first time a map opens
// (nothing in the bundle). Use: @if (open) { <app-map-picker [point]="..." [radiusM]="..." (picked)="..." (closed)="..." /> }
const LEAFLET = 'https://unpkg.com/leaflet@1.9.4/dist/';
const KUWAIT: MapPoint = { latitude: 29.3759, longitude: 47.9774 };   // no point yet: the map starts here

let leafletLoading: Promise<any> | null = null;
function loadLeaflet(): Promise<any> {
  const w = window as any;
  if (w.L) return Promise.resolve(w.L);
  if (leafletLoading) return leafletLoading;
  leafletLoading = new Promise((resolve, reject) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = LEAFLET + 'leaflet.css';
    css.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
    css.crossOrigin = '';
    document.head.appendChild(css);
    const js = document.createElement('script');
    js.src = LEAFLET + 'leaflet.js';
    js.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';
    js.crossOrigin = '';
    js.onload = () => resolve(w.L);
    js.onerror = () => { leafletLoading = null; js.remove(); reject(new Error('Leaflet could not be loaded')); };
    document.head.appendChild(js);
  });
  return leafletLoading;
}

@Component({
  selector: 'app-map-picker',
  imports: [TranslocoDirective],
  templateUrl: './map-picker.html',
})
export class MapPicker implements AfterViewInit, OnDestroy {
  private readonly transloco = inject(TranslocoService);

  readonly point = input<MapPoint | null>(null);
  readonly radiusM = input<number | null>(null);
  readonly picked = output<MapPoint>();
  readonly closed = output<void>();

  private readonly mapEl = viewChild.required<ElementRef<HTMLDivElement>>('map');
  readonly current = signal<MapPoint | null>(null);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly searching = signal(false);
  readonly searchError = signal('');

  private L: any;
  private map: any;
  private marker: any;
  private circle: any;

  async ngAfterViewInit(): Promise<void> {
    this.current.set(this.point());
    try {
      this.L = await loadLeaflet();
    } catch {
      this.loading.set(false);
      this.failed.set(true);
      return;
    }
    this.loading.set(false);
    const start = this.point() ?? KUWAIT;
    this.map = this.L.map(this.mapEl().nativeElement).setView([start.latitude, start.longitude], this.point() ? 17 : 11);
    this.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(this.map);
    this.map.on('click', (e: any) => this.place(e.latlng.lat, e.latlng.lng));
    if (this.point()) this.place(start.latitude, start.longitude);
    // The dialog has just been laid out
    setTimeout(() => this.map?.invalidateSize(), 50);
  }

  ngOnDestroy(): void {
    this.map?.remove();
  }

  private place(lat: number, lng: number, zoom?: number): void {
    const p: MapPoint = { latitude: +lat.toFixed(6), longitude: +lng.toFixed(6) };
    this.current.set(p);
    const ll = [p.latitude, p.longitude];
    if (!this.marker) {
      // A plain round pin (Leaflet's default icon images would come from another folder)
      const icon = this.L.divIcon({
        className: '',
        html: '<div style="width:22px;height:22px;border-radius:50%;background:#4f46e5;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5)"></div>',
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      this.marker = this.L.marker(ll, { draggable: true, icon }).addTo(this.map);
      this.marker.on('dragend', () => { const m = this.marker.getLatLng(); this.place(m.lat, m.lng); });
    } else {
      this.marker.setLatLng(ll);
    }
    const r = this.radiusM() || 0;
    if (r > 0) {
      if (!this.circle) this.circle = this.L.circle(ll, { radius: r, color: '#4f46e5', weight: 2, fillOpacity: 0.12 }).addTo(this.map);
      else this.circle.setLatLng(ll);
    }
    if (zoom) this.map.setView(ll, zoom);
  }

  // A place name or address (OpenStreetMap's search)
  async search(text: string): Promise<void> {
    const q = text.trim();
    this.searchError.set('');
    if (!q || !this.map) return;
    this.searching.set(true);
    try {
      const lang = this.transloco.getActiveLang() === 'ar' ? 'ar' : 'en';
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=${lang}&q=${encodeURIComponent(q)}`);
      const list = res.ok ? await res.json() : [];
      if (list?.length) this.place(+list[0].lat, +list[0].lon, 17);
      else this.searchError.set(this.transloco.translate('mapPicker.notFound'));
    } catch {
      this.searchError.set(this.transloco.translate('mapPicker.searchFailed'));
    } finally {
      this.searching.set(false);
    }
  }

  myPosition(): void {
    if (!navigator.geolocation || !this.map) return;
    navigator.geolocation.getCurrentPosition(
      p => this.place(p.coords.latitude, p.coords.longitude, 18),
      () => this.searchError.set(this.transloco.translate('location.geofence.noGps')),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  }

  apply(): void {
    const p = this.current();
    if (p) this.picked.emit(p);
  }
}
