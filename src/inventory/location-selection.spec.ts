import { describe, expect, it } from 'vitest';
import { type CandidateLocationStock, rankCandidateLocations } from './location-selection.js';

function makeCandidate(overrides: Partial<CandidateLocationStock> = {}): CandidateLocationStock {
  return {
    locationId: '00000000-0000-0000-0000-000000000001',
    locationName: 'Warehouse A',
    city: 'Bengaluru',
    state: 'Karnataka',
    isActive: true,
    stock: 10,
    reserved: 0,
    serviceZonePriority: null,
    ...overrides,
  };
}

describe('rankCandidateLocations', () => {
  const delivery = {
    pincode: '560001',
    city: 'Bengaluru',
    state: 'Karnataka',
    quantity: 3,
  };

  it('excludes inactive locations and locations with insufficient available stock', () => {
    const ranked = rankCandidateLocations(
      [
        makeCandidate({
          locationId: 'inactive-sz',
          isActive: false,
          stock: 20,
          serviceZonePriority: 1,
        }),
        makeCandidate({
          locationId: 'low-avail',
          stock: 5,
          reserved: 3,
          serviceZonePriority: 1,
        }),
        makeCandidate({
          locationId: 'ok',
          stock: 5,
          reserved: 2,
        }),
      ],
      delivery,
    );

    expect(ranked.map((r) => r.locationId)).toEqual(['ok']);
  });

  it('prefers matching service zone locations ordered by lowest priority, then available DESC, then locationId ASC', () => {
    const ranked = rankCandidateLocations(
      [
        makeCandidate({ locationId: 'fallback-city', city: 'Bengaluru', state: 'Karnataka' }),
        makeCandidate({ locationId: 'sz-prio-5', serviceZonePriority: 5, stock: 20 }),
        makeCandidate({ locationId: 'sz-prio-1-b', serviceZonePriority: 1, stock: 5 }),
        makeCandidate({ locationId: 'sz-prio-1-a', serviceZonePriority: 1, stock: 5 }),
        makeCandidate({ locationId: 'sz-prio-1-high', serviceZonePriority: 1, stock: 12 }),
      ],
      delivery,
    );

    expect(ranked.map((r) => r.locationId)).toEqual([
      'sz-prio-1-high',
      'sz-prio-1-a',
      'sz-prio-1-b',
      'sz-prio-5',
      'fallback-city',
    ]);
    expect(ranked[0].tier).toBe('SERVICE_ZONE');
  });

  it('orders fallback locations as same city+state -> same city -> same state -> any active, with deterministic tie-breakers', () => {
    const ranked = rankCandidateLocations(
      [
        makeCandidate({ locationId: 'other-b', city: 'Mumbai', state: 'Maharashtra', stock: 5 }),
        makeCandidate({ locationId: 'other-a', city: 'Pune', state: 'Maharashtra', stock: 5 }),
        makeCandidate({ locationId: 'other-high', city: 'Delhi', state: 'Delhi', stock: 15 }),
        makeCandidate({ locationId: 'same-state', city: 'Mysuru', state: 'Karnataka', stock: 10 }),
        makeCandidate({
          locationId: 'same-city-diff-state',
          city: 'Bengaluru',
          state: 'OtherState',
          stock: 10,
        }),
        makeCandidate({
          locationId: 'same-city-same-state',
          city: ' bengaluru ',
          state: 'karnataka',
          stock: 4,
        }),
      ],
      delivery,
    );

    expect(ranked.map((r) => [r.locationId, r.tier])).toEqual([
      ['same-city-same-state', 'FALLBACK_SAME_CITY'],
      ['same-city-diff-state', 'FALLBACK_SAME_CITY'],
      ['same-state', 'FALLBACK_SAME_STATE'],
      ['other-high', 'FALLBACK_ANY_ACTIVE'],
      ['other-a', 'FALLBACK_ANY_ACTIVE'],
      ['other-b', 'FALLBACK_ANY_ACTIVE'],
    ]);
  });

  it('never splits across locations when no single location can fulfill full quantity', () => {
    const ranked = rankCandidateLocations(
      [
        makeCandidate({ locationId: 'loc-1', stock: 2, reserved: 0, serviceZonePriority: 1 }),
        makeCandidate({ locationId: 'loc-2', stock: 2, reserved: 0, serviceZonePriority: 2 }),
      ],
      delivery,
    );

    expect(ranked).toEqual([]);
  });
});
