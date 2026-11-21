// Documents are made at last-level locations only (locations without sub-locations; the API
// marks them isLeaf and refuses others). The list for a document's location dropdown: the
// last-level ones, plus the document's current location when it is not one of them, so an
// older document made at a parent location still shows its location.
// The last-level locations (no sub-locations): the only ones a transaction is made at, so the only ones to choose
export function leafLocations<T extends { isLeaf?: boolean }>(all: T[] | null | undefined): T[] {
  return (all ?? []).filter(l => l.isLeaf !== false);   // no flag (older API): keep the location
}

export function entryLocations<T extends { locationId: number; isLeaf?: boolean }>(all: T[], current?: number | null): T[] {
  const leaves = all.filter(l => l.isLeaf !== false);   // no flag (older API): keep the location
  if (current != null && !leaves.some(l => l.locationId === current)) {
    const currentLocation = all.find(l => l.locationId === current);
    if (currentLocation) return [...leaves, currentLocation];
  }
  return leaves;
}
