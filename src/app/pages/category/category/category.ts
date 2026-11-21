import { ChangeDetectorRef, Component, inject, Input, NgModule, NgZone, OnInit, Output, signal } from '@angular/core';
import { CategoryDto } from '../../../shared/dto/category-dto';
import { Categoryservice } from '../../../core/services/category/categoryservice';
import { Settingsservice } from '../../../core/services/settings/settingsservice';
import { MatTreeModule } from '@angular/material/tree';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { NgTemplateOutlet } from '@angular/common';
import { AbstractControl, FormBuilder, FormGroup, FormsModule, NgModel, ValidationErrors, Validators, ReactiveFormsModule } from '@angular/forms';
import { DomSanitizer } from '@angular/platform-browser';
import { environment } from '../../../core/environments/environment';
import { RecordId } from '../../../shared/components/record-id/record-id';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { safeImageUrl } from '../../../shared/utils/safe-url';
@Component({
  selector: 'app-category',
  standalone: true,
  imports: [ToolbarBack, RecordId, MatTreeModule, MatIconModule, MatButtonModule, NgTemplateOutlet, FormsModule, ReactiveFormsModule, TranslocoDirective],
  templateUrl: './category.html',
  styleUrls: ['./category.css'],
})
export class Category implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)

  private readonly categoryService = inject(Categoryservice);
  private readonly fb = inject(FormBuilder);
  private readonly transloco = inject(TranslocoService);

  categoryNodes = signal<CategoryDto[]>([]);
  selectedCategory = signal<CategoryDto | null>(null); // 3. Signal for selection
  readonly selected = signal<string[]>([]);
  isSubmitting = false;
  formError: string | null = null;
  isAddingChild = signal<boolean>(false);

  selectedFile: File | null = null;
  imagebase64string: any = null;
  private sanitizer = inject(DomSanitizer)
  private cdr = inject(ChangeDetectorRef);
  private zone = inject(NgZone);

  // A name in at least one language (the API checks the same)
  categoryForm: FormGroup = this.fb.group({
    categoryNameEn: [''],
    categoryNameAr: [''],
    categoryDescriptionEn: [''],
    categoryDescriptionAr: [''],
    slugEn: [''],
    slugAr: [''],
    categoryImageUrl: [''],
    isActive: [true],
    categoryImage: [null, Validators.required]
  }, {
    validators: (group: AbstractControl): ValidationErrors | null =>
      (String(group.get('categoryNameEn')?.value ?? '').trim() || String(group.get('categoryNameAr')?.value ?? '').trim())
        ? null : { nameRequired: true }
  });

  // Level limit from Settings (0 = unlimited); the API enforces it too
  private readonly settingsService = inject(Settingsservice);
  readonly maxLevels = signal(0);

  canAddChild(level: number): boolean {
    return this.maxLevels() === 0 || level < this.maxLevels();
  }

  ngOnInit(): void {
    this.getCategoryTree();
    this.settingsService.getTreeLevels().subscribe({
      next: (settings) => this.maxLevels.set(this.settingsService.maxLevelsOf(settings, 'Category')),
      error: (err) => console.error('Failed to load level settings', err)
    });
  }

  private prepareFormData(): FormData {
    const fd = new FormData();
    const formValue = this.categoryForm.value;
    const current = this.selectedCategory();
    const addingChild = this.isAddingChild();

    // 1. ID Logic
    if (current && !addingChild) {
      // We are EDITING 'current'
      fd.append('CategoryId', current.categoryId.toString());
      if (current.categoryParentId) {
        fd.append('CategoryParentId', current.categoryParentId.toString());
      }
    } else if (current && addingChild) {
      // We are CREATING a new category under 'current'
      fd.append('CategoryParentId', current.categoryId.toString());
    }

    // 2. Form Fields
    fd.append('CategoryNameEn', formValue.categoryNameEn || '');
    fd.append('CategoryNameAr', formValue.categoryNameAr || '');
    fd.append('CategoryDescriptionEn', formValue.categoryDescriptionEn || '');
    fd.append('CategoryDescriptionAr', formValue.categoryDescriptionAr || '');
    fd.append('SlugEn', formValue.slugEn || '');
    fd.append('SlugAr', formValue.slugAr || '');
    // The API reads true / false (a new form's 0 would be refused as invalid)
    fd.append('IsActive', formValue.isActive ? 'true' : 'false');

    // 3. Image Handling
    if (formValue.categoryImage instanceof File) {
      // New file uploaded
      fd.append('CategoryImage', formValue.categoryImage);
    } else if (formValue.categoryImageUrl) {
      // No new file, keep existing reference
      fd.append('CategoryImageUrl', formValue.categoryImageUrl);
    }

    return fd;
  }

  onSave() {
    if (this.categoryForm.invalid) {
      this.categoryForm.markAllAsTouched();
      // Say what is missing instead of doing nothing
      const missing: string[] = [];
      if (this.categoryForm.hasError('nameRequired')) missing.push(this.transloco.translate('category.messages.nameRequired'));
      if (this.categoryForm.get('categoryImage')?.invalid) missing.push(this.transloco.translate('category.messages.imageRequired'));
      if (missing.length) this.notice.say(missing.join('\n'), 'warning');
      return;
    }

    const formData = this.prepareFormData();
    const isUpdate = this.selectedCategory() !== null && !this.isAddingChild();

    const request$ = isUpdate
      ? this.categoryService.updateCategory(formData)
      : this.categoryService.create(formData);

    request$.subscribe({
      next: (res) => {
        this.notice.say(this.transloco.translate(isUpdate ? 'category.messages.updated' : 'category.messages.created'), 'success');
        this.getCategoryTree();
        this.resetFormState();
        this.imagebase64string = null; // Clear preview
      },
      error: (err) => {
        console.error('Operation failed', err);
        // e.g. the level limit from Settings
        this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }

  // The database refuses it while sub-categories, products or stock counts use it, and says which
  async onDelete() {
    const current = this.selectedCategory();
    if (!current || this.isAddingChild()) return;
    if (!(await this.notice.ask(this.transloco.translate('category.messages.confirmDelete', { name: current.categoryName ?? '' }), { danger: true }))) return;
    this.categoryService.delete(current.categoryId).subscribe({
      next: () => {
        this.notice.say(this.transloco.translate('category.messages.deleted'), 'success');
        this.getCategoryTree();
        this.resetFormState();
        this.imagebase64string = null;
      },
      error: (err) => {
        if (err?.status === 403 && !err?.error?.message) return;
        this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }

  resetFormState() {
    this.selectedCategory.set(null);
    this.categoryForm.reset({
      isActive: true,
      categoryNameEn: '', categoryNameAr: '',
      categoryDescriptionEn: '', categoryDescriptionAr: '',
      slugEn: '', slugAr: '',
      categoryImageUrl: '',
      categoryImage: null
    });
  }
  async onFileSelected(event: Event) {
    debugger;
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const file = input.files[0];
      this.selectedFile = file;
      this.categoryForm.patchValue({ categoryImage: file });
      this.categoryForm.get('categoryImage')?.updateValueAndValidity();
      try {
        const base64String = await this.convertToBase64(file);
        this.zone.run(() => {
          // تحديث المتغير بالصورة الجديدة المرفوعة
          this.imagebase64string = base64String;
          this.cdr.detectChanges();
        });
      } catch (error) {
        console.error('Error:', error);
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

  getSafeUrl(base64: any) {
    if (!base64) return '';
    return safeImageUrl(base64);
  }

  // selectForEdit(node: CategoryDto | null) {
  //   // We spread it {...node} to avoid editing the tree in real-time before saving
  //   this.selectedCategory.set(node ? { ...node } : null);
  //   if (this.selectedCategory()?.categoryImageUrl) {
  //     const baseUrl = environment.baseUrl;
  //     const category = this.selectedCategory();
  //     const imageUrl = category?.categoryImageUrl ?? '';
  //     this.imagebase64string = imageUrl.startsWith('http') ? imageUrl : `${baseUrl}/${imageUrl}`;
  //   }
  // }

  selectForEdit(node: CategoryDto | null, isNewChild: boolean = false) {
    if (node) {
      if (isNewChild) {
        // STATE: Adding a new child UNDER this node
        this.categoryForm.reset({
          categoryNameEn: '', categoryNameAr: '', categoryDescriptionEn: '', categoryDescriptionAr: '', slugEn: '', slugAr: '', categoryImageUrl: '', isActive: true, categoryImage: null
        });
        this.imagebase64string = null;
        this.selectedCategory.set({ ...node });
        this.isAddingChild.set(true);

        // Child needs a new image? Set required
        this.categoryForm.get('categoryImage')?.setValidators([Validators.required]);
      } else {
        // STATE: Editing this node specifically
        this.categoryForm.patchValue({
          categoryNameEn: node.categoryNameEn ?? '',
          categoryNameAr: node.categoryNameAr ?? '',
          categoryDescriptionEn: node.categoryDescriptionEn ?? '',
          categoryDescriptionAr: node.categoryDescriptionAr ?? '',
          slugEn: node.slugEn ?? '',
          slugAr: node.slugAr ?? '',
          categoryImageUrl: node.categoryImageUrl,
          isActive: node.isActive,
          categoryImage: null // Reset file input
        });
        this.selectedCategory.set({ ...node });
        this.isAddingChild.set(false);

        // UPDATE MODE: Image is NOT required because one already exists
        this.categoryForm.get('categoryImage')?.setValidators(null);

        if (node.categoryImageUrl) {
          const baseUrl = environment.baseUrl;
          const imageUrl = node.categoryImageUrl;
          this.imagebase64string = imageUrl.startsWith('http') ? imageUrl : `${baseUrl}/${imageUrl}`;
        }
      }
    } else {
      // STATE: Adding a root location
      this.categoryForm.reset({
        categoryNameEn: '', categoryNameAr: '', categoryDescriptionEn: '', categoryDescriptionAr: '', slugEn: '', slugAr: '', categoryImageUrl: '', isActive: true, categoryImage: null
      });
      this.imagebase64string = null;
      this.selectedCategory.set(null);
      this.isAddingChild.set(false);

      // ROOT CREATE: Image is required
      this.categoryForm.get('categoryImage')?.setValidators([Validators.required]);
    }

    // Mandatory to tell Angular to re-check the status
    this.categoryForm.get('categoryImage')?.updateValueAndValidity();
  }

  getCategoryTree() {
    this.categoryService.getCategoryTree().subscribe({
      next: (data) => {
        // Map the data to ensure every node has isExpanded = true by default
        const initializedData = this.initializeNodes(data);
        this.categoryNodes.set(initializedData);
        console.log(this.categoryNodes());
      },
      error: (err) => console.error(err)
    });
  }

  private initializeNodes(nodes: CategoryDto[]): CategoryDto[] {
    return nodes.map(node => ({
      ...node,
      isExpanded: false, // Force the tree to be open so icons are visible
      children: node.children ? this.initializeNodes(node.children) : []
    }));
  }


  // onUpdate() {
  //   debugger;
  //   const data = this.selectedCategory();
  //   if (!data) return;

  //   const formData = new FormData();

  //   // Append scalar values
  //   formData.append('CategoryId', data.categoryId.toString());
  //   if (data.categoryParentId !== null) {
  //     formData.append('CategoryParentId', data.categoryParentId.toString());
  //   }
  //   formData.append('CategoryName', data.categoryName || '');
  //   formData.append('CategoryDescription', data.categoryDescription || '');
  //   formData.append('Slug', data.slug || '');
  //   formData.append('CategoryImageUrl', data.categoryImageUrl || '');
  //   formData.append('IsActive', data.isActive.toString());
  //   formData.append('CategoryLevel', data.categoryLevel.toString());

  //   // Append file (if selected)
  //   if (data.categoryImageUrl) {
  //     formData.append('CategoryImage', data.categoryImageUrl);
  //   }

  //   // ⚠️ Children list: usually you don’t send nested objects via FormData directly.
  //   // If needed, you can serialize to JSON:
  //   if (data.children && data.children.length > 0) {
  //     formData.append('Children', JSON.stringify(data.children));
  //   }

  //   this.categoryService.updateCategory(formData).subscribe({
  //     next: (res) => {
  //       alert('Category updated successfully!');
  //       this.getCategoryTree(); // Refresh the list
  //       this.selectedCategory.set(null); // Close the form
  //     },
  //     error: (err) => console.error('Update failed', err)
  //   });
  // }

  private handleSuccess() {
    this.isSubmitting = false;
    this.categoryForm.reset({ categoryNameEn: '', categoryNameAr: '', categoryDescriptionEn: '', categoryDescriptionAr: '', slugEn: '', slugAr: '', categoryImageUrl: '', isActive: true });
    this.selectedCategory.set(null); // Clear selection
    this.getCategoryTree(); // Refresh tree
  }

  private handleError(msg: string, err: any) {
    this.isSubmitting = false;
    this.formError = msg;
    console.error(err);
  }



}
