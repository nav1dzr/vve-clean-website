export const COMPANY_DETAILS_HREF = '/about#company-details';
export const COMPANY_IDENTITY = 'VVE Limited trading as VVE Clean. Registered in England and Wales, company number 17234391.';
// This is the existing public contact address. It is separate from the registered office.
export const PUBLIC_CONTACT_ADDRESS = "23-25 Queensway, London W2 4QP";
export const MOBILE_SERVICE = 'We come to your property in East and North London by appointment. For other London postcodes, ask us to check availability.';

// This is public website copy. Only set it to an address approved for publication
// after checking Companies House. Never read a private CRM or billing address.
export const PUBLIC_REGISTERED_OFFICE: string | null = null;

type BuildTarget = { VERCEL?: string; VERCEL_ENV?: string; VERCEL_TARGET_ENV?: string };

export function assertCompanyDisclosure(target: BuildTarget, office: string | null = PUBLIC_REGISTERED_OFFICE) {
  const production = target.VERCEL_ENV === 'production' || target.VERCEL_TARGET_ENV === 'production';
  const unknownHostTarget = target.VERCEL === '1' && !target.VERCEL_ENV && !target.VERCEL_TARGET_ENV;
  if ((production || unknownHostTarget) && !office?.trim()) {
    throw new Error('Release blocked. Verify and approve the public registered office in the Company details section first.');
  }
}
