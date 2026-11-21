import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule, FormsModule } from '@angular/forms';
import { LocationService } from '../../../core/services/location/locationservice';
import { Settingsservice } from '../../../core/services/settings/settingsservice';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ILocation } from '../../../shared/interfaces/location';
import { Location as BrowserHistory, NgTemplateOutlet } from '@angular/common';
import { Router } from '@angular/router';
import { LocationType } from '../../../shared/interfaces/location-type';
import { LocationStatus } from '../../../shared/interfaces/location-status';
import { LocationDto } from '../../../shared/dto/location-dto';
import { MatTreeModule } from '@angular/material/tree';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { atLeastOne } from '../../../shared/validators/at-least-one';
import { SearchOption, SearchSelect } from '../../../shared/components/search-select/search-select';
import { LanguageService } from '../../../core/i18n/languageservice';
import { ACCOUNTING_ROLES, AccountOption, LocationAccount } from '../../../shared/interfaces/accounting-integration';
import { RecordId } from '../../../shared/components/record-id/record-id';
import { MapPicker, MapPoint } from '../../../shared/components/map-picker/map-picker';



import { NoticeService } from '../../../core/services/notice/notice-service';

@Component({
    selector: 'app-location-list',
    standalone: true,
    imports: [RecordId, MapPicker, MatTreeModule, MatIconModule, MatButtonModule, NgTemplateOutlet, ReactiveFormsModule, FormsModule, TranslocoDirective, SearchSelect],
    templateUrl: './locationlist.html',
    styleUrl: './locationlist.css',
})


