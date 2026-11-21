import { ChangeDetectorRef, Component, inject, NgZone, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Companyservice } from '../../../core/services/company/companyservice';
import { CompanyStateService } from '../../../core/services/company/company-state-service';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { CommonModule } from '@angular/common';
import { environment } from '../../../core/environments/environment';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { safeImageUrl } from '../../../shared/utils/safe-url';
@Component({
  selector: 'app-company',
  imports: [ToolbarBack, CommonModule, ReactiveFormsModule, TranslocoDirective],
  templateUrl: './company.html',
  styleUrl: './company.css',
})
export class Company implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)

  private fb = inject(FormBuilder);
  private companyService = inject(Companyservice);
  private readonly companyState = inject(CompanyStateService);
  private readonly transloco = inject(TranslocoService);
  private sanitizer = inject(DomSanitizer);
  private zone = inject(NgZone);
  private cdr = inject(ChangeDetectorRef);


  form!: FormGroup;
  companyId?: number;
  selectedFile?: File;
  imagebase64string: string = '';
  previewUrl?: SafeUrl;
  existingImage?: string;

  ngOnInit(): void {
    this.form = this.fb.group({
      // Nothing is required: the company is filled in when the user is ready (empty = not set)
      companyNameEn: [''],
      companyNameAr: [''],
      companyAddressEn: [''],
      companyAddressAr: [''],
      companyPhone: [''],
      companyEmail: ['', Validators.email],
    });
    this.getCompanyInfo();
  }

  getCompanyInfo() {
    this.companyService.getCompanyInfo().subscribe({
      next: (data) => {
        if (data) {
          this.companyId = data.companyId;
          this.form.patchValue(data);

          if (data.companyImageUrl) {
            this.existingImage = environment.baseUrl + '/' + data.companyImageUrl;
          }
        }
      },
      error: (err) => console.error(err)
    });
  }

  async onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const file = input.files[0];
      this.selectedFile = file;

      try {
        const base64String = await this.convertToBase64(file);
        this.zone.run(() => {
          this.imagebase64string = base64String;
          this.previewUrl = this.getSafeUrl(base64String);
          this.cdr.detectChanges();
        });
      } catch (error) {
        console.error('Error converting file to base64:', error);
      }
    }
  }

  convertToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e: any) => resolve(e.target.result);
      reader.onerror = (error) => reject(error);
      reader.readAsDataURL(file);
    });
  }

  getSafeUrl(base64: string): SafeUrl {
    return safeImageUrl(base64);
  }

  onSubmit() {
    debugger;
    const formData = new FormData();

    Object.keys(this.form.controls).forEach(key => {
      formData.append(key, this.form.get(key)?.value ?? '');   // not the text "null" for an empty field
    });

    if (this.selectedFile) {
      formData.append('companyImage', this.selectedFile);
    }

    if (this.companyId) {
      formData.append('companyId', this.companyId.toString());
      this.companyService.update(formData).subscribe({
        next: () => {
          this.companyState.refresh(); // navbar picks up the new logo / name
          this.notice.say(this.transloco.translate('company.messages.updated'), 'success');
        },
        error: (err) => console.log(err)
      });
    } else {
      this.companyService.insert(formData).subscribe({
        next: () => {
          this.companyState.refresh();
          this.notice.say(this.transloco.translate('company.messages.added'), 'success');
        },
        error: (err) => console.log(err)
      });
    }
  }


}
