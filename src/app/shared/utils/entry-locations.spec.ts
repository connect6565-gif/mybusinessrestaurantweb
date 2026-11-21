import { entryLocations } from './entry-locations';

describe('entryLocations', () => {
  // Giza (2) has 6 October (3); Cairo (11) has Maadi (15)
  const all = [
    { locationId: 2, isLeaf: false },
    { locationId: 3, isLeaf: true },
    { locationId: 11, isLeaf: false },
    { locationId: 15, isLeaf: true },
  ];
  const ids = (list: { locationId: number }[]) => list.map(l => l.locationId);

  it('lists last-level locations only', () => {
    expect(ids(entryLocations(all))).toEqual([3, 15]);
  });

  it("keeps an opened document's parent location so it still shows", () => {
    expect(ids(entryLocations(all, 11))).toEqual([3, 15, 11]);
  });

  it('does not repeat a current location that is already last-level', () => {
    expect(ids(entryLocations(all, 3))).toEqual([3, 15]);
  });

  it('keeps every location when the API does not send the flag (older API)', () => {
    expect(ids(entryLocations([{ locationId: 2 }, { locationId: 3 }]))).toEqual([2, 3]);
  });
});
