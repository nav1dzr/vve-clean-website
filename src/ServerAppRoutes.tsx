import HomePage from './pages/WorkBehindHomePage';
import OffersPage from './pages/OffersPage';
import PricingPage from './pages/WorkBehindPricingPage';
import CommercialPage from './pages/WorkBehindCommercialPage';
import BookingPage from './pages/BookingPage';
import BookingManagementPage from './pages/BookingManagementPage';
import LeafletPage from './pages/LeafletPage';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
import TermsOfServicePage from './pages/TermsOfServicePage';
import CarpetCleaningPage from './pages/WorkBehindCarpetPage';
import SofaCleaningPage from './pages/WorkBehindSofaPage';
import CommercialCarpetPage from './pages/WorkBehindCommercialCarpetPage';
import EndOfTenancyPage from './pages/WorkBehindEndOfTenancyPage';
import AfterBuildersPage from './pages/WorkBehindAfterBuildersPage';
import MoveInPage from './pages/WorkBehindMoveInPage';
import GalleryPage from './pages/GalleryPage';
import AreaPage from './pages/WorkBehindAreaPage';
import BlogIndexPage from './pages/BlogIndexPage';
import BlogPostPage from './pages/BlogPostPage';
import HowWeCleanCarpetsPage from './pages/HowWeCleanCarpetsPage';
import HowWeCleanSofasPage from './pages/HowWeCleanSofasPage';
import HowWeCleanEndOfTenancyPage from './pages/HowWeCleanEndOfTenancyPage';
import NotFoundPage from './pages/NotFoundPage';
import AboutPage from './pages/AboutPage';
import ContactPage from './pages/WorkBehindContactPage';
import FaqPage from './pages/FaqPage';
import AppRoutes from './AppRoutes';

const pages = { HomePage, PricingPage, OffersPage, CommercialPage, BookingPage, BookingManagementPage, LeafletPage, PrivacyPolicyPage, TermsOfServicePage, CarpetCleaningPage, SofaCleaningPage, CommercialCarpetPage, EndOfTenancyPage, AfterBuildersPage, MoveInPage, GalleryPage, AreaPage, BlogIndexPage, BlogPostPage, HowWeCleanCarpetsPage, HowWeCleanSofasPage, HowWeCleanEndOfTenancyPage, NotFoundPage, AboutPage, ContactPage, FaqPage };

// Prerender and synchronous route checks use real page components, never
// React.lazy placeholders. The browser imports ClientAppRoutes instead.
export default function ServerAppRoutes() {
  return <AppRoutes pages={pages} />;
}
