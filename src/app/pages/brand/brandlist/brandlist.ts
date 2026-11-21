import { ChangeDetectorRef, Component, Inject, inject, OnInit } from '@angular/core';
import { Brandservice } from '../../../core/services/brand/brandservice';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Brand } from '../../../shared/interfaces/brand';
import { RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
@Component({
  selector: 'app-brandlist',
  imports: [ToolbarBack, RouterLink, CommonModule, TranslocoDirective],
  templateUrl: './brandlist.html',
  styleUrl: './brandlist.css',
})
export class Brandlist implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)

  brands: Brand[] = [];
  private readonly brandservice = inject(Brandservice);
  private cdr = inject(ChangeDetectorRef);
  private readonly transloco = inject(TranslocoService);

  // The database refuses it while products use the brand, and says how many
  async deleteBrand(brand: Brand): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('brand.confirmDelete', { name: brand.brandName }), { danger: true }))) return;
    this.brandservice.brandDelete(brand.brandId).subscribe({
      next: () => {
        this.notice.say(this.transloco.translate('brand.deleted'), 'success');
        this.getAllBrands();
      },
      error: (err) => {
        if (err?.status === 403 && !err?.error?.message) return;
        this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }

  ngOnInit(): void {
    this.getAllBrands();
  }


  getAllBrands() {
    this.brandservice.getAllBrands().subscribe({
      next: (data) => {
        this.brands = data;
        this.cdr.detectChanges();
        console.log(data);
      },
      error: (err) => {
        console.log(err);
      }
    })
  }

}
