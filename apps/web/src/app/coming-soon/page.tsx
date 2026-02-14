import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Coming Soon',
  description: 'Temir AI Helpers private preview is currently limited to project developers.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function ComingSoonPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-950 px-6 py-24 text-slate-100">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_20%,rgba(56,189,248,0.25),transparent_45%),radial-gradient(circle_at_85%_10%,rgba(16,185,129,0.22),transparent_40%),radial-gradient(circle_at_50%_100%,rgba(99,102,241,0.2),transparent_45%)]" />
      <div className="relative z-10 w-full max-w-2xl rounded-3xl border border-white/15 bg-white/5 p-8 shadow-2xl backdrop-blur-xl sm:p-12">
        <p className="text-xs font-semibold uppercase tracking-[0.35em] text-cyan-300/90">Temir</p>
        <h1 className="mt-4 text-balance text-3xl font-semibold leading-tight text-white sm:text-5xl">
          Temir AI Helpers, coming soon.
        </h1>
        <p className="mt-5 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
          We are in private preview and still finalizing platform hardening, workflows, and experience
          quality. Public access opens after production readiness is complete.
        </p>
      </div>
    </main>
  );
}
