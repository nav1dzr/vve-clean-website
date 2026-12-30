// Indexing, canonical host, share image and 404 wiring.
//
// None of this is reachable from React state, so nothing else in the suite
// notices when it regresses — and every item here was a real defect:
//
//   - vercel.json rewrote /(.*) to /index.html, so every unknown URL returned
//     HTTP 200 with the homepage (soft 404) and a missing asset came back as
//     HTML instead of an error;
//   - og:image was the 512px app icon, which social platforms rendered as a
//     blank or cropped square;
//   - canonicals pointed at the apex, which 308-redirects to www, costing a
//     hop on every one and splitting signals across two hostnames;
//   - /leaflet (a permanent 20% discount) was fully indexable and competing
//     with the full-price service pages.
//
// These read the real files rather than a copy of the intent.

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { ROUTE_METADATA, NOT_FOUND_METADATA, metadataForPath } from '../src/lib/routeMetadata';
import { COVERAGE_POSTCODES } from '../src/data/pricing';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');

const indexHtml = read('index.html');
const prerender = read('prerender.mjs');
const metadata = read('src/lib/routeMetadata.ts');
const vercelJson = JSON.parse(read('vercel.json'));
const appRoutes = read('src/routeDefinitions.tsx');

const WWW = 'https://www.vveclean.co.uk';

describe('canonical host', () => {
  it('uses www everywhere in the head template', () => {
    // The apex 308-redirects to www; pointing metadata at it wastes a hop.
    expect(indexHtml).not.toMatch(/https:\/\/vveclean\.co\.uk/);
    expect(indexHtml).toContain(`<meta property="og:url" content="${WWW}"`);
  });

  it('builds canonicals and the sitemap from a www BASE_URL', () => {
    expect(prerender).toContain(`const BASE_URL = '${WWW}'`);
    expect(prerender).not.toMatch(/const BASE_URL = 'https:\/\/vveclean\.co\.uk'/);
  });

  it('points structured data at www', () => {
    expect(indexHtml).toContain(`"url": "${WWW}"`);
    expect(indexHtml).toContain(`"image": "${WWW}/og-image.jpg"`);
  });

  it('describes the homepage the same way in its canonical and in the sitemap', () => {
    // These used to disagree: the canonical was the bare origin and the
    // sitemap <loc> had a trailing slash, i.e. one page advertised under two
    // URL forms. Both are now `${WWW}/`.
    expect(prerender).toContain("route.path === '/' ? '/' : route.path}`");
    expect(prerender).not.toContain("route.path === '/' ? '' : route.path}`");
  });
});

