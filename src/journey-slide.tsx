import {
  ArrowRight,
  BadgeCheck,
  Banknote,
  Building2,
  CheckCircle2,
  CircleDashed,
  Clock3,
  FileCheck2,
  Landmark,
  Network,
  Route,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { FlowMark } from './desk.js';

const STEPS = [
  {
    n: '01',
    icon: FileCheck2,
    label: 'Prepare obligation',
    title: 'Confirm what is owed',
    detail:
      'Finance records an agreed supplier obligation inside the order case — amount, currency, due date and supporting reference.',
    proof: 'Recorded in Akeenah Flow',
    tone: 'live',
  },
  {
    n: '02',
    icon: Route,
    label: 'Assess routes',
    title: 'Compare payment routes',
    detail:
      'Review bank route vs Fiber route side by side: total cost, time to usable funds, and unknowns. Missing costs stay unknown.',
    proof: 'Decision support, not a claim',
    tone: 'live',
  },
  {
    n: '03',
    icon: ShieldCheck,
    label: 'Human approval',
    title: 'Approve before execution',
    detail:
      'An approver reviews payee, amount and evidence. No payment is sent by the app; approval is a separate recorded decision.',
    proof: 'Human control point',
    tone: 'live',
  },
  {
    n: '04',
    icon: Network,
    label: 'Fiber testnet execution',
    title: 'Execute on Fiber testnet',
    detail:
      'Proposed: create invoice, pay via pinned Fiber node/SDK with funded channel, capture payment hash and node response. Testnet only.',
    proof: 'Proposed — not enabled in app',
    tone: 'proposed',
  },
  {
    n: '05',
    icon: BadgeCheck,
    label: 'Verify settlement',
    title: 'Show verifiable evidence',
    detail:
      'Read sender/recipient node status for the same payment hash (amount, fee, network time). Evidence is observed, not assumed.',
    proof: 'Read-only verifier (when configured)',
    tone: 'proposed',
  },
  {
    n: '06',
    icon: Wallet,
    label: 'Usable funds',
    title: 'Confirm funds are usable',
    detail:
      'Supplier confirms receipt and usability. Conversion/withdrawal to fiat is a separate step. Reconciliation closes the obligation.',
    proof: 'Business confirmation required',
    tone: 'live',
  },
] as const;

const VERIFIED = [
  'Order → obligation → approval → receipt/usable workflow recorded end-to-end.',
  'Fee/FX/cost calculations use integer minor units; unknowns are not treated as zero.',
  'Fiber execution is disabled/fail-closed in the live app (no funds sent).',
  'Read-only testnet verifier design exists for configured nodes (no send capability).',
];
const PROPOSED = [
  'Pinned SDK/node, funded channel, real asset/network config, and supplier address.',
  'Actual Fiber testnet payment execution from Akeenah-controlled environment.',
  'Supplier acceptance + fiat conversion/withdrawal route for "usable funds".',
  'Matched real-transaction pilot measuring cost and time vs bank route.',
];

export function JourneySlide() {
  return (
    <div className="journey-slide-page">
      <div className="journey-slide-toolbar">
        <a className="back-link" href="#today">
          ← Back to workspace
        </a>
        <span className="slide-note">Presentation view · proposed hackathon workflow</span>
      </div>

      <article className="journey-slide" aria-label="Akeenah Flow end-to-end payment journey slide">
        <header className="journey-slide-header">
          <div className="journey-slide-brand">
            <FlowMark />
            <div>
              <p className="journey-eyebrow">Akeenah Flow · Nervos Fiber Network hackathon</p>
              <h1>End-to-end payment journey</h1>
              <p className="journey-sub">
                From a confirmed supplier obligation to verifiable settlement evidence — with human
                approval and honest status at every step.
              </p>
            </div>
          </div>
          <div className="journey-badge">
            <span className="journey-badge-dot" />
            Proposed workflow
          </div>
        </header>

        <div className="journey-flow" aria-label="Payment journey steps">
          {STEPS.map((s, i) => {
            const Icon = s.icon;
            return (
              <div className="journey-step-wrap" key={s.n}>
                <section className={`journey-step tone-${s.tone}`}>
                  <div className="journey-step-top">
                    <span className="journey-step-num">{s.n}</span>
                    <span className={`journey-step-pill ${s.tone}`}>
                      {s.tone === 'live' ? 'Product capability' : 'Proposed / testnet'}
                    </span>
                  </div>
                  <div className="journey-step-icon">
                    <Icon size={22} />
                  </div>
                  <p className="journey-step-label">{s.label}</p>
                  <h2>{s.title}</h2>
                  <p className="journey-step-detail">{s.detail}</p>
                  <p className="journey-step-proof">
                    <CheckCircle2 size={13} /> {s.proof}
                  </p>
                </section>
                {i < STEPS.length - 1 && (
                  <div className="journey-connector" aria-hidden="true">
                    <span className="journey-connector-line" />
                    <ArrowRight size={16} />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="journey-lower">
          <section className="journey-panel">
            <div className="journey-panel-head">
              <Landmark size={16} />
              <h3>What this proves (and does not)</h3>
            </div>
            <div className="journey-evidence-grid">
              <div>
                <p className="journey-evidence-title verified">
                  <CheckCircle2 size={14} /> Verified today
                </p>
                <ul>
                  {VERIFIED.map((v) => (
                    <li key={v}>{v}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="journey-evidence-title proposed">
                  <CircleDashed size={14} /> Proposed / needs verification
                </p>
                <ul>
                  {PROPOSED.map((v) => (
                    <li key={v}>{v}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <section className="journey-panel journey-panel-compact">
            <div className="journey-panel-head">
              <Clock3 size={16} />
              <h3>Settlement truth model</h3>
            </div>
            <div className="journey-truth">
              <div className="truth-row">
                <span className="truth-state">Approved</span>
                <span className="truth-arrow">→</span>
                <span className="truth-state">Sent</span>
                <span className="truth-arrow">→</span>
                <span className="truth-state">Received</span>
                <span className="truth-arrow">→</span>
                <span className="truth-state usable">Usable</span>
              </div>
              <p>
                Each state is a separate recorded fact. Network/testnet success is technical
                evidence — not the same as supplier-usable fiat.
              </p>
              <div className="journey-actors">
                <span>
                  <Building2 size={13} /> Akeenah ops
                </span>
                <span>
                  <ShieldCheck size={13} /> Approver
                </span>
                <span>
                  <Network size={13} /> Fiber (testnet)
                </span>
                <span>
                  <Banknote size={13} /> Supplier / bank
                </span>
              </div>
            </div>
          </section>
        </div>

        <footer className="journey-slide-footer">
          <span>
            <FlowMark /> <strong>Akeenah Flow</strong> — payment operations record for Akeenah Group
          </span>
          <span>
            No real funds sent · No production Fiber execution · Testnet evidence only when
            independently verified
          </span>
        </footer>
      </article>
    </div>
  );
}
