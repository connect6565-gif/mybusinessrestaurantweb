import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ILocation } from '../../../shared/interfaces/location';
import { TranslocoDirective } from '@jsverse/transloco';

@Component({
    selector: 'app-location-detail',
    standalone: true,
    imports: [CommonModule, TranslocoDirective],
    templateUrl: './locationdetail.html',
    styleUrl: './locationdetail.css',
})
export class LocationDetailComponent {
    @Input() location: ILocation | null = null;
}
