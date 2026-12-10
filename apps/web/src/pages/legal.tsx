import type { ReactNode } from 'react';

import { CONTACT_EMAIL, PublicPage } from '../components/public-nav';
import { cx } from '../components/ui';
import { Link } from '../lib/router';

/**
 * The policies a customer agrees to: terms, privacy, refunds and acceptable use. Plain words,
 * describing what this code actually does. Change the date whenever the text changes.
 */
const UPDATED = '10 December 2026';

export const LEGAL_PAGES = [
  { path: '/terms', label: 'Terms', title: 'Terms of Service' },
  { path: '/privacy', label: 'Privacy', title: 'Privacy Policy' },
  { path: '/refunds', label: 'Refunds', title: 'Refund and Cancellation Policy' },
  { path: '/acceptable-use', label: 'Acceptable use', title: 'Acceptable Use Policy' },
] as const;

export type LegalPath = (typeof LEGAL_PAGES)[number]['path'];

function Mail() {
  return (
    <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-accent-ink hover:underline">
      {CONTACT_EMAIL}
    </a>
  );
}

function To({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="font-medium text-accent-ink hover:underline">
      {children}
    </Link>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-line py-8 first:border-t-0 first:pt-0">
      <h2 className="text-[19px] font-semibold tracking-[-0.015em]">{title}</h2>
      <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-ink-2 [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

function Terms() {
  return (
    <>
      <Section title="What Temir is">
        <p>
          Temir is software for teams that run AI agents. It sits between your agents and the AI
          models, MCP tools and APIs they call, enforces the spending limits and permissions you set
          for each agent, and signs a receipt for every call. These terms cover the hosted service
          at temir.ai (&ldquo;Temir Cloud&rdquo;). The source code is also published under the MIT
          licence; if you run it yourself, that licence applies instead of these terms.
        </p>
        <p>
          By creating a workspace or using the service you agree to these terms, the{' '}
          <To href="/acceptable-use">Acceptable Use Policy</To>, the{' '}
          <To href="/refunds">Refund and Cancellation Policy</To> and the{' '}
          <To href="/privacy">Privacy Policy</To>. If you use Temir for a company, you agree for
          that company.
        </p>
      </Section>

      <Section title="Your workspace and keys">
        <p>
          A workspace needs no email address or password. Its admin key is the only way in, and each
          agent gets its own key. Keep them secret: anyone with a key can act with it, and you are
          responsible for what is done with your keys. We cannot recover a lost admin key. Revoke an
          agent key in the dashboard as soon as you think it has leaked.
        </p>
      </Section>

      <Section title="Your providers">
        <p>
          You connect your own accounts at AI and API providers (for example OpenAI, Anthropic or
          OpenRouter) and give Temir their API keys. Temir forwards your agents&apos; calls to them
          on your behalf. Those providers bill you directly, under their own terms and usage
          policies, which you are responsible for following. Temir does not sell or resell access to
          any provider&apos;s models.
        </p>
      </Section>

      <Section title="Fees and payment">
        <p>
          Self-hosting is free. Temir Cloud is priced on the{' '}
          <a href="/#pricing" className="font-medium text-accent-ink hover:underline">
            pricing page
          </a>
          : the first 10,000 receipts every month are free, and usage above that is billed monthly.
          Prices are in US dollars and exclude any sales tax or VAT, which is added at checkout
          where it applies.
        </p>
        <p>
          Our online sales are handled by Dodo Payments, which acts as reseller and merchant of
          record: it takes the payment, charges the tax that applies and issues your invoice, and
          its buyer terms apply to the purchase. We announce price changes on the site and in the
          dashboard at least 30 days before they apply.
        </p>
      </Section>

      <Section title="Receipts and limits">
        <p>
          A receipt is a signed record of what Temir saw and decided for one call: when it happened,
          which agent made it, where it went, the usage the provider reported and what Temir counted
          it as costing. It proves that Temir&apos;s record has not been changed. It does not
          replace your provider&apos;s invoice, which is what you actually owe them.
        </p>
        <p>
          Limits are enforced with Temir&apos;s price tables and the usage providers report. They
          stop calls that would cross a limit, but a provider&apos;s own bill can differ from
          Temir&apos;s count, so keep spending limits at your providers as well.
        </p>
      </Section>

      <Section title="Acceptable use">
        <p>
          You may not use Temir for anything the{' '}
          <To href="/acceptable-use">Acceptable Use Policy</To> forbids, including illegal content,
          non-consensual imagery and impersonation. We may suspend keys or workspaces that break it.
        </p>
      </Section>

      <Section title="Suspension and ending">
        <p>
          You can stop using Temir at any time, and cancel a paid plan as the{' '}
          <To href="/refunds">Refund and Cancellation Policy</To> describes. Write to <Mail /> to
          have a workspace and its data deleted.
        </p>
        <p>
          We may suspend or close a workspace that breaks these terms or the Acceptable Use Policy,
          that leaves an invoice unpaid, or whose use puts the service or other customers at risk.
          Where we can, we tell you first and give you time to fix it or export your receipts.
        </p>
      </Section>

      <Section title="The service as it is">
        <p>
          We work to keep Temir available and correct, but we provide it as it is and as available,
          without warranties beyond those the law requires. We may change or remove features; when a
          change takes away something you rely on, we say so in advance.
        </p>
      </Section>

      <Section title="Liability">
        <p>
          As far as the law allows, we are not liable for indirect or consequential losses, lost
          profits or lost data, or for charges your providers make. Our total liability for any
          claim is limited to what you paid Temir in the 12 months before it arose. Nothing in these
          terms limits liability that the law does not allow us to limit, or the rights consumers
          have under the law of the country they live in.
        </p>
      </Section>

      <Section title="Changes and contact">
        <p>
          We may update these terms. The date at the top shows the latest version, and we announce
          material changes on the site and in the dashboard before they apply. Questions: <Mail />.
        </p>
      </Section>
    </>
  );
}

function Privacy() {
  return (
    <>
      <Section title="In short">
        <p>
          Temir keeps as little as it can. A workspace has no email address, name or password, your
          agents&apos; requests and responses pass through without being stored, and we do not sell
          or share data for advertising.
        </p>
      </Section>

      <Section title="What we keep">
        <ul>
          <li>
            <strong>Workspace settings</strong>: the names and descriptions you give the workspace
            and its agents, their limits and permissions, the providers you add and an alert webhook
            if you set one.
          </li>
          <li>
            <strong>Provider keys</strong>: encrypted (AES-256-GCM) before they are stored, and used
            only to forward your calls.
          </li>
          <li>
            <strong>Receipts</strong>: for each call, the time, agent, provider, endpoint, model or
            tool name, the usage and cost, the decision, the budget left and SHA-256 digests of the
            request and the response. A digest lets someone who has the original body prove it
            matches; it does not reveal the body. Receipts are deleted after 90 days by default; you
            can set 1 to 400 days in Settings. Hourly spend totals are kept for 400 days so budgets
            and charts stay correct.
          </li>
          <li>
            <strong>Payments</strong>: the payment id, amount, status and the workspace it belongs
            to. Card details, billing name and address and the email you give at checkout are
            collected by Dodo Payments, not by us.
          </li>
        </ul>
      </Section>

      <Section title="What we do not keep">
        <p>
          The content of prompts, completions, tool calls and generated files. They go from your
          agent to your provider and back through Temir and are not written anywhere.
        </p>
      </Section>

      <Section title="Technical data">
        <p>
          Your IP address is used for a moment to limit sign-ups and abusive traffic. Our hosting
          provider&apos;s request logs, kept for a few days, hold request metadata such as IP
          address and path, for debugging and security. The site counts visits with Cloudflare Web
          Analytics, which sets no cookies and does not track you across sites. Your browser keeps
          your admin key and theme choice in its own local storage; we set no cookies.
        </p>
      </Section>

      <Section title="Public receipt pages">
        <p>
          A receipt link (temir.ai/r/&hellip;) shows that receipt to anyone who has the link, so
          that someone outside your company can check it. It contains the receipt fields above and
          no request or response content. Share links only with people who should see them.
        </p>
      </Section>

      <Section title="Who processes data for us">
        <ul>
          <li>
            <strong>Cloudflare</strong> runs the service and stores workspace data, on its global
            network.
          </li>
          <li>
            <strong>Dodo Payments</strong> handles payments, tax and invoices as merchant of record,
            under its own privacy policy.
          </li>
          <li>
            <strong>The providers you connect</strong> receive the calls your agents send them,
            under your agreement with them.
          </li>
        </ul>
      </Section>

      <Section title="Your rights">
        <p>
          You can export your receipts at any time from the dashboard or the API. To get a copy of
          everything else, correct it or have your workspace and its data deleted, write to <Mail />
          . Depending on where you live, you may also have the right to object to processing or to
          complain to your data protection authority. Temir is a tool for developers and is not
          meant for children.
        </p>
      </Section>

      <Section title="Changes and contact">
        <p>
          We will post any change here and update the date above. Questions or requests: <Mail />.
        </p>
      </Section>
    </>
  );
}

function Refunds() {
  return (
    <>
      <Section title="What you can pay for">
        <p>
          Self-hosting Temir is free, and so are the first 10,000 receipts every month on Temir
          Cloud. Usage above that is billed monthly, as the{' '}
          <a href="/#pricing" className="font-medium text-accent-ink hover:underline">
            pricing page
          </a>{' '}
          shows. Payments are processed by Dodo Payments, our merchant of record.
        </p>
      </Section>

      <Section title="Cancelling">
        <p>
          You can cancel a paid plan at any time by writing to <Mail />. Cancelling stops all future
          charges: usage up to the moment you cancel is billed once, at the end of that month, and
          nothing after it.
        </p>
      </Section>

      <Section title="Refunds">
        <ul>
          <li>
            <strong>14 days, no questions</strong>: if you are not happy with a charge, ask within
            14 days of it and we refund it in full.
          </li>
          <li>
            <strong>Our mistakes, any time</strong>: a charge made in error, a double charge or a
            charge for a period when the service did not work for you is refunded whenever you
            notice it.
          </li>
          <li>
            Charges older than 14 days for usage that was delivered are not refundable otherwise.
          </li>
          <li>Temir cannot refund what your AI or API providers bill you directly; ask them.</li>
        </ul>
      </Section>

      <Section title="How to ask">
        <p>
          Write to <Mail /> with your workspace id and the payment or invoice number from your
          receipt email. We answer within two business days. Refunds go back to the original payment
          method through Dodo Payments and usually arrive within 5 to 10 business days, depending on
          your bank.
        </p>
      </Section>
    </>
  );
}

function AcceptableUse() {
  return (
    <>
      <Section title="Who and what this covers">
        <p>
          This policy applies to everyone who uses Temir Cloud and to everything that goes through
          it: requests your agents send, content they receive or generate, tools they call and
          receipt pages you share. It is part of the <To href="/terms">Terms of Service</To>.
        </p>
      </Section>

      <Section title="You may not use Temir for">
        <ul>
          <li>
            <strong>Illegal content or activity</strong>: anything that breaks the law where you or
            the people affected are, including fraud, scams, money laundering, sanctions evasion,
            selling illegal goods or services, and violating others&apos; intellectual property or
            privacy rights.
          </li>
          <li>
            <strong>Child sexual abuse material</strong>: any content that sexualises minors, real
            or generated. We report it to the authorities and to NCMEC.
          </li>
          <li>
            <strong>Non-consensual imagery</strong>: creating, requesting or sharing intimate or
            sexual images or video of a real person without their consent, including AI-generated,
            &ldquo;undressed&rdquo; or deepfake images; face swaps; and any imagery that depicts a
            real person in a false, degrading or harmful way without their consent.
          </li>
          <li>
            <strong>Impersonation</strong>: pretending to be another person, company or
            organisation, cloning someone&apos;s voice or likeness, passing off AI output as a real
            person&apos;s words, phishing, fake reviews or fake endorsements, and forging or
            misrepresenting receipts.
          </li>
          <li>
            <strong>Sexually explicit content</strong>: pornography or other sexually explicit
            material, of any kind.
          </li>
          <li>
            <strong>Harm to people</strong>: harassment, threats, hate speech, doxxing, promoting
            terrorism or violent extremism, and content that encourages self-harm.
          </li>
          <li>
            <strong>Abuse of systems</strong>: malware, spam, attacks on Temir or anyone else,
            credential stuffing, getting around limits or security, and using other people&apos;s
            keys without permission.
          </li>
          <li>
            <strong>Breaking your providers&apos; rules</strong>: every provider you connect has its
            own usage policy, and you must follow it.
          </li>
        </ul>
      </Section>

      <Section title="What we do about it">
        <p>
          Temir does not store request or response content, so we act on reports, on notices from
          providers and on what we can see in traffic. When something breaks this policy we may
          revoke agent keys, take down receipt pages, suspend or close the workspace, and report it
          to the authorities. Serious cases, such as child sexual abuse material or non-consensual
          imagery, are suspended at once and without notice.
        </p>
      </Section>

      <Section title="Report abuse">
        <p>
          Write to <Mail /> with what you saw and, if you have one, the receipt link or workspace
          id. We aim to act within two business days, sooner for the serious cases above.
        </p>
      </Section>
    </>
  );
}

const BODIES: Record<LegalPath, () => ReactNode> = {
  '/terms': Terms,
  '/privacy': Privacy,
  '/refunds': Refunds,
  '/acceptable-use': AcceptableUse,
};

export function LegalPage({ path }: { path: LegalPath }) {
  const page = LEGAL_PAGES.find((p) => p.path === path)!;
  const Body = BODIES[path];
  return (
    <PublicPage>
      <div className="mx-auto max-w-[760px]">
        <nav aria-label="Policies" className="mb-10 flex flex-wrap gap-1.5">
          {LEGAL_PAGES.map((p) => (
            <Link
              key={p.path}
              href={p.path}
              aria-current={p.path === path ? 'page' : undefined}
              className={cx(
                'rounded-full px-3.5 py-1.5 text-[13.5px] font-medium transition-colors',
                p.path === path
                  ? 'bg-ink text-page'
                  : 'text-ink-2 ring-1 ring-line hover:text-ink hover:ring-line-strong',
              )}
            >
              {p.label}
            </Link>
          ))}
        </nav>
        <div className="mb-3 text-[13px] font-semibold tracking-[0.02em] text-accent-ink">
          Legal
        </div>
        <h1 className="display text-[40px] text-balance sm:text-[52px]">{page.title}</h1>
        <p className="mt-4 text-[14px] text-ink-3">
          Last updated {UPDATED}. Questions: <Mail />
        </p>
        <div className="mt-12">
          <Body />
        </div>
      </div>
    </PublicPage>
  );
}
