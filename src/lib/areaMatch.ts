import { AREAS } from '../data/areas';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * True when a free-text `location` string (e.g. 'Islington, N1') refers to
 * the given area — matched case-insensitively against the area's name or any
 * of its postcodes. This broad match is unsuitable for local job proof.
 *
 * Matches on a word boundary, not a plain substring: a plain `includes('E1')`
 * would also match inside 'E15' or 'E14', which would wrongly pull a
 * Stratford (E15) review or photo onto the Shoreditch (E1) page. `\b` fails
 * between two word characters (digits count), so 'E1' matches only a
 * standalone 'E1' token, never as a prefix of a longer postcode.
 */
export function matchesArea(
  location: string | undefined,
  areaName: string,
  postcodes: string[],
): boolean {
  if (!location) return false;
  const needles = [areaName, ...postcodes];
  return needles.some((needle) => new RegExp(`\\b${escapeRegExp(needle)}\\b`, 'i').test(location));
}

/** Evidence must carry one explicit neighbourhood, optionally followed by
 * its district. A word boundary would also match Bow Road or Hackney Wick,
 * and a shared district cannot distinguish Angel from Islington. */
export function matchesNamedArea(location: string | undefined, areaName: string): boolean {
  if (!location) return false;
  const [name, district, extra] = location.trim().replace(/\s+/g, ' ').split(/\s*,\s*/);
  if (!name || extra !== undefined || name.toLowerCase() !== areaName.toLowerCase()) return false;
  if (district === undefined) return true;
  const area = AREAS.find(entry => entry.name.toLowerCase() === name.toLowerCase());
  return !!area?.postcodes.includes(district.toUpperCase());
}
