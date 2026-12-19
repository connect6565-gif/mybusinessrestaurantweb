import { Component, inject, OnInit, signal, viewChild } from '@angular/core';
import { PosCustomerAccountView } from '../../pos/pos-customer-account';
import { of, switchMap } from 'rxjs';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { Customerservice } from '../../../core/services/customer/customerservice';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ICustomer } from '../../../shared/interfaces/customer';
import { CustomerCreditCard } from '../customer-credit/customer-credit';
import { RecordId } from '../../../shared/components/record-id/record-id';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { showFormProblems } from '@shared/utils/form-problems';
@Component({
    selector: 'app-customer',
    imports: [RecordId, CommonModule, ReactiveFormsModule, TranslocoDirective, CustomerCreditCard, PosCustomerAccountView],
    templateUrl: './customer.html',
    styleUrl: './customer.css',
})
export class CustomerComponent implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)

    private formBuilder = inject(FormBuilder);
    private customerService = inject(Customerservice);
    private readonly transloco = inject(TranslocoService);
    private activatedRoute = inject(ActivatedRoute);
    private router = inject(Router);

    private readonly creditCard = viewChild(CustomerCreditCard);

    customerForm!: FormGroup;
    isEditMode: boolean = false;
    currentCustomerId: number = 0;
    // The customer account view (app-pos-customer-account: totals, membership, latest orders, points history)
    readonly showAccount = signal(false);
    isLoading: boolean = false;
    errorMessage: string = '';

    ngOnInit(): void {
        this.initializeForm();
        this.checkEditMode();
    }

    initializeForm(): void {
        this.customerForm = this.formBuilder.group({
            customerId: [{ value: 0, disabled: true }],
            customerName: ['', [Validators.required, Validators.minLength(3)]],
            email: ['', [Validators.required, Validators.email]],
            phone: ['', [Validators.required, Validators.pattern(/^\d{8,}$/)]],
            customerAddress: ['', [Validators.required, Validators.minLength(5)]],
            city: ['', [Validators.maxLength(100)]],
            customerStatusId: [true],
            notes: [''],
        });
    }

    checkEditMode(): void {
        this.activatedRoute.paramMap.subscribe((params) => {
            const id = params.get('id');
            if (id) {
                this.isEditMode = true;
                this.currentCustomerId = parseInt(id);
                this.loadCustomer(this.currentCustomerId);
            }
        });
    }

    loadCustomer(id: number): void {
        this.isLoading = true;
        this.customerService.customerGetById(id).subscribe({
            next: (customer: ICustomer) => {
                this.customerForm.patchValue(customer);
                this.isLoading = false;
            },
            error: (err) => {
                console.error('Error loading customer:', err);
                this.errorMessage = this.transloco.translate('customer.messages.loadFailed');
                this.isLoading = false;
            }
        });
    }

    onSubmit(): void {
        debugger;
        if (this.customerForm.invalid) {
            this.errorMessage = this.transloco.translate('customer.messages.fillRequired');
            showFormProblems(this.notice, this.transloco, this.customerForm);   // names each missing / wrong field
            return;
        }

        // console.log('Form Data:', this.customerForm.value);
        // return;
        this.isLoading = true;
        this.errorMessage = '';

        const fv = this.customerForm.value;
        const customerData: ICustomer = {
            customerId: this.currentCustomerId,
            customerName: fv.customerName,
            email: fv.email,
            phone: fv.phone,
            customerAddress: fv.customerAddress,
            city: (fv.city ?? '').trim(),
            customerStatusId: fv.customerStatusId ? 1 : 0,
            notes: fv.notes
        } as any;
        // console.log('Form Data:', customerData);
        // return;

        const operation = this.isEditMode
            ? this.customerService.customerUpdate(this.currentCustomerId, customerData)
            : this.customerService.customerInsert(customerData);

        // In edit mode the credit settings are saved too, after the customer
        const credit = this.isEditMode ? this.creditCard() : undefined;
        operation.pipe(switchMap((result) => credit ? credit.saveRequest() : of(result))).subscribe({
            next: () => {
                this.isLoading = false;
                this.notice.say(this.transloco.translate(this.isEditMode ? 'customer.messages.updated' : 'customer.messages.created'), 'success');
                this.router.navigate(['/customer/list']);
            },
            error: (err) => {
                console.error('Error saving customer:', err);
                // A credit rule (e.g. the account is a supplier's) comes back as { message }
                this.errorMessage = err?.error?.message || this.transloco.translate('customer.messages.saveFailed');
                this.isLoading = false;
            }
        });
    }

    // The database refuses it while a transaction has the customer or a shop account is linked, and says why
    async onDelete(): Promise<void> {
        if (!this.isEditMode || !this.currentCustomerId) return;
        if (!(await this.notice.ask(this.transloco.translate('customer.messages.confirmDelete'), { danger: true }))) return;
        this.isLoading = true;
        this.customerService.customerDelete(this.currentCustomerId).subscribe({
            next: () => {
                this.isLoading = false;
                this.notice.say(this.transloco.translate('customer.messages.deleted'), 'success');
                this.router.navigate(['/customer/list']);
            },
            error: (err) => {
                this.isLoading = false;
                if (err?.status === 403 && !err?.error?.message) return;
                this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
            }
        });
    }

    onCancel(): void {
        this.router.navigate(['/customer/list']);
    }
}
