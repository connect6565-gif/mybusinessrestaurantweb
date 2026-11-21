import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Stockcountservice } from '../../../core/services/Inventory/stockcountservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { ILocation } from '../../../shared/interfaces/location';
import { StockCountDevice, StockCountDeviceAdd } from '../../../shared/interfaces/stock-count';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
// Inventory > Stocktaking > PDA devices: the list of PDAs. A PDA registers itself when someone signs in on it
// (api/stockcount/pda/register) and waits here to be approved; or it is added here first with the device id
// its app shows (Add PDA), and is then known when it registers. Name it, optionally tie it to one location,
// approve it. A blocked device cannot download or upload counts.
@Component({
  selector: 'app-stockcountdevices',
  imports: [SearchSelect, SearchOptionsPipe, CommonModule, TranslocoDirective],
  templateUrl: './stockcountdevices.html',
})
export class Stockcountdevices implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Stockcountservice);
  private readonly locationService = inject(LocationService);
  private readonly transloco = inject(TranslocoService);

  devices = signal<StockCountDevice[]>([]);
  locations = signal<ILocation[]>([]);
  loading = signal(false);
  busy = signal(false);
  form = signal<StockCountDeviceAdd | null>(null);
  readonly waiting = computed(() => this.devices().filter(d => !d.isActive && !d.approvedAt).length);

  ngOnInit(): void {
    this.locationService.getAssigned().subscribe({
      next: (list) => this.locations.set((list ?? []).filter(l => l.isLeaf !== false)),
      error: (err) => console.error('Failed to load locations', err)
    });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.service.devices().subscribe({
      next: (list) => { this.devices.set(list ?? []); this.loading.set(false); },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  setField(deviceId: number, field: 'deviceName' | 'notes' | 'locationId' | 'isActive', value: string | boolean | number | null): void {
    this.devices.update(list => list.map(d => {
      if (d.deviceId !== deviceId) return d;
      if (field === 'locationId') return { ...d, locationId: Number(value) || null };
      if (field === 'isActive') return { ...d, isActive: !!value };
      return { ...d, [field]: String(value) };
    }));
  }

  save(d: StockCountDevice): void {
    this.service.saveDevice(d.deviceId, {
      deviceName: d.deviceName?.trim() || null, locationId: d.locationId, isActive: d.isActive, notes: d.notes?.trim() || null
    }).subscribe({
      next: (list) => { this.devices.set(list ?? []); this.notice.say(this.transloco.translate('stockCount.devices.saved'), 'success'); },
      error: (err) => this.showError(err)
    });
  }

  // A PDA waiting since it registered itself: approve it as it is (its name / location as typed in the row)
  approve(d: StockCountDevice): void {
    this.save({ ...d, isActive: true });
  }

  openAdd(): void {
    const loc = this.locations().length === 1 ? this.locations()[0].locationId : null;
    this.form.set({ deviceKey: '', deviceName: '', locationId: loc, isActive: true, notes: '' });
  }

  patchForm(change: Partial<StockCountDeviceAdd>): void {
    this.form.update(f => f ? { ...f, ...change } : f);
  }

  add(): void {
    const f = this.form();
    if (!f) return;
    const key = f.deviceKey.trim();
    if (!key) {
      this.notice.say(this.transloco.translate('stockCount.devices.keyRequired'), 'warning');
      return;
    }
    if (this.devices().some(d => (d.deviceKey ?? '').toLowerCase() === key.toLowerCase())) {
      this.notice.say(this.transloco.translate('stockCount.devices.alreadyListed'), 'warning');
      return;
    }
    this.busy.set(true);
    this.service.addDevice({ ...f, deviceKey: key, deviceName: f.deviceName?.trim() || null, notes: f.notes?.trim() || null }).subscribe({
      next: (list) => {
        this.busy.set(false);
        this.devices.set(list ?? []);
        this.form.set(null);
        this.notice.say(this.transloco.translate('stockCount.devices.added'), 'success');
      },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  async remove(d: StockCountDevice): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('stockCount.devices.confirmDelete', { name: d.deviceName || d.deviceKey }), { danger: true }))) return;
    this.service.deleteDevice(d.deviceId).subscribe({
      next: (list) => this.devices.set(list ?? []),
      error: (err) => this.showError(err)
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
