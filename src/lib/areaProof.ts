import type { AreaInfo } from '../data/areas';
import { REVIEWS } from '../data/reviews';
import { matchesNamedArea } from './areaMatch';
import { collectAreaJobs, publicJobNotes } from './localEvidence';

/**
 * Eligibility at build time only. Public CRM jobs may arrive after hydration
 * or be withdrawn without a rebuild, so they never change the robots setting.
 */
export function areaHasRealProof(area: AreaInfo): boolean {
  if (area.coverageConfirmed === false) return false;
  const hasReview = REVIEWS.some((r) => matchesNamedArea(r.location, area.name));
  const hasJobItems = collectAreaJobs(area.name).length > 0;
  const hasNotes = publicJobNotes(area.jobNotes).length > 0;
  return hasReview || hasJobItems || hasNotes;
}
