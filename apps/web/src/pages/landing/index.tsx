import { PublicFooter, PublicNav } from '../../components/public-nav';
import { Features } from './bento';
import { NightScene } from './night';
import { Faq, FinalCta, HowItWorks, Models, Pricing, Problem, ReceiptMarquee } from './sections';
import { Tamper } from './tamper';

/**
 * The landing page is one story: a night with a runaway agent (the scroll scene), why that
 * happens, how Temir is wired in, proof you can break with your own hands, and the price.
 */
export function LandingPage() {
  return (
    <div className="bg-iron">
      <PublicNav overlay />
      <main>
        <NightScene />
        <ReceiptMarquee />
        <Problem />
        <HowItWorks />
        <Tamper />
        <Features />
        <Models />
        <Pricing />
        <Faq />
        <FinalCta />
      </main>
      <PublicFooter />
    </div>
  );
}
