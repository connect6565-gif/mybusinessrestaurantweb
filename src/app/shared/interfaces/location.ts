export interface ILocation {
  locationId: number;
  locationCode?: number;         // read only: given by the database when the location is added
  locationName: string;          // in the user's language (from the API)
  locationNameEn?: string | null;
  locationNameAr?: string | null;
  parentId?: number;
  locationTypeId?: number;
  locationAddress?: string;
  locationPhone?: string;
  latitude?: number;
  longitude?: number;
  geofenceRadiusM?: number | null;  // metres around latitude / longitude where employees may clock in (none: no geofence)
  locationStatusId: number;
  isLeaf?: boolean;              // no sub-locations: documents can be made here (from the API)
  pathName?: string | null;      // "Kuwait › Salmiya" (from the API; the lists show it as locationName)
}
