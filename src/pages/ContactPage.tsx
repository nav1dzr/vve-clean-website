import Contact from '../components/Contact';
import { useSearchParams } from 'react-router-dom';
import { CONTACT_FAQS, contactPreset } from '../data/contactContent';
import FaqSchema from '../components/FaqSchema';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import MobileStickyFooter from '../components/MobileStickyFooter';


export default function ContactPage() {
  const [params] = useSearchParams();
  // Only a recognised service key can preselect the enquiry. Never render raw URL input.
  const { initialService, initialMessage } = contactPreset(params.get('service'));
  return (
    <div className="mobile-page-bottom min-h-screen bg-white lg:pb-0">
      <FaqSchema items={CONTACT_FAQS} />
      <Navbar />
      <main id="main-content" className="pt-16 lg:pt-20">
        <Contact standalone initialService={initialService} initialMessage={initialMessage} />
        <section className="bg-surface px-4 pb-20">
          <div className="mx-auto max-w-3xl">
            <h2 className="font-display text-3xl font-bold text-navy-900">Contact questions</h2>
            <div className="mt-7 faq-list">
              {CONTACT_FAQS.map(({ q, a }) => (
                <details key={q} className="faq-item">
                  <summary className="faq-summary"><span className="faq-question">{q}</span><span className="faq-icon" aria-hidden="true">+</span></summary>
                  <div className="faq-answer"><p>{a}</p></div>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>
      <Footer />
      <MobileStickyFooter />
    </div>
  );
}
