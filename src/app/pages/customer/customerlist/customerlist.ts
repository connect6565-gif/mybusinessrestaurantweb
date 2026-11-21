import { Component, inject, NgZone, ChangeDetectorRef, OnInit, signal } from '@angular/core';
import { PosCustomerAccountView } from '../../pos/pos-customer-account';
import { RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ICustomer } from '../../../shared/interfaces/customer';
import { CustomerAccountLink, Customerservice, ShopAccount } from '../../../core/services/customer/customerservice';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { debounceTime, distinctUntilChanged, Subject } from 'rxjs';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
@Component({
    selector: 'app-customerlist',
    imports: [ToolbarBack, RouterLink, CommonModule, FormsModule, TranslocoDirective, PosCustomerAccountView],
    templateUrl: './customerlist.html',
    styleUrl: './customerlist.css',
})
export class Customerlist implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)

    customers: ICustomer[] = [];
    // The customer whose account view is open (app-pos-customer-account)
    readonly accountCustomerId = signal<number | null>(null);
    private readonly customerService = inject(Customerservice);
    private readonly transloco = inject(TranslocoService);
    private cdr = inject(ChangeDetectorRef);
    private zone = inject(NgZone);
    searchTerm = '';
    searchSubject = new Subject<string>();
    filteredCustomers: ICustomer[] = [];

    // Shop account of each customer (by customerId)
    links = new Map<number, CustomerAccountLink>();
    // Linking by hand: the customer, and the accounts found
    linkingCustomer: ICustomer | null = null;
    accountSearch = '';
    accounts: ShopAccount[] = [];
    private accountSearchSubject = new Subject<string>();

    ngOnInit(): void {
        this.customerGetAll();
        this.setupSearch();
        this.accountSearchSubject.pipe(debounceTime(300), distinctUntilChanged())
            .subscribe(q => this.loadAccounts(q));
    }

    loadLinks(): void {
        this.customerService.getAccountLinks().subscribe({
            next: (links) => {
                this.links = new Map(links.map(l => [l.customerId, l]));
                this.cdr.detectChanges();
            },
            error: (err) => console.error('Error fetching shop accounts of customers:', err)
        });
    }

    linkOf(customer: ICustomer): CustomerAccountLink | undefined {
        return this.links.get(customer.customerId);
    }

    // A possible match (same email): staff confirm it is the same person
    linkMatch(customer: ICustomer): void {
        const link = this.linkOf(customer);
        if (!link?.matchUserId) return;
        this.link(customer, link.matchUserId, link.matchEmail ?? '');
    }

    openLinkDialog(customer: ICustomer): void {
        this.linkingCustomer = customer;
        this.accountSearch = customer.email || customer.phone || '';
        this.loadAccounts(this.accountSearch);
    }

    closeLinkDialog(): void {
        this.linkingCustomer = null;
        this.accounts = [];
    }

    onAccountSearchChange(): void {
        this.accountSearchSubject.next(this.accountSearch);
    }

    private loadAccounts(q: string): void {
        this.customerService.searchShopAccounts(q?.trim() ?? '').subscribe({
            next: (accounts) => {
                this.accounts = accounts;
                this.cdr.detectChanges();
            },
            error: (err) => console.error('Error searching shop accounts:', err)
        });
    }

    pickAccount(account: ShopAccount): void {
        if (!this.linkingCustomer) return;
        this.link(this.linkingCustomer, account.userId, account.email ?? '', account.linkedCustomerId);
    }

    // The account's current record (if another one) is merged into this customer
    private async link(customer: ICustomer, userId: string, email: string, currentRecordId?: number | null): Promise<void> {
        const key = currentRecordId && currentRecordId !== customer.customerId
            ? 'customer.account.confirmLinkMerge' : 'customer.account.confirmLink';
        if (!(await this.notice.ask(this.transloco.translate(key, { name: customer.customerName, email, record: currentRecordId ?? '' })))) return;
        this.customerService.linkAccount(customer.customerId, userId).subscribe({
            next: () => {
                this.closeLinkDialog();
                this.notice.say(this.transloco.translate('customer.account.linked'), 'success');
                this.customerGetAll();
            },
            error: (err) => this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error')
        });
    }

    async unlink(customer: ICustomer): Promise<void> {
        const link = this.linkOf(customer);
        if (!link?.userId) return;
        if (!(await this.notice.ask(this.transloco.translate('customer.account.confirmUnlink', { name: customer.customerName, email: link.accountEmail ?? '' })))) return;
        this.customerService.unlinkAccount(customer.customerId).subscribe({
            next: () => this.loadLinks(),
            error: (err) => this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error')
        });
    }

    customerGetAll() {
        this.customerService.customerGetAll().subscribe({
            next: (data) => {
                this.customers = data;
                this.filterCustomers(this.searchTerm);
                this.cdr.detectChanges();
                this.loadLinks();
            },
            error: (err) => console.error('Error fetching customers:', err)
        });
    }

    setupSearch() {
        this.searchSubject.pipe(
            debounceTime(300),
            distinctUntilChanged()
        ).subscribe((term) => {
            this.filterCustomers(term);
        });
    }

    onSearchChange() {
        this.searchSubject.next(this.searchTerm);
    }

    filterCustomers(term: string) {
        if (!term.trim()) {
            this.filteredCustomers = this.customers;
        } else {
            const lowerTerm = term.toLowerCase();
            this.filteredCustomers = this.customers.filter(customer =>
                customer.customerName.toLowerCase().includes(lowerTerm) ||
                customer.email.toLowerCase().includes(lowerTerm) ||
                customer.phone.includes(term)
            );
        }
    }

    async deleteCustomer(id: number) {
        if ((await this.notice.ask(this.transloco.translate('customer.messages.confirmDelete'), { danger: true }))) {
            this.customerService.customerDelete(id).subscribe({
                next: () => {
                    this.customerGetAll();
                    this.notice.say(this.transloco.translate('customer.messages.deleted'), 'success');
                },
                // e.g. "it is used in 6 sales": the reason the database gives
                error: (err) => {
                    if (err?.status === 403 && !err?.error?.message) return;
                    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
                }
            });
        }
    }
}