export class LocationListComponent implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)

    private readonly locationService = inject(LocationService);
    private readonly fb = inject(FormBuilder);
    private readonly transloco = inject(TranslocoService);
    private readonly history = inject(BrowserHistory);
    private readonly router = inject(Router);

    // Back to the page the user came from; opened directly (a new tab, a reload): the start page
    back(): void {
        const navigationId = (this.history.getState() as { navigationId?: number } | null)?.navigationId ?? 1;
        if (navigationId > 1) this.history.back();
        else this.router.navigate(['/start']);
    }
    private readonly language = inject(LanguageService);

    // ---- Accounts of the selected location (used when posting to accounting) ----
    readonly roles = ACCOUNTING_ROLES;
    accountRows = signal<LocationAccount[]>([]);
    ownAccounts = signal<Record<string, number | null>>({});
    accountChoices = signal<AccountOption[]>([]);
    accountsLoading = signal(false);
    accountsSaving = signal(false);
    accountsDirty = signal(false);
    accountsMessage = signal<{ ok: boolean; text: string } | null>(null);

    readonly accountOptions = computed<SearchOption[]>(() => {
        const ar = this.language.current() === 'ar';
        return this.accountChoices().map(a => ({
            id: a.accountId,
            label: `${a.accountCode ?? ''} - ${(ar ? (a.accountNameAr || a.accountNameEn) : (a.accountNameEn || a.accountNameAr)) ?? ''}`,
            searchText: `${a.accountNameEn ?? ''} ${a.accountNameAr ?? ''}`
        }));
    });

    // An existing location being edited (not while adding one)
    readonly isEditing = computed(() => !!this.selectedLocation() && !this.isAddingChild());
    // Accounts belong to last-level locations (no sub-locations), where documents are made
    readonly isLeafSelected = computed(() => (this.selectedLocation()?.children?.length ?? 0) === 0);
    readonly showAccounts = computed(() => this.isEditing() && this.isLeafSelected());

    setOwnAccount(role: string, accountId: number | null): void {
        this.ownAccounts.set({ ...this.ownAccounts(), [role]: accountId });
        this.accountsDirty.set(true);
        this.accountsMessage.set(null);
    }

    private loadAccounts(locationId: number): void {
        this.accountsLoading.set(true);
        this.accountsMessage.set(null);
        this.locationService.getAccounts(locationId).subscribe({
            next: (rows) => this.applyAccounts(rows),
            error: (err) => {
                this.accountsLoading.set(false);
                this.accountsMessage.set({ ok: false, text: err?.error?.message || this.transloco.translate('location.accounts.loadFailed') });
            }
        });
    }

    private applyAccounts(rows: LocationAccount[]): void {
        this.accountsLoading.set(false);
        this.accountsDirty.set(false);
        this.accountRows.set(rows);
        const own: Record<string, number | null> = {};
        rows.forEach(r => own[r.roleKey] = r.ownAccountId);
        this.ownAccounts.set(own);
    }

    saveAccounts(): void {
        const node = this.selectedLocation();
        if (!node || this.isAddingChild() || this.accountsSaving()) return;
        const own = this.ownAccounts();
        this.accountsSaving.set(true);
        this.locationService.saveAccounts(node.locationId, this.roles.map(roleKey => ({ roleKey, accountId: own[roleKey] ?? null }))).subscribe({
            next: (rows) => {
                this.accountsSaving.set(false);
                this.applyAccounts(rows);
                this.accountsMessage.set({ ok: true, text: this.transloco.translate('location.accounts.saved') });
            },
            error: (err) => {
                this.accountsSaving.set(false);
                if (err.status === 403) return; // already reported by the interceptor
                this.accountsMessage.set({ ok: false, text: err?.error?.message || this.transloco.translate('messages.unexpectedError') });
            }
        });
    }

    locationNodes = signal<LocationDto[]>([]);
    selectedLocation = signal<LocationDto | null>(null);
    readonly selected = signal<string[]>([]);
    isSubmitting = false;
    formError: string | null = null;
    isAddingChild = signal<boolean>(false);

    locationTypes: LocationType[] = [];
    locationStatus: LocationStatus[] = [];
    // The name in English, Arabic or both (at least one)
    locationForm: FormGroup = this.fb.group({
        locationNameEn: [''],
        locationNameAr: [''],
        locationAddress: [''],
        locationPhone: [''],
        latitude: [null as number | null],
        longitude: [null as number | null],
        geofenceRadiusM: [null as number | null],
        locationStatusId: [0, Validators.required], // Default to active status ID 1
        locationTypeId: [0, Validators.required], // Default to first location type ID 1
    }, { validators: atLeastOne('locationNameEn', 'locationNameAr') });

    locationTypesGetAll() {
        this.locationService.LocationTypes().subscribe({
            next: (data) => {
                this.locationTypes = data;
            },
            error: (error) => {
                console.error('Error loading location types:', error);
            }
        })
    }

    locationStatusGetAll() {
        this.locationService.LocationStatuses().subscribe({
            next: (data) => {
                this.locationStatus = data;
            },
            error: (error) => {
                console.error('Error loading location statuses:', error);
            }
        })
    }

    // addLocation(): void {
    //     debugger;
    //     this.formError = null;
    //     this.isSubmitting = true;

    //     if (this.locationForm.invalid) {
    //         this.formError = 'Please fill in required fields.';
    //         this.isSubmitting = false;
    //         return;
    //     }

    //     const formValue = this.locationForm.value;
    //     const selectedNode = this.selectedLocation(); // The node currently highlighted in the tree

    //     // 1. Determine if this is an Update or an Insert
    //     // We assume if selectedNode has an ID, we are EDITING it.
    //     // If we want to ADD a child, we'd usually have a separate "isAddMode" flag.
    //     const isEditMode = !!(selectedNode && selectedNode.locationId);

    //     if (isEditMode) {
    //         // --- UPDATE EXISTING ---
    //         const location: ILocation = {
    //             ...formValue,
    //             locationId: selectedNode.locationId,
    //             parentId: selectedNode.parentId // Keep existing parent
    //         };

    //         this.locationService.update(selectedNode.locationId, location).subscribe({
    //             next: () => this.handleSuccess(),
    //             error: (err) => this.handleError('Update failed', err)
    //         });

    //     } else {
    //         // --- INSERT NEW ---
    //         // If a node was selected but we are in "Add Mode", 
    //         // that node becomes the PARENT of the new location.
    //         const location: ILocation = {
    //             ...formValue,
    //             locationId: 0,
    //             // If tree selected, use its ID as parent. If nothing selected, it's a Root (0).
    //             parentId: selectedNode ? selectedNode.locationId : null
    //         };

    //         this.locationService.create(location).subscribe({
    //             next: () => this.handleSuccess(),
    //             error: (err) => this.handleError('Creation failed', err)
    //         });
    //     }
    // }

    addLocation(): void {
        this.formError = null;
        if (this.locationForm.hasError('atLeastOne')) {
            this.formError = this.transloco.translate('location.messages.nameRequired');
            return;
        }
        const formValue = this.locationForm.value;
        const activeNode = this.selectedLocation();
        if (formValue.geofenceRadiusM < 0 || (formValue.geofenceRadiusM > 0 && (formValue.latitude == null || formValue.longitude == null))) {
            this.formError = this.transloco.translate(formValue.geofenceRadiusM < 0 ? 'location.geofence.badRadius' : 'location.geofence.needsPoint');
            return;
        }

        if (this.isAddingChild() && activeNode) {
            // Create Child
            const newLocation: ILocation = {
                ...formValue,
                locationId: 0,
                parentId: activeNode.locationId // The selected node is the parent!
            };
            this.locationService.create(newLocation).subscribe({
                next: () => this.handleSuccess(),
                error: (err) => this.handleError('Creation failed', err)
            });

        } else if (activeNode) {
            // Update Existing
            const updatedLocation: ILocation = {
                ...formValue,
                locationId: activeNode.locationId,
                parentId: activeNode.parentId // Keep existing parent
            };
            this.locationService.update(activeNode.locationId, updatedLocation).subscribe({
                next: () => this.handleSuccess(),
                error: (err) => this.handleError('Update failed', err)
            });

        } else {
            // Create Root
            const rootLocation: ILocation = {
                ...formValue,
                locationId: 0,
                parentId: null // No parent
            };
            this.locationService.create(rootLocation).subscribe({
                next: () => this.handleSuccess(),
                error: (err) => this.handleError('Creation failed', err)
            });
        }
    }

    // The geofence: the centre from this device's position (stand at the location), or typed / pasted from a map
    locating = signal(false);

    useMyPosition(): void {
        if (!navigator.geolocation) {
            this.notice.say(this.transloco.translate('location.geofence.noGps'), 'warning');
            return;
        }
        this.locating.set(true);
        navigator.geolocation.getCurrentPosition(p => {
            this.locating.set(false);
            this.locationForm.patchValue({
                latitude: +p.coords.latitude.toFixed(6),
                longitude: +p.coords.longitude.toFixed(6),
                geofenceRadiusM: this.locationForm.value.geofenceRadiusM || 100,
            });
            this.locationForm.markAsDirty();
            this.notice.say(this.transloco.translate('location.geofence.positionSet', { accuracy: Math.round(p.coords.accuracy) }), 'success');
        }, err => {
            this.locating.set(false);
            this.notice.say(this.transloco.translate(err.code === err.PERMISSION_DENIED ? 'location.geofence.denied' : 'location.geofence.noGps'), 'warning');
        }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
    }

    // The map dialog: opens at the form's point; the point picked there is put in the form
    mapOpen = signal(false);

    mapPoint(): MapPoint | null {
        const { latitude, longitude } = this.locationForm.value;
        return latitude != null && longitude != null && latitude !== '' && longitude !== '' ? { latitude: +latitude, longitude: +longitude } : null;
    }

    usePoint(p: MapPoint): void {
        this.locationForm.patchValue({
            latitude: p.latitude,
            longitude: p.longitude,
            geofenceRadiusM: this.locationForm.value.geofenceRadiusM || 100,
        });
        this.locationForm.markAsDirty();
        this.mapOpen.set(false);
    }

    private handleSuccess() {
        this.isSubmitting = false;
        this.notice.say(this.transloco.translate('location.messages.saved'), 'success');
        this.locationForm.reset({ locationStatusId: 0, locationTypeId: 0 });
        this.selectedLocation.set(null); // Clear selection
        this.locationsTreeViewGet(); // Refresh tree
    }

    private handleError(msg: string, err: any) {
        this.isSubmitting = false;
        // Prefer the API's reason (e.g. the level limit from Settings)
        this.formError = err?.error?.message || msg;
        console.error(err);
    }

    // Level limit from Settings (0 = unlimited); the API enforces it too
    private readonly settingsService = inject(Settingsservice);
    readonly maxLevels = signal(0);

    canAddChild(level: number): boolean {
        return this.maxLevels() === 0 || level < this.maxLevels();
    }

    ngOnInit(): void {
        this.settingsService.getTreeLevels().subscribe({
            next: (settings) => this.maxLevels.set(this.settingsService.maxLevelsOf(settings, 'Location')),
            error: (err) => console.error('Failed to load level settings', err)
        });
        this.locationsTreeViewGet();
        this.locationTypesGetAll();
        this.locationStatusGetAll();
        this.locationService.getAccountOptions().subscribe({
            next: (list) => this.accountChoices.set(list),
            error: (err) => console.error('Failed to load accounts', err)
        });
    }

    locationsTreeViewGet() {
        this.locationService.locationsTreeViewGet().subscribe({
            next: (data) => {
                const initializedData = this.initializeNodes(data);
                this.locationNodes.set(initializedData);
            },
            error: (err) => console.error(err)
        });
    }

    private initializeNodes(nodes: LocationDto[]): LocationDto[] {
        return nodes.map(node => ({
            ...node,
            isExpanded: false, // Force the tree to be open so icons are visible
            children: node.children ? this.initializeNodes(node.children) : []
        }));
    }

    // selectForEdit(node: LocationDto | null) {
    //     if (node) {
    //         // This immediately fills the input with the node's name
    //         this.locationForm.patchValue({
    //             locationName: node.locationName,
    //             locationAddress: node.locationAddress,
    //             locationPhone: node.locationPhone,
    //             locationStatusId: node.locationStatusId,
    //             locationTypeId: node.locationTypeId,
    //         });
    //         this.selectedLocation.set(node ? { ...node } : null);
    //     }
    //     else {
    //         this.locationForm.reset();
    //         this.selectedLocation.set(null);
    //     }
    // }

    selectForEdit(node: LocationDto | null, isNewChild: boolean = false) {
        if (node) {
            if (isNewChild) {
                // STATE: Adding a new child UNDER this node
                this.locationForm.reset({
                    locationStatusId: 0,
                    locationTypeId: 0
                });
                // We set selectedLocation but we'll use it as the PARENT later
                this.selectedLocation.set({ ...node });
                this.isAddingChild.set(true); // Track this state in your component
            } else {
                // STATE: Editing this node specifically
                this.locationForm.patchValue({
                    // Before the database has both names, the current name is the English one
                    locationNameEn: node.locationNameEn ?? (node.locationNameAr ? '' : node.locationName),
                    locationNameAr: node.locationNameAr ?? '',
                    locationAddress: node.locationAddress,
                    locationPhone: node.locationPhone,
                    latitude: node.latitude ?? null,
                    longitude: node.longitude ?? null,
                    geofenceRadiusM: node.geofenceRadiusM ?? null,
                    locationStatusId: node.locationStatusId,
                    locationTypeId: node.locationTypeId,
                });
                this.selectedLocation.set({ ...node });
                this.isAddingChild.set(false);
                if (!node.children?.length) this.loadAccounts(node.locationId);
            }
        } else {
            // STATE: Adding a root location (No parent)
            this.locationForm.reset({
                locationStatusId: 0,
                locationTypeId: 0
            });
            this.selectedLocation.set(null);
            this.isAddingChild.set(false);
        }
    }

    async deleteLocation(): Promise<void> {
        this.formError = null;
        const activeNode = this.selectedLocation();
        if (!activeNode) {
            this.notice.say(this.transloco.translate('location.messages.selectToDelete'), 'warning');
            return;
        }
        // The API checks everything that uses the location (sub-locations, documents, stock, the shop setting)
        // and refuses with the reason; shown in a message box, so it is always seen
        if (!(await this.notice.ask(this.transloco.translate('location.messages.confirmDelete'), { danger: true }))) return;
        this.locationService.delete(activeNode.locationId).subscribe({
            next: () => {
                this.notice.say(this.transloco.translate('location.messages.deleted'), 'success');
                this.selectForEdit(null);
                this.locationsTreeViewGet();
            },
            error: (err) => {
                if (err?.status === 403 && !err?.error?.message) return;
                this.notice.say(err?.error?.message || this.transloco.translate('location.messages.deleteFailed'), 'error');
            }
        });
    }

}
