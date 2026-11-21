import { AbstractControl, FormBuilder, FormsModule, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ChangeDetectorRef, Component, inject, OnInit, signal } from '@angular/core';
import { Brandservice } from '../../../core/services/brand/brandservice';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { DomSanitizer } from '@angular/platform-browser';
import { environment } from '../../../core/environments/environment';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { RecordId } from '../../../shared/components/record-id/record-id';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { safeImageUrl } from '../../../shared/utils/safe-url';
@Component({
  selector: 'app-brand',
  imports: [RecordId, CommonModule, FormsModule, RouterLink, ReactiveFormsModule, TranslocoDirective],
  templateUrl: './brand.html',
  styleUrl: './brand.css',
})
export class Brand implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)

  private readonly formBuilder = inject(FormBuilder)
  private brandservice = inject(Brandservice);
  private readonly transloco = inject(TranslocoService);
  private domSanitizer = inject(DomSanitizer);
  private changeDetectorRef = inject(ChangeDetectorRef);
  private router = inject(Router);
  private activatedRoute = inject(ActivatedRoute)

  selectedFile?: File | null | undefined = null;
  imagebase64string: any;
  existingImage?: string;
  // Edit mode comes from the URL (/brand/:id), so the title is right from the first render
  isEditMode = signal(false);
  actualBase64ForBackend: string = '';
  currentBrandId: number = 0;

  // A name in at least one language (the API checks the same)
  brandForm = this.formBuilder.group({
    brandId: [0],
    brandNameEn: [''],
    brandNameAr: [''],
    brandDescriptionEn: ['', [Validators.maxLength(500)]],
    brandDescriptionAr: ['', [Validators.maxLength(500)]],
    brandImageUrl: [''],
    isActive: [true],
    brandImageFile: [null as File | null, [Validators.required]]
  }, {
    validators: (group: AbstractControl): ValidationErrors | null =>
      (String(group.get('brandNameEn')?.value ?? '').trim() || String(group.get('brandNameAr')?.value ?? '').trim())
        ? null : { nameRequired: true }
  })

  ngOnInit(): void {
    debugger;
    const id = Number(this.activatedRoute.snapshot.paramMap.get('id'));
    if (id) {
      this.isEditMode.set(true);
      this.currentBrandId = id;
      // The brand has its image already: choosing a new one is optional
      this.brandForm.get('brandImageFile')?.clearValidators();
      this.brandForm.get('brandImageFile')?.updateValueAndValidity();
      this.brandGetById(id);
    }
  }


  onFileSelected(event: Event) {
    debugger;
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      // 1. If there's an old preview, revoke it to free up memory
      if (this.imagebase64string && typeof this.imagebase64string === 'string') {
        URL.revokeObjectURL(this.imagebase64string);
      }
      const file = input.files[0];
      this.selectedFile = file;
      this.brandForm.patchValue({ brandImageFile: file });
      // 2. Create the new URL
      const objectUrl = URL.createObjectURL(file);
      this.imagebase64string = safeImageUrl(objectUrl);
      this.changeDetectorRef.detectChanges();
      this.convertToBase64(file).then(base64 => {
        this.actualBase64ForBackend = base64;
      });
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

  getSafeUrl(base64: string) {
    if (!base64) return '';
    return safeImageUrl(base64);
  }

  onSubmit() {
    debugger;
    if (this.brandForm.invalid) {
      this.brandForm.markAllAsTouched();
      this.notice.say(this.transloco.translate(this.brandForm.hasError('nameRequired') ? 'brand.nameRequired' : 'brand.messages.checkForm'), 'error');
      return;
    }
    const payload = this.brandForm.value;
    if (this.isEditMode()) {
      this.brandUpdate(payload);
    }
    else {
      this.brandInsert(payload);
    }

  }


  brandInsert(payload: any) {
    debugger;
    if (this.brandForm.invalid) {
      console.log(this.brandForm.valid, this.brandForm.value);
      this.brandForm.markAllAsTouched();
      return;
    }
    const formData = new FormData();
    const formValues = this.brandForm.value;
    Object.keys(formValues).forEach(key => {
      const value = formValues[key as keyof typeof formValues];
      if (key === 'brandImageFile') return;
      if (value !== null && value !== undefined) {
        formData.append(key, value.toString());
      }
    });

    if (this.selectedFile) {
      formData.append('brandImageFile', this.selectedFile);
    }

    // 3. Execution
    this.brandservice.brandInsert(formData).subscribe({
      next: (res: any) => {
        // Keep the id the database gave the new brand, so the next Save updates it instead of adding it again
        this.currentBrandId = res.brandId;
        this.brandForm.patchValue({ brandId: res.brandId });
        this.isEditMode.set(true);
        this.notice.say(this.transloco.translate('product.messages.saved'), 'success');
        // console.log('Product inserted successfully', res);
        // this.productForm.reset();
        // this.selectedFile = null; // Clear the file after success
        // this.imagebase64string = ''; // Clear the preview
        // this.route.navigate(['/products']); 
      },
      error: (err) => this.showError(err)
    });
  }

  brandUpdate(payload: any) {

    debugger;
    if (this.brandForm.invalid) {
      this.brandForm.markAllAsTouched();
      return;
    }

    const formData = new FormData();
    const formValues = this.brandForm.getRawValue();
    // 1. Loop through keys to avoid manual repetition
    Object.keys(formValues).forEach(key => {
      const value = formValues[key as keyof typeof formValues];
      // Skip the image file for now, we handle it specifically below
      if (key === 'brandImageFile') return;
      // Ensure we don't append 'undefined' or 'null' as strings
      if (value !== null && value !== undefined) {
        formData.append(key, value.toString());
      }
    });

    if (this.selectedFile) {
      formData.append('brandImageFile', this.selectedFile);
    }

    // 3. Execution
    this.brandservice.brandUpdate(this.currentBrandId, formData).subscribe({
      next: (res) => {
        console.log('Product inserted successfully', res);
        this.brandForm.reset();
        this.selectedFile = null; // Clear the file after success
        this.imagebase64string = ''; // Clear the preview
        this.router.navigate(['/brandlist']);
      },
      error: (err) => this.showError(err)
    });
  }

  brandGetById(id: number) {
    debugger;
    this.brandservice.brandGetById(id).subscribe({
      next: (res) => {
        if (res) {
          // Fill form fields
          this.brandForm.patchValue({
            brandId: res.brandId,
            brandNameEn: res.brandNameEn ?? '',
            brandNameAr: res.brandNameAr ?? '',
            brandDescriptionEn: res.brandDescriptionEn ?? '',
            brandDescriptionAr: res.brandDescriptionAr ?? '',
            brandImageUrl: res.brandImageUrl,
            isActive: res.isActive
          });
          this.currentBrandId = res.brandId;
          // Load image if exists
          if (res.brandImageUrl) {
            const baseUrl = environment.baseUrl;
            this.imagebase64string = res.brandImageUrl.startsWith('http')
              ? res.brandImageUrl
              : baseUrl + '/' + res.brandImageUrl;
          }
          this.isEditMode.set(true);
          this.changeDetectorRef.detectChanges();   // show the loaded image
        }
      },
      error: (err) => this.showError(err)
    })
  }

  private showError(err: any): void {
    if (err?.status === 403) return; // already reported by the interceptor
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }

  onResetForm() {
    debugger;
    this.brandForm.reset({
      brandNameEn: '',
      brandNameAr: '',
      brandDescriptionEn: '',
      brandDescriptionAr: '',
      brandImageUrl: '',
      isActive: true
    });
    this.selectedFile = null;
    this.imagebase64string = '';
    this.existingImage = '';
    this.isEditMode.set(false);
    this.actualBase64ForBackend = '';
    this.currentBrandId = 0;
    this.brandForm.get('brandImageFile')?.setValue(null);
    this.brandForm.get('brandImageFile')?.setValidators([Validators.required]);   // a new brand needs an image
    this.brandForm.get('brandImageFile')?.updateValueAndValidity();

    this.router.navigate(['/brand']);

    console.log(this.brandForm.valid, this.brandForm.value);

  }
}
