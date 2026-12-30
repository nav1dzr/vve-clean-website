export const COMPANY_DETAILS_HREF = '/about#company-details';
export const COMPANY_IDENTITY = 'VVE Limited trading as VVE Clean. Registered in England and Wales, company number 17234391.';
// This is the existing public contact address. It is separate from the registered office.
export const PUBLIC_CONTACT_ADDRESS = "23-25 Queensway, London W2 4QP";
export const MOBILE_SERVICE = 'We come to your property in East and North London by appointment. For other London postcodes, ask us to check availability.';

type BuildTarget = { VERCEL?: string; VERCEL_ENV?: string; VERCEL_TARGET_ENV?: string };

// Only the existing public contact address is approved for this release.
// The registered office remains outstanding. Never substitute an address
// from a customer record, business settings or a Companies House lookup.
export function assertCompanyDisclosure(target: BuildTarget, contact: string | null = PUBLIC_CONTACT_ADDRESS) {
  const production = target.VERCEL_ENV === 'production' || target.VERCEL_TARGET_ENV === 'production';
  const unknownHostTarget = target.VERCEL === '1' && !target.VERCEL_ENV && !target.VERCEL_TARGET_ENV;
  if ((production || unknownHostTarget) &&
      (contact !== PUBLIC_CONTACT_ADDRESS || !/London,? W2\s*\d[A-Z]{2}$/.test(contact))) {
    throw new Error('Release blocked. Use the approved public W2 contact address only.');
  }
}
