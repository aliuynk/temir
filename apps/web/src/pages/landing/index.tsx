import { PublicFooter, PublicNav } from '../../components/public-nav';
import { MODEL_SALES } from '../../lib/features';
import { GateScene } from './gate';
import { Hero } from './hero';
import { Faq, FinalCta, HowItWorks, Ledger, Models, Origin, Pricing, Problem } from './sections';
import { Tamper } from './tamper';

/**
 * The landing page reads like an inscription, top to bottom: the sentence cut into stone,
 * one night at the gate (the scroll scene), why a gate is needed, how it is wired in, proof
 * you can break with your own hands, what it does, where the name comes from, and the price.
 */
export function LandingPage() {
  return (
    <div className="bg-page">
      <PublicNav overlay />
      <main>
        <Hero />
        <GateScene />
        <Problem />
        <HowItWorks />
        <Tamper />
        <Ledger />
        <Origin />
        {MODEL_SALES && <Models />}
        <Pricing />
        <Faq />
        <FinalCta />
      </main>
      <PublicFooter />
    </div>
  );
}