describe('social share image', () => {
  it('ships a real 1200x630 file, not the app icon', () => {
    expect(existsSync(resolve(root, 'public/og-image.jpg'))).toBe(true);
    expect(indexHtml).toContain(`<meta property="og:image" content="${WWW}/og-image.jpg"`);
    expect(indexHtml).not.toMatch(/og:image" content="[^"]*android-chrome/);
  });

  it('declares dimensions and type, which crawlers use to size the preview', () => {
    expect(indexHtml).toContain('<meta property="og:image:width" content="1200"');
    expect(indexHtml).toContain('<meta property="og:image:height" content="630"');
    expect(indexHtml).toContain('<meta property="og:image:type" content="image/jpeg"');
  });

  it('provides the Twitter large-card equivalents', () => {
    expect(indexHtml).toContain('<meta name="twitter:card" content="summary_large_image"');
    expect(indexHtml).toContain(`<meta name="twitter:image" content="${WWW}/og-image.jpg"`);
  });

  it('describes the image for people who cannot see it', () => {
    expect(indexHtml).toMatch(/<meta property="og:image:alt" content="[^"]{40,}"/);
  });

  it('re-applies the share image on every prerendered route', () => {
    expect(prerender).toContain('const OG_IMAGE = `${BASE_URL}/og-image.jpg`');
    expect(prerender).toContain('twitter:image');
  });
});

describe('indexing', () => {
  it('does not duplicate stale homepage content in a noscript block', () => {
    // Every route is server-rendered during the production build. A global
    // noscript fallback would therefore add a second H1 and stale homepage
    // pricing to every prerendered page.
    expect(indexHtml).not.toContain('<noscript>');
  });

  it('defaults the template to indexable', () => {
    expect(indexHtml).toContain('<meta name="robots" content="index, follow" />');
  });

  it('marks /leaflet noindex, follow', () => {
    // A permanently discounted page must not compete in organic search with the
    // full-price service pages. `follow` keeps its outbound links useful.
    const leaflet = metadata.slice(
      metadata.indexOf("path: '/leaflet'"),
      metadata.indexOf("path: '/carpet-cleaning-london'"),
    );
    expect(leaflet).toContain("robots: 'noindex, follow'");
  });

  it('keeps the service and content pages indexable', () => {
    for (const route of [
      '/carpet-cleaning-london',
      '/sofa-cleaning-london',
      '/end-of-tenancy-cleaning-london',
      '/after-builders-cleaning-london',
      '/commercial-carpet-cleaning-london',
      '/move-in-cleaning-london',
      '/gallery',
      '/pricing',
    ]) {
      const start = metadata.indexOf(`path: '${route}'`);
      expect(start, `${route} is missing from prerender.mjs`).toBeGreaterThan(-1);
      const end = metadata.indexOf("\n  {", start);
      const block = metadata.slice(start, end);
      expect(block, `${route} must not be noindex`).not.toContain('noindex');
    }
  });

  it('marks the 404 page noindex', () => {
    const block = metadata.slice(metadata.indexOf('const notFoundRoute'));
    expect(block).toContain("robots: 'noindex, follow'");
  });
});

describe('404 handling', () => {
  it('no longer rewrites unmatched paths to the homepage', () => {
    // This single rule was the whole soft-404 bug.
    expect(vercelJson.rewrites ?? []).toEqual([]);
    expect(JSON.stringify(vercelJson)).not.toContain('/index.html');
  });

  it('keeps the security headers that were alongside it', () => {
    const keys = vercelJson.headers[0].headers.map((h) => h.key);
    expect(keys).toEqual(expect.arrayContaining([
      'X-Content-Type-Options',
      'X-Frame-Options',
      'Referrer-Policy',
      'Permissions-Policy',
    ]));
  });

  it('writes dist/404.html, which is what makes the status a real 404', () => {
    expect(prerender).toContain("writeFileSync(resolve(distDir, '404.html')");
  });

  it('also renders the branded page for in-app navigation', () => {
    // The React catch-all is the UX half; on its own it would still return 200.
    expect(appRoutes).toContain('path="*"');
    expect(appRoutes).toContain('NotFoundPage');
  });

  it('gives the 404 page no canonical link', () => {
    // A not-found page must not claim to be the canonical version of anything.
    const block = prerender.slice(prerender.indexOf('// ── 404 ──'));
    expect(block).toMatch(/replace\(\/<link rel="canonical"/);
  });
});

describe('sitemap', () => {
  it('tracks the active client and server page files, including local pages, for CSS and modification dates', () => {
    const client = read('src/clientRoutePages.ts');
    const server = read('src/ServerAppRoutes.tsx');
    for (const { path, sources } of [...ROUTE_METADATA, NOT_FOUND_METADATA]) {
      const module = sources[0].replace(/^src\//, './').replace(/\.tsx$/, '');
      expect(client, path).toContain(`import('${module}')`);
      expect(server, path).toContain(`from '${module}'`);
      for (const file of sources) expect(existsSync(resolve(root, file)), `${path} → ${file}`).toBe(true);
    }
  });

  it('is generated from the route list, not hand-maintained', () => {
    // A checked-in file drifts: the old one listed 12 URLs with every lastmod
    // frozen at 2026-07-28.
    expect(existsSync(resolve(root, 'public/sitemap.xml'))).toBe(false);
    expect(prerender).toContain("writeFileSync(resolve(distDir, 'sitemap.xml')");
  });

  it('excludes noindex routes', () => {
    expect(prerender).toContain("routes.filter((r) => (r.robots ?? 'index, follow').startsWith('index'))");
  });

  it('derives lastmod from git rather than a hardcoded date', () => {
    expect(prerender).toContain("execFileSync('git', ['log', '-1', '--format=%cs'");
    expect(prerender).not.toMatch(/<lastmod>20\d\d-\d\d-\d\d<\/lastmod>/);
  });
});

describe('business entity identity (§12)', () => {
  const schema = JSON.parse(
    indexHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1],
  );

  it('links the Move-in offer directly to its indexable canonical page', () => {
    const offer = schema.hasOfferCatalog.itemListElement.find(entry => entry.itemOffered.name === 'Move-in Deep Clean');
    const moveIn = metadataForPath('/move-in-cleaning-london');
    expect(moveIn.robots).toBe('index, follow');
    expect(moveIn.canonical).toBe(`${WWW}/move-in-cleaning-london`);
    expect(offer.itemOffered.url).toBe(moveIn.canonical);
  });

  it('welcomes London enquiries without expanding the published postcode list', () => {
    expect(schema.description).toContain('Enquiries welcome from across London');
    expect(schema.areaServed.map(area => area.name).sort())
      .toEqual(COVERAGE_POSTCODES.map(district => `${district} postcode area, London`).sort());
  });

  // sameAs is how a search engine ties this site to the same business on
  // other platforms. Every entry must be a profile that actually exists and
  // actually belongs to VVE Limited — an unverified link is a false claim
  // about identity, not a harmless extra.
  it('links only to verified profiles that belong to this business', () => {
    expect(schema.sameAs).toEqual([
      'https://www.checkatrade.com/trades/vvelimited',
      'https://www.instagram.com/vve__clean',
      'https://find-and-update.company-information.service.gov.uk/company/17234391',
    ]);
  });

  it('states the registered legal name and company number consistently', () => {
    expect(schema.legalName).toBe('VVE Limited');
    expect(schema.identifier.value).toBe('17234391');
    // The same number the About page publishes.
    expect(prerender.includes('17234391') || indexHtml.includes('17234391')).toBe(true);
  });

  it('uses one E.164 telephone number in structured data', () => {
    expect(schema.telephone).toBe('+442080502233');
  });

  // VVE Clean works at the customer's property. Queensway is a registered
  // office, not a place anyone can visit, so publishing it as the business
  // street address would misrepresent it — and contradict /contact, which
  // says plainly that there are no walk-ins.
  it('does not present the registered office as a visitable address', () => {
    expect(schema.address.streetAddress).toBeUndefined();
    expect(indexHtml).not.toContain('Queensway');
  });

  it('claims no VAT registration, since the business is not VAT registered', () => {
    expect(schema.vatID).toBeUndefined();
  });
});

describe('AI-crawler files (§12)', () => {
  // Google's June 2026 Search Central documentation update states plainly
  // that llms.txt files neither help nor hurt rankings and are not used for
  // AI features. No major AI provider has committed to reading one. Adding
  // it would be cargo cult, and the brief explicitly rules it out absent
  // authoritative evidence of benefit.
  it('does not ship an llms.txt', () => {
    expect(existsSync(resolve(root, 'public/llms.txt'))).toBe(false);
    expect(existsSync(resolve(root, 'llms.txt'))).toBe(false);
  });

  it('keeps robots.txt open and pointing at the sitemap', () => {
    const robots = read('public/robots.txt');
    expect(robots).toMatch(/^User-agent: \*/m);
    expect(robots).toMatch(/^Allow: \/$/m);
    expect(robots).toContain('https://www.vveclean.co.uk/sitemap.xml');
    // No blanket AI-crawler block: the business wants to be found.
    expect(robots).not.toMatch(/^Disallow: \/$/m);
  });
});

describe('team framing in prerendered metadata', () => {
  // The visible /about copy dropped "Owner-led service", but the og:description
  // in prerender.mjs kept it — invisible to a component test, and the text
  // social platforms and search engines actually quote. VVE Clean is a team,
  // so no route metadata should describe it as one person's operation.
  it('describes VVE Clean as a team, not an owner-led operation', () => {
    expect(prerender).not.toMatch(/owner[-\s]?(led|operated|run)/i);
  });
});

describe('GA4 wiring', () => {
  it('keeps the Ads tag consent-gated without sending a placeholder GA4 request', () => {
    const adsIndex = indexHtml.indexOf("gtag('config', 'AW-18214693277')");
    expect(adsIndex).toBeGreaterThan(-1);
    expect(indexHtml).not.toContain('G-XXXXXXXXXX');

    // Must come after the Consent Mode v2 default-deny block, not before it —
    // otherwise the GA4 config call would fire before consent state exists.
    const consentDefaultIndex = indexHtml.indexOf("gtag('consent', 'default'");
    expect(consentDefaultIndex).toBeGreaterThan(-1);
    expect(adsIndex).toBeGreaterThan(consentDefaultIndex);

    // No second gtag.js loader — GA4 shares the Ads tag's script src.
    expect(indexHtml.match(/googletagmanager\.com\/gtag\/js/g)).toHaveLength(1);
  });
});
