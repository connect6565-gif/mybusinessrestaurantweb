import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { BannerPlacement, ShopBanner, ShopBannerSave, ShopBannersService } from '../../../core/services/settings/shop-banners';
import { LanguageService } from '../../../core/i18n/languageservice';
import { environment } from '../../../core/environments/environment';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
// The shop home page banners: the carousel slides and the two images beside it.
// Until a placement has an active banner, the shop shows its defaults there
// (the category carousel, the built-in side images).
@Component({
  selector: 'app-shopbanners',
  imports: [ToolbarBack, TranslocoDirective],
  templateUrl: './shopbanners.html',
})
export class Shopbanners implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(ShopBannersService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);

  banners = signal<ShopBanner[]>([]);
  isLoading = signal(false);
  isSaving = signal(false);

  readonly heroBanners = computed(() => this.banners().filter(b => b.placement === 'HERO'));
  readonly sideBanners = computed(() => this.banners().filter(b => b.placement === 'SIDE'));
  // The shop shows the first two active side images
  readonly sideShown = computed(() => this.sideBanners().filter(b => b.isActive).slice(0, 2).map(b => b.bannerId));

  // The add / change form (null = closed)
  editing = signal<{ id: number | null; form: ShopBannerSave; currentImage: string | null } | null>(null);
  preview = signal<string | null>(null);

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.service.getAll().subscribe({
      next: (banners) => {
        this.banners.set(banners);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.showError(err);
      }
    });
  }

  add(placement: BannerPlacement): void {
    const sameKind = this.banners().filter(b => b.placement === placement);
    const nextOrder = sameKind.length ? Math.max(...sameKind.map(b => b.sortOrder)) + 1 : 1;
    this.preview.set(null);
    this.editing.set({
      id: null,
      currentImage: null,
      form: { placement, titleEn: '', titleAr: '', subtitleEn: '', subtitleAr: '', linkUrl: '', sortOrder: nextOrder, isActive: true, image: null }
    });
  }

  edit(b: ShopBanner): void {
    this.preview.set(null);
    this.editing.set({
      id: b.bannerId,
      currentImage: this.imageUrl(b.imageUrl),
      form: {
        placement: b.placement, titleEn: b.titleEn ?? '', titleAr: b.titleAr ?? '', subtitleEn: b.subtitleEn ?? '',
        subtitleAr: b.subtitleAr ?? '', linkUrl: b.linkUrl ?? '', sortOrder: b.sortOrder, isActive: b.isActive, image: null
      }
    });
  }

  close(): void {
    this.editing.set(null);
    this.preview.set(null);
  }

  setField<K extends keyof ShopBannerSave>(field: K, value: ShopBannerSave[K]): void {
    const e = this.editing();
    if (e) this.editing.set({ ...e, form: { ...e.form, [field]: value } });
  }

  onImage(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.setField('image', file);
    if (!file) { this.preview.set(null); return; }
    const reader = new FileReader();
    reader.onload = () => this.preview.set(reader.result as string);
    reader.readAsDataURL(file);
  }

  save(): void {
    const e = this.editing();
    if (!e) return;
    if (!e.id && !e.form.image) {
      this.notice.say(this.transloco.translate('shopBanners.messages.chooseImage'), 'warning');
      return;
    }
    this.isSaving.set(true);
    this.service.save(e.id, e.form).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.close();
        this.load();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showError(err);
      }
    });
  }

  // On / off straight from the list
  toggleActive(b: ShopBanner): void {
    this.service.save(b.bannerId, {
      placement: b.placement, titleEn: b.titleEn ?? '', titleAr: b.titleAr ?? '', subtitleEn: b.subtitleEn ?? '',
      subtitleAr: b.subtitleAr ?? '', linkUrl: b.linkUrl ?? '', sortOrder: b.sortOrder, isActive: !b.isActive, image: null
    }).subscribe({ next: () => this.load(), error: (err) => this.showError(err) });
  }

  async remove(b: ShopBanner): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('shopBanners.messages.confirmDelete'), { danger: true }))) return;
    this.service.delete(b.bannerId).subscribe({ next: () => this.load(), error: (err) => this.showError(err) });
  }

  title(b: ShopBanner): string {
    return (this.language.current() === 'ar' ? (b.titleAr || b.titleEn) : (b.titleEn || b.titleAr)) ?? '';
  }

  imageUrl(path: string): string {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    return `${(environment.baseUrl ?? '').replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
  }

  private showError(err: any): void {
    if (err?.status === 403) return; // already reported by the interceptor
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
