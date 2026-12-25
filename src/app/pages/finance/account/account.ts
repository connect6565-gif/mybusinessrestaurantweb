import { Component, ElementRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { AccountDto } from '../../../shared/dto/account-dto';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Accountservice } from '../../../core/services/finance/accountservice';
import { AccountType } from '../../../shared/interfaces/account-type';
import { AccountStatus } from '../../../shared/interfaces/account-status';
import { IAccount } from '../../../shared/interfaces/iaccount';
import { MatTreeModule } from '@angular/material/tree';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { NgTemplateOutlet } from '@angular/common';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { RecordId } from '../../../shared/components/record-id/record-id';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { showFormProblems } from '@shared/utils/form-problems';
import { saveBlob } from '@shared/utils/line-import';
@Component({
  selector: 'app-account',
  imports: [ToolbarBack, RecordId, MatTreeModule, MatIconModule, MatButtonModule, NgTemplateOutlet, ReactiveFormsModule, TranslocoDirective],
  templateUrl: './account.html',
  styleUrl: './account.css',
})
export class Account implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly accountService = inject(Accountservice);
  private readonly userStateService = inject(UserStateService);
  private readonly fb = inject(FormBuilder);
  private readonly transloco = inject(TranslocoService);
  accountNodes = signal<AccountDto[]>([]);
  selectedAccount = signal<AccountDto | null>(null);
  readonly selected = signal<string[]>([]);
  isSubmitting = false;
  formError: string | null = null;
  isAddingChild = signal<boolean>(false);
  exporting = signal(false);

  accountTypes: AccountType[] = [];
  accountStatus: AccountStatus[] = [];
  // Account natures (fixed): set on a top-level account, shared by all its sub-accounts; revenue and expenses
  // are closed at year end (closing vouchers)
  readonly natures = [1, 2, 3, 4, 5];

  accountForm: FormGroup = this.fb.group({
    accountId: [null],
    accountParentId: [null],
    accountCode: [''],
    accountReference: [''],
    accountNameAr: ['', Validators.required],
    accountNameEn: ['', Validators.required],
    accountTypeId: [0, [Validators.required, Validators.min(1)]],   // 0 = "Select type"
    accountStatusId: [1, Validators.required],
    accountBalance: [0],
    accountNote: [''],
    accountNatureId: [null as number | null]
  });

  // A sub-account shows its top-level account's nature (read-only); a top-level account chooses it
  private setNature(natureId: number | null | undefined, editable: boolean): void {
    const ctrl = this.accountForm.get('accountNatureId');
    ctrl?.setValue(natureId ?? null);
    if (editable) ctrl?.enable(); else ctrl?.disable();
  }

  natureClass(natureId: number | null | undefined): string {
    switch (Number(natureId)) {
      case 1: return 'bg-blue-50 text-blue-700 border-blue-100';
      case 2: return 'bg-orange-50 text-orange-700 border-orange-100';
      case 3: return 'bg-purple-50 text-purple-700 border-purple-100';
      case 4: return 'bg-green-50 text-green-700 border-green-100';
      case 5: return 'bg-red-50 text-red-700 border-red-100';
      default: return 'bg-gray-50 text-gray-500 border-gray-100';
    }
  }

  // Adding a top-level account, or editing one
  isTopLevelForm(): boolean {
    if (this.isAddingChild()) return false;
    const node = this.selectedAccount();
    return !node || !node.accountParentId;
  }

  private nameArInputField = viewChild<ElementRef<HTMLInputElement>>('nameArInput');
  private nameEnInputField = viewChild<ElementRef<HTMLInputElement>>('nameEnInput');
  private noteInputField = viewChild<ElementRef<HTMLInputElement>>('noteInput');

  private setFocusToArabicField() {
    // nativeElement is your raw JavaScript input element!
    this.nameArInputField()?.nativeElement.focus();
  }

  ngOnInit(): void {
    this.accountTreeViewGet();
    this.accountTypesGetAll();
    this.accountStatusGetAll();
    this.setFocusToArabicField();
  }

  accountTreeViewGet() {
    this.accountService.accountTreeViewGet().subscribe({
      next: (data) => {
        const initializedData = this.initializeNodes(data);
        this.accountNodes.set(initializedData);
      },
      error: (err) => console.error(err)
    });
  }

  // The saved chart of accounts as an Excel file, in the language of the screen
  exportExcel(): void {
    const lang = this.transloco.getActiveLang() === 'ar' ? 'ar' : 'en';
    this.exporting.set(true);
    this.accountService.exportExcel(lang).subscribe({
      next: (blob) => {
        this.exporting.set(false);
        saveBlob(blob, lang === 'ar' ? 'chart-of-accounts-ar.xlsx' : 'chart-of-accounts.xlsx');
      },
      error: (err) => {
        this.exporting.set(false);
        console.error(err);
        if (err.status === 403) return;   // already reported by the interceptor
        this.notice.say(this.transloco.translate('account.messages.exportFailed'), 'error');
      }
    });
  }

  private initializeNodes(nodes: AccountDto[]): AccountDto[] {
    return nodes.map(node => ({
      ...node,
      isExpanded: false, // Force the tree to be open so icons are visible
      children: node.children ? this.initializeNodes(node.children) : []
    }));
  }

  selectForEdit(node: AccountDto | null, isNewChild: boolean = false) {
    if (node) {
      if (isNewChild) {
        // STATE: Adding a new child UNDER this node
        this.accountForm.reset({
          accountId: null,
          accountParentId: node.accountId, // Set parent to the selected node
          accountStatusId: 1,
          accountTypeId: node.accountTypeId, // Inherit type from parent for convenience
          accountBalance: 0
        });
        this.setNature(node.accountNatureId, false);
        // We set selectedAccount but we'll use it as the PARENT later
        this.selectedAccount.set({ ...node });
        this.isAddingChild.set(true); // Track this state in your component
        this.formError = null;
        this.setFocusToArabicField();

      } else {
        // STATE: Editing this node specifically
        this.accountForm.patchValue({
          accountId: node.accountId,
          accountCode: node.accountCode,
          accountReference: node.accountReference,
          accountNameAr: node.accountNameAr,
          accountNameEn: node.accountNameEn,
          accountTypeId: node.accountTypeId,
          accountStatusId: node.accountStatusId,
          accountBalance: node.accountBalance,
          accountNote: node.accountNote
        });
        this.setNature(node.accountNatureId, !node.accountParentId);
        this.selectedAccount.set({ ...node });
        this.isAddingChild.set(false);
        this.formError = null;
        this.setFocusToArabicField();
      }
    } else {
      // STATE: Adding a root location (No parent)
      this.accountForm.reset({
        accountId: null,
        accountParentId: null,
        accountStatusId: 1,
        accountTypeId: 0,
        accountBalance: 0
      });
      this.setNature(null, true);
      this.selectedAccount.set(null);
      this.formError = null;
      this.isAddingChild.set(false);
      this.setFocusToArabicField();
    }
  }

  accountTypesGetAll() {
    this.accountService.accountTypes().subscribe({
      next: (data) => {
        console.log(data);
        this.accountTypes = data;
      },
      error: (error) => {
        console.error('Error loading account types:', error);
      }
    })
  }

  accountStatusGetAll() {
    this.accountService.accountStatuses().subscribe({
      next: (data) => {
        this.accountStatus = data;
      },
      error: (error) => {
        console.error('Error loading account statuses:', error);
      }
    })
  }

  addAccount(): void {

    const currentUserId = this.userStateService.currentUser()?.userId ?? 0;
    if (!currentUserId) {
      this.handleError(this.transloco.translate('account.messages.sessionNotFound'), 'User session not found.');
      return;
    }

    // A top-level account needs its nature (its sub-accounts take it)
    const natureMissing = this.isTopLevelForm() && !this.accountForm.get('accountNatureId')?.value;
    if (this.accountForm.invalid || natureMissing) {
      // names each missing / wrong field (the type, the names, the nature)
      showFormProblems(this.notice, this.transloco, this.accountForm, {},
        natureMissing ? [this.transloco.translate('account.messages.natureRequired')] : []);
      return;
    }

    this.isSubmitting = true;
    const formValue = this.accountForm.getRawValue();
    const activeNode = this.selectedAccount();

    if (this.isAddingChild() && activeNode) {
      // ✨ ACTION A: Create Child branch under selected parent node
      const newAccount: IAccount = {
        ...formValue,
        accountId: 0,
        accountParentId: activeNode.accountId // The selected node is the parent!
      };

      this.accountService.create(newAccount, currentUserId).subscribe({
        next: () => {
          this.notice.say(this.transloco.translate('account.messages.childCreated'), 'success');
          this.handleSuccess();
        },
        error: (err) => this.handleError(this.transloco.translate('account.messages.createFailed'), err)
      });

    } else if (activeNode && !this.isAddingChild()) {
      // ✨ ACTION B: Update Existing Account details
      const updatedAccount: IAccount = {
        ...formValue,
        accountId: activeNode.accountId,
        accountParentId: activeNode.accountParentId // Keep its existing parent mapping intact
      };

      this.accountService.update(activeNode.accountId, updatedAccount, currentUserId).subscribe({
        next: () => {
          this.notice.say(this.transloco.translate('account.messages.updated'), 'success');
          this.handleSuccess();
        },
        error: (err) => this.handleError(this.transloco.translate('account.messages.updateFailed'), err)
      });

    } else {
      // ✨ ACTION C: Create a completely new top-level Root classification
      const rootAccount: IAccount = {
        ...formValue,
        accountId: 0,
        accountParentId: null // No parent
      };

      this.accountService.create(rootAccount, currentUserId).subscribe({
        next: () => {
          this.notice.say(this.transloco.translate('account.messages.rootCreated'), 'success');
          this.handleSuccess();
        },
        error: (err) => this.handleError(this.transloco.translate('account.messages.createFailed'), err)
      });
    }
  }

  private handleSuccess() {
    const activeNode = this.selectedAccount();
    const wasAddingChild = this.isAddingChild();

    if (wasAddingChild && activeNode) {
      // ✨ FIX 1: Keep the exact same parent ID context mapped out
      // Since 'activeNode' is the actual parent object we clicked in the tree view,
      // its 'accountId' is the correct parent mapping for all sub-ledger records.
      this.accountForm.reset({
        accountId: null,
        accountParentId: activeNode.accountId,
        accountCode: 'AUTO-GENERATED',
        accountNameEn: '',
        accountNameAr: '',
        accountTypeId: activeNode.accountTypeId,
        accountStatusId: 1,
        accountBalance: 0,
        accountNote: ''
      });
      this.setNature(activeNode.accountNatureId, false);

      // Keep the flags intact so the UI stays locked in "Add Child" layout mode
      this.isAddingChild.set(true);

      // 🛡️ CRITICAL FIX 2: DO NOT set selectedAccount to null here!
      // We must keep the activeNode signal alive so the NEXT save knows who the parent is.

    } else {
      // Standard Root insertion or Edit cleanup: wipe everything completely
      this.accountForm.reset({
        accountId: null,
        accountParentId: null,
        accountCode: 'AUTO-GENERATED',
        accountBalance: 0,
        accountStatusId: 1,
        accountTypeId: 0
      });
      this.setNature(null, true);

      // Only clear the selection signal when creating root groups or completing an update edit
      this.selectedAccount.set(null);
      this.isAddingChild.set(false);
    }

    // Refresh the chart tree graphics layout stream matrix
    this.accountTreeViewGet();
    this.formError = null;
    this.setFocusToArabicField();
  }

  private handleError(msg: string, err: any) {
    this.isSubmitting = false;
    this.formError = msg;
    console.error(err);
  }

  async deleteAccount(): Promise<void> {

    this.formError = null;

    // 1. Resolve selected account entity reference
    const activeNode = this.selectedAccount();
    if (!activeNode || !activeNode.accountId) {
      this.formError = this.transloco.translate('account.messages.selectToDelete');
      return;
    }

    const accountId = activeNode.accountId;

    // 2. Security confirmation prompt for accounting users
    const confirmDelete = (await this.notice.ask(this.transloco.translate('account.messages.confirmDelete', { name: this.transloco.getActiveLang() === 'ar' ? activeNode.accountNameAr || activeNode.accountNameEn : activeNode.accountNameEn }), { danger: true }));
    if (!confirmDelete) return;

    this.isSubmitting = true;

    // 3. Chain guards: Check for transaction history AND child node branches
    this.accountService.hasTransactions(accountId).subscribe({
      next: (hasTrans) => {
        if (hasTrans) {
          this.formError = this.transloco.translate('account.messages.hasTransactions');
          this.isSubmitting = false;
          return;
        }

        // 4. Double check for downstream tree nodes to prevent database orphaning
        const hasChildren = this.checkIfNodeHasChildren(accountId);
        if (hasChildren) {
          this.formError = this.transloco.translate('account.messages.hasChildren');
          this.isSubmitting = false;
          return;
        }

        // 5. Safe to proceed with physical deletion
        this.accountService.delete(accountId).subscribe({
          next: () => {
            this.notice.say(this.transloco.translate('account.messages.deleted'), 'success');

            // 🧼 Critical state cleanups
            this.accountForm.reset({
              accountId: 0,
              accountParentId: null,
              accountStatusId: 0,
              accountTypeId: 0,
              accountBalance: 0
            });

            this.selectedAccount.set(null); // Clear the active memory pointer
            this.isAddingChild.set(false);  // Reset conditional layout flags

            this.accountTreeViewGet();      // Refresh your tree graphics engine
            this.isSubmitting = false;
          },
          error: (err) => {
            this.formError = this.transloco.translate('account.messages.deleteFailed');
            console.error(err);
            this.isSubmitting = false;
          }
        });
      },
      error: (err) => {
        this.formError = this.transloco.translate('account.messages.deleteCheckFailed');
        console.error(err);
        this.isSubmitting = false;
      }
    });
  }

  private checkIfNodeHasChildren(targetId: number): boolean {
    // Replace 'this.accountNodes' with whatever array or signal holds your raw unflattened tree dataset
    if (!this.accountNodes || !Array.isArray(this.accountNodes())) return false;

    const scanNodes = (nodes: any[]): boolean => {
      for (const node of nodes) {
        if (node.parentId === targetId || node.accountParentId === targetId) {
          return true;
        }
        if (node.children && node.children.length > 0) {
          if (scanNodes(node.children)) return true;
        }
      }
      return false;
    };

    return scanNodes(this.accountNodes());
  }


}
