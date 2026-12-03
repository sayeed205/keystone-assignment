export interface DeliveryTarget {
  pincode: string;
  city: string;
  state: string;
  quantity: number;
}

export interface CandidateLocationStock {
  locationId: string;
  locationName: string;
  city: string;
  state: string;
  isActive: boolean;
  stock: number;
  reserved: number;
  serviceZonePriority: number | null;
}

export type SelectionTier =
  | 'SERVICE_ZONE'
  | 'FALLBACK_SAME_CITY'
  | 'FALLBACK_SAME_STATE'
  | 'FALLBACK_ANY_ACTIVE';

export interface RankedCandidate extends CandidateLocationStock {
  available: number;
  tier: SelectionTier;
}

function normalizeGeo(value: string): string {
  return value.trim().toLowerCase();
}

function classifyFallbackTier(
  candidate: CandidateLocationStock,
  delivery: DeliveryTarget,
): { tier: Exclude<SelectionTier, 'SERVICE_ZONE'>; rank: number } {
  const sameCity = normalizeGeo(candidate.city) === normalizeGeo(delivery.city);
  const sameState = normalizeGeo(candidate.state) === normalizeGeo(delivery.state);

  if (sameCity && sameState) {
    return { tier: 'FALLBACK_SAME_CITY', rank: 1 };
  }
  if (sameCity) {
    return { tier: 'FALLBACK_SAME_CITY', rank: 2 };
  }
  if (sameState) {
    return { tier: 'FALLBACK_SAME_STATE', rank: 3 };
  }
  return { tier: 'FALLBACK_ANY_ACTIVE', rank: 4 };
}

/**
 * Pure location-selection ranking rule:
 * 1. Only active locations with `available >= quantity` (`available = stock - reserved`) qualify.
 * 2. Service-zone locations matching `delivery.pincode` come first, ordered by lowest `priority` number.
 * 3. Fallback locations come after (used only when no service-zone location can fulfill):
 *    same city -> same state -> any active location.
 *
 * Returning all eligible candidates in exact preference order allows the transactional
 * reservation step to fall through cleanly if a higher-ranked candidate is claimed concurrently.
 */
export function rankCandidateLocations(
  candidates: CandidateLocationStock[],
  delivery: DeliveryTarget,
): RankedCandidate[] {
  const eligible = candidates
    .map((candidate) => ({
      ...candidate,
      available: candidate.stock - candidate.reserved,
    }))
    .filter((candidate) => candidate.isActive && candidate.available >= delivery.quantity);

  const serviceZoneMatches: RankedCandidate[] = eligible
    .filter((candidate) => candidate.serviceZonePriority !== null)
    .sort((a, b) => {
      const priorityDiff = (a.serviceZonePriority ?? 0) - (b.serviceZonePriority ?? 0);
      if (priorityDiff !== 0) return priorityDiff;
      const availableDiff = b.available - a.available;
      if (availableDiff !== 0) return availableDiff;
      return a.locationId.localeCompare(b.locationId);
    })
    .map((candidate) => ({
      ...candidate,
      tier: 'SERVICE_ZONE' as const,
    }));

  const fallbackMatches: RankedCandidate[] = eligible
    .filter((candidate) => candidate.serviceZonePriority === null)
    .map((candidate) => ({
      candidate,
      ...classifyFallbackTier(candidate, delivery),
    }))
    .sort((a, b) => {
      const rankDiff = a.rank - b.rank;
      if (rankDiff !== 0) return rankDiff;
      const availableDiff = b.candidate.available - a.candidate.available;
      if (availableDiff !== 0) return availableDiff;
      return a.candidate.locationId.localeCompare(b.candidate.locationId);
    })
    .map(({ candidate, tier }) => ({
      ...candidate,
      tier,
    }));

  return [...serviceZoneMatches, ...fallbackMatches];
}
