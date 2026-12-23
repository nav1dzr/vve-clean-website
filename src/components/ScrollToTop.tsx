import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { scrollToHashTarget } from '../lib/scrollToHash';
import { applyRouteMetadata } from '../lib/routeMetadata';
import { ROUTE_READY_EVENT } from '../lib/routeReady';

// Mounted once, above <AppRoutes />, so it runs on every navigation —
// including a Link/navigate() to a same-page or cross-page "#quote" anchor,
// which React Router intercepts and never lets the browser scroll natively.
export default function ScrollToTop() {
  const { pathname, hash, key, search } = useLocation();
  const navigate = useNavigate();
  const hashNavigationKey = hash ? key : null;

  useEffect(() => {
    // Legacy contact links include a fragment, invisible to a server redirect.
    if (pathname === '/' && (hash === '#contact' || hash === '#contact-form')) {
      navigate({ pathname: '/contact', search, hash: '#enquiry' }, { replace: true });
      return;
    }
  }, [pathname, hash, navigate, search]);

  useEffect(() => {
    applyRouteMetadata(pathname);
    let timer: ReturnType<typeof setTimeout>;
    const focusDestination = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (hash) {
          scrollToHashTarget(hash);
          return;
        }
        window.scrollTo(0, 0);
        const heading = document.querySelector<HTMLElement>('main h1');
        if (!heading) return;
        heading.classList.add('route-focus-target');
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }, 80);
    };
    focusDestination();
    window.addEventListener(ROUTE_READY_EVENT, focusDestination);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(ROUTE_READY_EVENT, focusDestination);
    };
  // A repeated CTA may navigate to the same path and hash. Its new router key
  // still represents a deliberate navigation and must scroll/focus again.
  }, [pathname, hash, hashNavigationKey]);

  return null;
}
