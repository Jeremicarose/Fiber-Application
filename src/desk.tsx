import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Clock3,
  Inbox,
  Layers3,
  LogOut,
  MoreHorizontal,
  Plus,
  Search,
  Settings2,
  Users,
  WalletCards,
  X,
} from 'lucide-react';
import { buildDesk, type DeskBucket } from '../shared/desk.js';
import {
  LABELS,
  feeObservation,
  isOverdue,
  money,
  orderAmounts,
  outstanding,
  reconcile,
  type Dataset,
  type Order,
  type Payment,
  type Snapshot,
  type User,
} from '../shared/domain.js';
import { Badge, DateText, Empty, Money, type Context } from './ui.js';
import { PaymentActions, PaymentComposer } from './journeys.js';
import { ReconcileForm } from './forms.js';
import { MoreDetails } from './task-ui.js';

export function FlowMark() {
  return (
    <span className="flow-mark" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}
export function FlowShell({
  children,
  user,
  data,
  dataset,
  demoMode,
  route,
  notice,
  onDataset,
  onLogout,
}: {
  children: ReactNode;
  user: User;
  data: Snapshot | null;
  dataset: Dataset;
  demoMode?: boolean;
  route: string;
  notice: string;
  onDataset: (v: Dataset) => void;
  onLogout: () => void;
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const section = route.startsWith('orders')
    ? 'orders'
    : /^(people|clients|suppliers)/.test(route)
      ? 'people'
      : /^(dashboard|today|payments)/.test(route)
        ? 'today'
        : route === 'wallet'
          ? 'wallet'
          : '';
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
        requestAnimationFrame(() => searchRef.current?.focus());
      }
      if (e.key === 'Escape') setSearchOpen(false);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    setSearchOpen(false);
    setSearch('');
  }, [route, dataset]);
  const query = search.trim().toLowerCase();
  const results = useMemo(
    () =>
      !data || !query
        ? []
        : [
            ...data.orders
              .filter((o) => `${o.reference} ${o.description}`.toLowerCase().includes(query))
              .map((o) => ({
                href: `#orders/${o.id}`,
                title: o.description,
                meta: `Order · ${o.reference}`,
              })),
            ...data.payments
              .filter((p) =>
                `${p.reference} ${p.transactionRef} ${data.parties.find((c) => c.id === p.partyId)?.name}`
                  .toLowerCase()
                  .includes(query),
              )
              .map((p) => ({
                href: `#payments/${p.id}`,
                title: data.parties.find((c) => c.id === p.partyId)?.name || p.reference,
                meta: `Payment · ${p.reference}`,
              })),
            ...data.parties
              .filter((p) =>
                `${p.name} ${p.country} ${p.contactName}`.toLowerCase().includes(query),
              )
              .map((p) => ({
                href: `#people/${p.id}`,
                title: p.name,
                meta: `${p.kind === 'client' ? 'Client' : 'Supplier'} · ${p.country}`,
              })),
          ].slice(0, 8),
    [data, query],
  );
  const leaveDesk = (target: string) => {
    if (!document.querySelector('form[data-dirty="true"]')) return true;
    const base = (value: string) => value.replace(/^#/, '').split('?')[0];
    const from = base(route),
      to = base(target);
    const paymentDesk = (value: string) => /^(today|dashboard|payments\/(?!new))/.test(value);
    const orderDesk = (value: string) =>
      /^orders(?:\/[^/]+)?$/.test(value) && !value.endsWith('/new');
    if ((paymentDesk(from) && paymentDesk(to)) || (orderDesk(from) && orderDesk(to))) return true;
    return window.confirm('You have an unfinished entry. Leave this page without saving it?');
  };
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (document.querySelector('form[data-dirty="true"]')) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, []);
  return (
    <div
      className="flow-app"
      onClickCapture={(event) => {
        const link = (event.target as HTMLElement).closest('a[href^="#"]');
        const target = link?.getAttribute('href');
        if (target && target !== '#main-content' && !leaveDesk(target)) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
      >
        Skip to workspace
      </a>
      <header className="flow-topbar">
        <a href="#today" className="flow-brand" aria-label="Akeenah Flow home">
          <FlowMark />
          <span>
            Akeenah <b>Flow</b>
          </span>
        </a>
        <nav className="flow-navigation" aria-label="Main navigation">
          {[
            { id: 'today', label: 'Today', icon: Inbox },
            { id: 'orders', label: 'Orders', icon: Layers3 },
            { id: 'people', label: 'People', icon: Users },
            { id: 'wallet', label: 'Wallet', icon: WalletCards },
          ].map(({ id, label, icon: Icon }) => (
            <a href={`#${id}`} key={id} aria-current={section === id ? 'page' : undefined}>
              <Icon size={17} />
              {label}
              {id === 'today' && !!data?.desk?.counts.attention && (
                <span className="navigation-count">{data.desk.counts.attention}</span>
              )}
            </a>
          ))}
        </nav>
        <div className="flow-tools">
          <button
            className="search-trigger"
            onClick={() => {
              setSearchOpen((v) => !v);
              requestAnimationFrame(() => searchRef.current?.focus());
            }}
            aria-label="Search workspace"
            aria-expanded={searchOpen}
          >
            <Search size={17} />
            <span>Find anything</span>
            <kbd>{navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K'}</kbd>
          </button>
          <details className="utility-menu">
            <summary aria-label="More workspace tools">
              <MoreHorizontal size={20} />
            </summary>
            <div
              className="utility-menu-content"
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('a'))
                  (e.currentTarget.parentElement as HTMLDetailsElement).open = false;
              }}
            >
              <strong>Workspace tools</strong>
              <a href="/docs/">Documentation</a>
              <a href="#analytics">Payment insights</a>
              <a href="#reconciliation">Check all payment amounts</a>
              <a href="#incoming">Client payment register</a>
              <a href="#outgoing">Supplier payment register</a>
              {dataset === 'demo' && <a href="#supplier-demo">Supplier route demo</a>}
              <a href="#journey-slide">Payment journey slide</a>
              <a href="#settings">
                <Settings2 size={15} />
                Settings & team
              </a>
              <div className="menu-divider" />
              {!demoMode && (
                <label>
                  Records
                  <select
                    aria-label="Record source"
                    value={dataset}
                    onChange={(e) => {
                      if (
                        !document.querySelector('form[data-dirty="true"]') ||
                        window.confirm('Switch workspaces and discard the unfinished entry?')
                      )
                        onDataset(e.target.value as Dataset);
                    }}
                  >
                    <option value="live">Live business records</option>
                    <option value="demo">Demo records</option>
                  </select>
                </label>
              )}
              <button onClick={onLogout}>
                <LogOut size={15} />
                Sign out
              </button>
            </div>
          </details>
          <span
            className="flow-avatar"
            role="img"
            title={`${user.name} · ${LABELS[user.role]}`}
            aria-label={`${user.name}, ${LABELS[user.role]}`}
          >
            {initials(user.name)}
          </span>
        </div>
      </header>
      {searchOpen && (
        <section className="workspace-search" aria-label="Search orders, payments and people">
          <div className="workspace-search-input">
            <Search size={20} />
            <input
              ref={searchRef}
              aria-label="Find an order, payment or company"
              placeholder="An order, payment reference or company…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button
              className="icon-button"
              aria-label="Close search"
              onClick={() => setSearchOpen(false)}
            >
              <X size={18} />
            </button>
          </div>
          {query ? (
            results.length ? (
              <div className="search-results">
                {results.map((r) => (
                  <a key={r.href} href={r.href}>
                    <span>
                      {r.title}
                      <small>{r.meta}</small>
                    </span>
                    <ArrowUpRight size={16} />
                  </a>
                ))}
              </div>
            ) : (
              <p>No records match “{search}”. Try a company name or reference.</p>
            )
          ) : (
            <p>
              Search only the {dataset === 'demo' ? 'demo' : 'live'} workspace. Press Escape to
              close.
            </p>
          )}
        </section>
      )}
      <div className={`record-ribbon ${dataset === 'demo' ? 'is-demo' : ''}`}>
        <span>
          <i />
          {dataset === 'demo'
            ? 'Demo workspace · fictional records'
            : 'Akeenah Group · operations workspace'}
        </span>
        {dataset === 'demo' ? (
          demoMode ? (
            <span className="ribbon-note">Payment execution disabled · Fictional data only</span>
          ) : (
            <button
              onClick={() => {
                if (
                  !document.querySelector('form[data-dirty="true"]') ||
                  window.confirm('Switch workspaces and discard the unfinished entry?')
                )
                  onDataset('live');
              }}
            >
              Switch to live records <ArrowRight size={13} />
            </button>
          )
        ) : (
          <span className="ribbon-note">Employee reports. Clear next steps.</span>
        )}
      </div>
      <main id="main-content" className="flow-content" tabIndex={-1}>
        {children}
      </main>
      <footer className="flow-footer">
        <span>
          {dataset === 'demo'
            ? 'Fictional data. No real payments.'
            : 'Recorded by your team. No automatic bank confirmation.'}
        </span>
        <span>All displayed times are UTC</span>
      </footer>
      {notice && (
        <div className="flow-toast" role="status">
          <CheckCheck size={18} />
          <span>{notice}</span>
        </div>
      )}
    </div>
  );
}
function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((v) => v[0])
    .join('')
    .toUpperCase();
}
function shortDate(date: string) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(date));
}
function pageTitle(title: string, description: string, action?: ReactNode) {
  return (
    <header className="desk-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </header>
  );
}
function QueueEmpty({ title, description }: { title: string; description: string }) {
  return (
    <div className="queue-empty">
      <CheckCheck size={28} />
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}
function PaymentProgress({ payment: p }: { payment: Payment }) {
  const steps = [
    ['Approved', p.approvedAt],
    ['Sent', p.initiatedAt],
    ['Received', p.receivedAt],
    ['Usable', p.usableAt],
  ];
  const next = steps.findIndex(([, at]) => !at);
  const canContinue = !p.outcomeUncertain && !['failed', 'cancelled'].includes(p.status);
  return (
    <ol className="payment-progress" aria-label="Recorded payment progress">
      {steps.map(([label, at], i) => (
        <li
          key={label}
          className={at ? 'is-recorded' : i === next && canContinue ? 'is-current' : ''}
          aria-label={`${label}: ${at ? shortDate(at) : 'not yet recorded'}`}
        >
          <span className="progress-point">{at ? <Check size={12} /> : i + 1}</span>
          <span>{label}</span>
          <small>{at ? shortDate(at) : i === next && canContinue ? 'Next step' : '—'}</small>
        </li>
      ))}
    </ol>
  );
}
export function OrderFlow({
  order,
  data,
  compact = false,
}: {
  order: Order;
  data: Snapshot;
  compact?: boolean;
}) {
  const client = data.parties.find((p) => p.id === order.clientId),
    supplier = data.parties.find((p) => p.id === order.supplierId);
  const incoming = orderAmounts(order, data.payments, 'incoming'),
    outgoing = orderAmounts(order, data.payments, 'outgoing');
  return (
    <div
      className={`order-flow ${compact ? 'compact' : ''}`}
      aria-label="Client to Akeenah to supplier"
    >
      <div className="flow-party">
        <span className="company-avatar">{initials(client?.name || 'Client')}</span>
        <small>Client</small>
        <strong>{client?.name}</strong>
        {!compact && (
          <span>
            {money(incoming.outstanding, order.clientCurrency)} <small>to receive</small>
          </span>
        )}
      </div>
      <div className="flow-connector" aria-hidden="true">
        <span />
        <ArrowRight size={15} />
      </div>
      <div className="flow-party akeenah-party">
        <FlowMark />
        <small>Akeenah</small>
        <strong>Akeenah</strong>
        {!compact && <span>Coordination in one place</span>}
      </div>
      <div className="flow-connector" aria-hidden="true">
        <span />
        <ArrowRight size={15} />
      </div>
      <div className="flow-party">
        <span className="company-avatar">{initials(supplier?.name || 'Supplier')}</span>
        <small>Supplier</small>
        <strong>{supplier?.name}</strong>
        {!compact && (
          <span>
            {money(outgoing.outstanding, order.supplierCurrency)} <small>to pay</small>
          </span>
        )}
      </div>
    </div>
  );
}
export function PaymentPane(
  context: Context & {
    paymentId: string;
    startView?: 'action' | 'reconcile';
    selectionToken?: number;
    onBack?: () => void;
    onNext?: () => void;
  },
) {
  const { data, paymentId, user, onBack, onNext } = context;
  const incoming = data.payments.find((p) => p.id === paymentId);
  const [savedPayment, setSavedPayment] = useState(incoming);
  const root = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<'action' | 'reconcile' | 'history' | 'details'>(
    context.startView === 'reconcile' ? 'reconcile' : 'action',
  );
  useEffect(() => {
    if (incoming && !root.current?.querySelector('[data-dirty="true"]')) setSavedPayment(incoming);
  }, [incoming]);
  useEffect(() => {
    if (context.selectionToken !== undefined) setView(context.startView || 'action');
  }, [context.selectionToken, context.startView]);
  const p = savedPayment;
  if (!p)
    return (
      <QueueEmpty
        title="This payment couldn’t be found"
        description="Choose another payment from the list."
      />
    );
  const party = data.parties.find((x) => x.id === p.partyId),
    order = data.orders.find((o) => o.id === p.orderId);
  const r = reconcile(p);
  const received = p.receivedMinor !== null;
  const sent = p.initiatedMinor !== null;
  const paneContext: Context = {
    ...context,
    openReconciliation: () => setView('reconcile'),
    reload: async () => {
      root.current
        ?.querySelectorAll('[data-dirty]')
        .forEach((el) => delete (el as HTMLElement).dataset.dirty);
      await context.reload();
    },
  };
  const history = data.events.filter((e) => e.entityId === p.id);
  return (
    <div className="payment-workspace" ref={root} data-payment-id={p.id}>
      <div className="pane-topline">
        {onBack && (
          <button className="mobile-return" onClick={onBack}>
            <ArrowRight size={15} />
            Back to list
          </button>
        )}
        <span>
          {p.direction === 'outgoing' ? 'Supplier payment' : 'Client payment'} · {p.reference}
        </span>
        {onNext && (
          <button className="next-record" onClick={onNext}>
            Next item <ArrowRight size={15} />
          </button>
        )}
      </div>
      <div className="pane-title">
        <div>
          <h2 tabIndex={-1}>{party?.name}</h2>
          <a href={`#orders/${p.orderId}`}>
            {order?.description || order?.reference}
            <ArrowUpRight size={13} />
          </a>
        </div>
        <Badge value={p.outcomeUncertain ? 'awaiting_approval' : p.status}>
          {p.outcomeUncertain ? 'Needs checking' : LABELS[p.status]}
        </Badge>
      </div>
      <p className="pane-context">
        {p.direction === 'outgoing' ? 'Paying a supplier' : 'Receiving from a client'} for this
        order.{' '}
        {p.outcomeUncertain
          ? 'The transfer result is not confirmed yet.'
          : p.status === 'received'
            ? 'The payment arrived. Confirm it is ready to use when the business checks are done.'
            : p.status === 'available'
              ? 'The funds are confirmed as usable for this obligation.'
              : p.status === 'approved'
                ? 'Approved and ready for the next step.'
                : 'Follow the next step below.'}
      </p>
      <div className="payment-facts">
        <div>
          <span>{received ? 'Amount received' : sent ? 'Amount sent' : 'Amount agreed'}</span>
          <strong>
            <Money
              value={received ? p.receivedMinor : sent ? p.initiatedMinor : p.expectedMinor}
              currency={received ? p.settlementCurrency : p.currency}
            />
          </strong>
        </div>
        <div>
          <span>{sent || received ? 'Still to settle' : 'Payment method'}</span>
          <strong className={r.hasDiscrepancy ? 'amount-attention' : ''}>
            {sent || received ? (
              <Money value={outstanding(p)} currency={p.currency} />
            ) : (
              LABELS[p.method]
            )}
          </strong>
        </div>
        <div>
          <span>Due date</span>
          <strong className={isOverdue(p) ? 'amount-attention' : ''}>
            <DateText value={p.dueDate} />
          </strong>
        </div>
      </div>
      <PaymentProgress payment={p} />
      <div className="pane-tabs" role="group" aria-label="Payment information">
        {(['action', 'reconcile', 'history', 'details'] as const)
          .filter((tab) => tab !== 'reconcile' || user.role !== 'approver')
          .map((tab) => (
            <button key={tab} onClick={() => setView(tab)} aria-pressed={view === tab}>
              {tab === 'action'
                ? 'Next step'
                : tab === 'reconcile'
                  ? 'Amounts & costs'
                  : tab === 'history'
                    ? 'Activity'
                    : 'Order'}
              {tab === 'reconcile' && (r.hasDiscrepancy || r.feeReviewRequired) && (
                <i className="tab-attention" aria-label="Needs checking" />
              )}
            </button>
          ))}
      </div>
      <div hidden={view !== 'action'} className="pane-working-area">
        <PaymentActions key={`action-${p.version}`} {...paneContext} payment={p} />
        {(r.hasDiscrepancy || r.feeReviewRequired) && (
          <button className="difference-link" onClick={() => setView('reconcile')}>
            An amount or fee agreement needs checking <ArrowRight size={15} />
          </button>
        )}
        <p className="evidence-caption">
          Recorded in Akeenah. Approval or sending does not confirm receipt.
        </p>
      </div>
      {user.role !== 'approver' && (
        <div hidden={view !== 'reconcile'} className="pane-working-area">
          <div className="working-intro">
            <h3>Check what arrived</h3>
            <p>Compare the statement with the agreement. Unknown costs stay blank.</p>
          </div>
          <div className="receipt-comparison">
            <div>
              <span>Sent</span>
              <Money value={p.initiatedMinor} currency={p.currency} />
            </div>
            <div>
              <span>Received</span>
              <Money value={p.receivedMinor} currency={p.settlementCurrency} />
            </div>
            <div>
              <span>Deducted fees</span>
              <Money value={feeObservation(p, 'deductedFeeMinor')} currency={p.currency} />
            </div>
          </div>
          {p.status === 'cancelled' ? (
            <p>This record is closed. Its recorded costs remain in history.</p>
          ) : (
            <ReconcileForm key={`costs-${p.version}`} {...paneContext} payment={p} />
          )}
        </div>
      )}
      <div hidden={view !== 'history'} className="pane-working-area">
        <h3>Activity record</h3>
        <ol className="desk-history">
          {history.map((e) => (
            <li key={e.id}>
              <span className="history-point" />
              <div>
                <strong>
                  {e.action.startsWith('Status: ') ? LABELS[e.action.slice(8)] : e.action}
                </strong>
                <span>
                  {e.actor} · <DateText value={e.occurredAt} time />
                </span>
                <p>{eventNote(e.detail)}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
      <div hidden={view !== 'details'} className="pane-working-area">
        {order && (
          <>
            <OrderFlow order={order} data={data} compact />
            <dl className="desk-facts">
              <div>
                <dt>Order</dt>
                <dd>
                  <a href={`#orders/${order.id}`}>{order.reference}</a>
                </dd>
              </div>
              <div>
                <dt>Method</dt>
                <dd>{LABELS[p.method]}</dd>
              </div>
              <div>
                <dt>Recorded reference</dt>
                <dd>{p.transactionRef || 'Not recorded yet'}</dd>
              </div>
              <div>
                <dt>Receipt currency</dt>
                <dd>{p.settlementCurrency}</dd>
              </div>
              {p.currency !== p.settlementCurrency && (
                <div>
                  <dt>Recorded exchange rate</dt>
                  <dd>
                    1 {p.currency} = {p.fxRate} {p.settlementCurrency}
                  </dd>
                </div>
              )}
              <div>
                <dt>Supporting notes</dt>
                <dd>{p.notes || 'No notes added.'}</dd>
              </div>
            </dl>
          </>
        )}
      </div>
    </div>
  );
}
function eventNote(detail: string) {
  try {
    const d = JSON.parse(detail);
    return (
      d.reason ||
      d.note ||
      (d.transactionRef
        ? `Reference ${d.transactionRef}${d.amount ? ` · amount ${d.amount}` : ''}`
        : 'Recorded by an employee.')
    );
  } catch {
    return detail;
  }
}
export function TodayDesk(context: Context & { initialPayment?: string }) {
  const { data, user, initialPayment } = context;
  const desk = data.desk || buildDesk(data, user.role);
  const [bucket, setBucket] = useState<DeskBucket | 'all'>('attention');
  const [query, setQuery] = useState('');
  const first =
    initialPayment ||
    desk.items.find((i) => i.bucket === 'attention')?.paymentId ||
    desk.items[0]?.paymentId ||
    '';
  const [selected, setSelected] = useState(first);
  const [visited, setVisited] = useState<string[]>(first ? [first] : []);
  const [views, setViews] = useState<Record<string, 'action' | 'reconcile'>>({});
  const [mobileDetail, setMobileDetail] = useState(!!initialPayment);
  const [selectionToken, setSelectionToken] = useState(0);
  const select = (id: string, view?: 'action' | 'reconcile') => {
    setSelectionToken((n) => n + 1);
    setSelected(id);
    setVisited((v) => (v.includes(id) ? v : [...v, id]));
    if (view) setViews((v) => ({ ...v, [id]: view }));
    setMobileDetail(true);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(
          `.desk-detail [data-payment-id="${CSS.escape(id)}"] .pane-title h2`,
        )
        ?.focus({ preventScroll: true }),
    );
  };
  const requestedAction = new URLSearchParams(location.hash.split('?')[1]).get('action');
  useEffect(() => {
    if (initialPayment)
      select(initialPayment, requestedAction === 'reconcile' ? 'reconcile' : 'action');
  }, [initialPayment, requestedAction]);
  const rows = desk.items.filter(
    (i) =>
      (bucket === 'all' || i.bucket === bucket) &&
      `${i.company} ${i.reference} ${i.orderReference} ${i.description}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const chooseBucket = (value: typeof bucket) => {
    setBucket(value);
    const next = desk.items.find((i) => value === 'all' || i.bucket === value);
    if (next) {
      setSelected(next.paymentId);
      setVisited((v) => (v.includes(next.paymentId) ? v : [...v, next.paymentId]));
    }
    setMobileDetail(false);
  };
  const nextItem = () => {
    const at = rows.findIndex((r) => r.paymentId === selected);
    const next = rows[(at + 1) % rows.length];
    if (next) select(next.paymentId, next.action === 'reconcile' ? 'reconcile' : 'action');
  };
  return (
    <>
      {pageTitle(
        'A clear view of every payment.',
        desk.counts.attention
          ? `${desk.counts.attention} ${desk.counts.attention === 1 ? 'item needs' : 'items need'} your attention. Start with the selected payment.`
          : 'Nothing needs attention right now. You can review what’s waiting or start a new order.',
        user.role !== 'approver' ? (
          <a href="#orders/new" className="button primary">
            <Plus size={16} />
            New order
          </a>
        ) : (
          <span className="role-caption">Approver view</span>
        ),
      )}
      <div className={`desk-board ${mobileDetail ? 'has-selection' : ''}`}>
        <section className="desk-queue" aria-label="Payment work list">
          <div className="queue-tabs" role="group" aria-label="Filter payment work">
            {[
              { id: 'attention', label: 'To do', count: desk.counts.attention },
              { id: 'waiting', label: 'Waiting', count: desk.counts.waiting },
              { id: 'all', label: 'All', count: desk.items.length },
            ].map((tab) => (
              <button
                key={tab.id}
                aria-pressed={bucket === tab.id}
                onClick={() => chooseBucket(tab.id as typeof bucket)}
              >
                {tab.label}
                <span>{tab.count}</span>
              </button>
            ))}
          </div>
          <label className="queue-search">
            <Search size={16} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find in this list…"
              aria-label="Search payment work list"
            />
            {query && (
              <button onClick={() => setQuery('')} aria-label="Clear work search">
                <X size={14} />
              </button>
            )}
          </label>
          <div className="queue-list">
            {rows.map((item) => (
              <button
                className={`queue-item ${selected === item.paymentId ? 'is-selected' : ''}`}
                key={item.paymentId}
                aria-pressed={selected === item.paymentId}
                onClick={() =>
                  select(item.paymentId, item.action === 'reconcile' ? 'reconcile' : 'action')
                }
              >
                <div className="queue-item-top">
                  <span className={`task-signal ${item.bucket}`}>
                    {item.bucket === 'waiting' ? (
                      <Clock3 size={13} />
                    ) : item.bucket === 'done' ? (
                      <Check size={13} />
                    ) : (
                      <span />
                    )}
                    {item.reason}
                  </span>
                  <span>{shortDate(item.dueDate)}</span>
                </div>
                <strong>{item.company}</strong>
                <p>{item.description}</p>
                <div className="queue-item-bottom">
                  <span>
                    {item.direction === 'outgoing' ? (
                      <ArrowUpRight size={13} />
                    ) : (
                      <ArrowDownLeft size={13} />
                    )}{' '}
                    {money(item.outstandingMinor, item.currency)}
                    <small>still owed</small>
                  </span>
                  <ChevronRight size={16} />
                </div>
              </button>
            ))}
            {!rows.length && (
              <QueueEmpty
                title={
                  query
                    ? 'No matching records'
                    : bucket === 'attention'
                      ? 'Nothing needs your attention'
                      : 'No records in this view'
                }
                description={
                  query
                    ? 'Try a company or order reference.'
                    : bucket === 'attention'
                      ? 'Waiting payments stay in their own list. No need to chase a task that belongs to someone else.'
                      : 'Your recorded payments will appear here.'
                }
              />
            )}
          </div>
          <div className="queue-footer">
            <span className="small-live-dot" />
            Saved records, kept in sync<small>Updates pause while you edit.</small>
          </div>
        </section>
        <section className="desk-detail" aria-label="Selected payment">
          {!selected || !data.payments.some((p) => p.id === selected) ? (
            <div className="desk-welcome">
              <FlowMark />
              <h2>Start with an order.</h2>
              <p>
                Add the client, supplier and what they need. Record quotations now, then prepare
                payments when the terms are agreed.
              </p>
              {user.role !== 'approver' && (
                <a className="button primary" href="#orders/new">
                  Create your first order <ArrowRight size={16} />
                </a>
              )}
              <div className="welcome-flow">
                <span>Client</span>
                <ArrowRight size={16} />
                <strong>Akeenah</strong>
                <ArrowRight size={16} />
                <span>Supplier</span>
              </div>
            </div>
          ) : (
            visited.map((id) => (
              <div key={id} hidden={selected !== id}>
                <PaymentPane
                  {...context}
                  paymentId={id}
                  startView={views[id]}
                  selectionToken={selected === id ? selectionToken : undefined}
                  openPayment={(id) => select(id)}
                  onBack={() => setMobileDetail(false)}
                  onNext={rows.length > 1 ? nextItem : undefined}
                />
              </div>
            ))
          )}
        </section>
      </div>
      <p className="desk-note">
        Approved, sent, received and usable are separate facts. Flow keeps them separate.
      </p>
    </>
  );
}
export function OrdersDesk(context: Context & { initialOrder?: string }) {
  const { data, user, initialOrder } = context;
  const desk = data.desk || buildDesk(data, user.role);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(initialOrder || desk.orders[0]?.id || '');
  const [mobileDetail, setMobileDetail] = useState(!!initialOrder);
  const [visited, setVisited] = useState<string[]>(selected ? [selected] : []);
  const select = (id: string) => {
    setSelected(id);
    setVisited((v) => (v.includes(id) ? v : [...v, id]));
    setMobileDetail(true);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(
          `.desk-detail [data-order-id="${CSS.escape(id)}"] .dossier-heading h2`,
        )
        ?.focus({ preventScroll: true }),
    );
  };
  useEffect(() => {
    if (initialOrder) select(initialOrder);
  }, [initialOrder]);
  const rows = desk.orders.filter((o) =>
    `${o.reference} ${o.description} ${o.client} ${o.supplier}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <>
      {pageTitle(
        'One order. The whole picture.',
        'Client, supplier and payments, kept together.',
        user.role !== 'approver' && (
          <a href="#orders/new" className="button primary">
            <Plus size={16} />
            New order
          </a>
        ),
      )}
      <div className={`desk-board orders-board ${mobileDetail ? 'has-selection' : ''}`}>
        <section className="desk-queue" aria-label="Order list">
          <div className="queue-section-heading">
            <h2>Orders</h2>
            <span>{rows.length}</span>
          </div>
          <label className="queue-search">
            <Search size={16} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search an order or company…"
              aria-label="Search orders"
            />
          </label>
          <div className="queue-list">
            {rows.map((o) => (
              <button
                key={o.id}
                className={`queue-item order-queue-item ${selected === o.id ? 'is-selected' : ''}`}
                aria-pressed={selected === o.id}
                onClick={() => select(o.id)}
              >
                <div className="queue-item-top">
                  <span>{o.reference}</span>
                  <span className={o.attentionCount ? 'order-needs-attention' : ''}>
                    {o.attentionCount
                      ? `${o.attentionCount} to do`
                      : o.paymentCount
                        ? 'In progress'
                        : 'No payments yet'}
                  </span>
                </div>
                <strong>{o.description}</strong>
                <p>{o.client}</p>
                <div className="queue-item-bottom">
                  <span>{o.stage}</span>
                  <ChevronRight size={16} />
                </div>
              </button>
            ))}
            {!rows.length && (
              <QueueEmpty
                title={query ? 'No matching orders' : 'Your first order starts here'}
                description="Add the companies and any quotation details you know. Payment obligations come later, when agreed."
              />
            )}
          </div>
        </section>
        <section className="desk-detail" aria-label="Selected order">
          {selected ? (
            visited.map((id) => (
              <div key={id} hidden={selected !== id}>
                <OrderDossier {...context} id={id} onBack={() => setMobileDetail(false)} />
              </div>
            ))
          ) : (
            <div className="desk-welcome">
              <Layers3 size={32} />
              <h2>
                One order.
                <br />
                The whole picture.
              </h2>
              <p>
                Client and supplier information comes together here. You can add both companies
                while creating the order.
              </p>
              {user.role !== 'approver' && (
                <a className="button primary" href="#orders/new">
                  Create order <ArrowRight size={16} />
                </a>
              )}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
function OrderDossier(context: Context & { id: string; onBack: () => void }) {
  const { data, id, user, onBack } = context;
  const order = data.orders.find((o) => o.id === id);
  const [section, setSection] = useState<'payments' | 'quotes' | 'history'>('payments');
  const [prepare, setPrepare] = useState<Payment['direction'] | null>(null);
  const [paymentId, setPaymentId] = useState('');
  const [visited, setVisited] = useState<string[]>([]);
  if (!order) return <Empty title="Order not found" />;
  const payments = data.payments.filter((p) => p.orderId === id);
  const client = data.parties.find((p) => p.id === order.clientId),
    supplier = data.parties.find((p) => p.id === order.supplierId);
  const openPayment = (id: string) => {
    setPaymentId(id);
    setVisited((v) => (v.includes(id) ? v : [...v, id]));
    setPrepare(null);
  };
  return (
    <div className="order-dossier" data-order-id={id}>
      <div className="pane-topline">
        <button className="mobile-return" onClick={onBack}>
          <ArrowRight size={15} />
          Back to orders
        </button>
        <span>{order.reference}</span>
        {user.role !== 'approver' && (
          <a href={`#orders/${id}/edit`}>
            Edit order
            <ArrowUpRight size={14} />
          </a>
        )}
      </div>
      <div className="dossier-heading">
        <h2 tabIndex={-1}>{order.description}</h2>
        <span className="order-stage">
          <i />
          {order.stage}
        </span>
      </div>
      <OrderFlow order={order} data={data} />
      <div className="pane-tabs" role="group" aria-label="Order sections">
        {(['payments', 'quotes', 'history'] as const).map((s) => (
          <button key={s} aria-pressed={section === s} onClick={() => setSection(s)}>
            {s === 'payments'
              ? 'Payments & next steps'
              : s === 'quotes'
                ? 'Quotations & details'
                : 'History'}
          </button>
        ))}
      </div>
      <div hidden={section !== 'payments'} className="order-working-area">
        {!paymentId && !prepare && (
          <>
            <div className="order-payments-heading">
              <h3>{payments.length ? 'Payments on this order' : 'No payments recorded yet'}</h3>
              {user.role !== 'approver' && (
                <button className="button primary" onClick={() => setPrepare('outgoing')}>
                  <Plus size={15} />
                  Prepare a payment
                </button>
              )}
            </div>
            {!payments.length && (
              <p className="muted">
                A quotation is not a debt. Prepare a payment when the amount is agreed and owed.
              </p>
            )}
            <div className="order-payment-list">
              {payments.map((p) => (
                <button key={p.id} onClick={() => openPayment(p.id)}>
                  <span className={`direction-icon ${p.direction}`}>
                    {p.direction === 'incoming' ? (
                      <ArrowDownLeft size={18} />
                    ) : (
                      <ArrowUpRight size={18} />
                    )}
                  </span>
                  <span>
                    <strong>{p.direction === 'incoming' ? 'From client' : 'To supplier'}</strong>
                    <small>
                      {p.reference} · {p.outcomeUncertain ? 'Needs checking' : LABELS[p.status]}
                    </small>
                  </span>
                  <span className="order-payment-amount">
                    {money(outstanding(p), p.currency)}
                    <small>still owed</small>
                  </span>
                  <ChevronRight size={16} />
                </button>
              ))}
            </div>
          </>
        )}
        {prepare && (
          <>
            <div className="inline-flow-heading">
              <button className="text-button" onClick={() => setPrepare(null)}>
                ← Back to this order’s payments
              </button>
              <div className="direction-switch" role="group" aria-label="Payment direction">
                <button
                  aria-pressed={prepare === 'incoming'}
                  onClick={() => setPrepare('incoming')}
                >
                  Client → Akeenah
                </button>
                <button
                  aria-pressed={prepare === 'outgoing'}
                  onClick={() => setPrepare('outgoing')}
                >
                  Akeenah → Supplier
                </button>
              </div>
            </div>
            <PaymentComposer
              key={prepare}
              {...context}
              orderId={id}
              direction={prepare}
              embedded
              openPayment={openPayment}
              onClose={() => setPrepare(null)}
            />
          </>
        )}
        {paymentId && (
          <button className="case-return" onClick={() => setPaymentId('')}>
            ← All payments on this order
          </button>
        )}
        {visited.map((pid) => (
          <div key={pid} hidden={paymentId !== pid}>
            <PaymentPane {...context} paymentId={pid} openPayment={openPayment} />
          </div>
        ))}
      </div>
      <div hidden={section !== 'quotes'} className="pane-working-area">
        <div className="quotation-pair">
          <div>
            <span>Quoted to the client</span>
            <strong>
              <Money
                value={order.clientQuoteKnown ? order.clientQuoteMinor : null}
                currency={order.clientCurrency}
              />
            </strong>
            <small>{client?.name}</small>
          </div>
          <div>
            <span>Quoted by the supplier</span>
            <strong>
              <Money
                value={order.supplierQuoteKnown ? order.supplierQuoteMinor : null}
                currency={order.supplierCurrency}
              />
            </strong>
            <small>{supplier?.name}</small>
          </div>
        </div>
        <p className="evidence-caption">
          Quotations do not automatically create payment obligations.
        </p>
        <dl className="desk-facts">
          <div>
            <dt>Expected payment date</dt>
            <dd>
              <DateText value={order.expectedDate} />
            </dd>
          </div>
          <div>
            <dt>Supplier country</dt>
            <dd>{supplier?.country}</dd>
          </div>
          <div>
            <dt>Notes</dt>
            <dd>{order.notes || 'No notes added.'}</dd>
          </div>
        </dl>
        <div className="dossier-contact-links">
          <a href={`#people/${order.clientId}`}>
            Client contact
            <ArrowUpRight size={14} />
          </a>
          <a href={`#people/${order.supplierId}`}>
            Supplier contact
            <ArrowUpRight size={14} />
          </a>
        </div>
      </div>
      <div hidden={section !== 'history'} className="pane-working-area">
        <ol className="desk-history">
          {data.events
            .filter((e) => e.entityId === id || payments.some((p) => p.id === e.entityId))
            .map((e) => (
              <li key={e.id}>
                <span className="history-point" />
                <div>
                  <strong>
                    {e.action.startsWith('Status: ') ? LABELS[e.action.slice(8)] : e.action}
                  </strong>
                  <span>
                    {e.actor} · <DateText value={e.occurredAt} time />
                  </span>
                  <p>{eventNote(e.detail)}</p>
                </div>
              </li>
            ))}
        </ol>
      </div>
    </div>
  );
}
export function PeopleDesk(context: Context & { initialParty?: string }) {
  const { data, user, initialParty } = context;
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<'all' | 'client' | 'supplier'>('all');
  const [selected, setSelected] = useState(initialParty || data.parties[0]?.id || '');
  const [mobileDetail, setMobileDetail] = useState(!!initialParty);
  useEffect(() => {
    if (initialParty) {
      setSelected(initialParty);
      setMobileDetail(true);
    }
  }, [initialParty]);
  const rows = data.parties.filter(
    (p) =>
      (kind === 'all' || p.kind === kind) &&
      `${p.name} ${p.country} ${p.contactName}`.toLowerCase().includes(query.toLowerCase()),
  );
  const p = data.parties.find((p) => p.id === selected);
  const payments = data.payments.filter((x) => x.partyId === selected);
  const currencies = [...new Set(payments.map((p) => p.currency))];
  return (
    <>
      {pageTitle(
        'The people behind each order',
        'Client and supplier details, ready when you need them.',
        user.role !== 'approver' && (
          <details className="add-contact-menu">
            <summary className="button">
              <Plus size={16} />
              Add company
              <ChevronDown size={14} />
            </summary>
            <div>
              <a href="#clients/new">Add client</a>
              <a href="#suppliers/new">Add supplier</a>
            </div>
          </details>
        ),
      )}
      <div className={`desk-board ${mobileDetail ? 'has-selection' : ''}`}>
        <section className="desk-queue" aria-label="Company list">
          <div className="queue-tabs" role="group" aria-label="Company types">
            {(['all', 'client', 'supplier'] as const).map((k) => (
              <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>
                {k === 'all' ? 'All companies' : k === 'client' ? 'Clients' : 'Suppliers'}
              </button>
            ))}
          </div>
          <label className="queue-search">
            <Search size={16} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search a company…"
              aria-label="Search companies"
            />
          </label>
          <div className="queue-list">
            {rows.map((p) => (
              <button
                key={p.id}
                className={`queue-item people-queue-item ${selected === p.id ? 'is-selected' : ''}`}
                onClick={() => {
                  setSelected(p.id);
                  setMobileDetail(true);
                }}
                aria-pressed={selected === p.id}
              >
                <span className="company-avatar">{initials(p.name)}</span>
                <span>
                  <strong>{p.name}</strong>
                  <small>
                    {p.kind === 'client' ? 'Client' : 'Supplier'} · {p.country}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
            {!rows.length && (
              <QueueEmpty
                title="No companies here yet"
                description="Add a company here, or register it while creating an order."
              />
            )}
          </div>
        </section>
        <section className="desk-detail" aria-label="Company details">
          {p ? (
            <div className="people-dossier">
              <div className="pane-topline">
                <button className="mobile-return" onClick={() => setMobileDetail(false)}>
                  <ArrowRight size={15} />
                  Back to people
                </button>
                <span>{p.kind === 'client' ? 'Client' : 'Supplier'}</span>
                {user.role !== 'approver' && (
                  <a href={`#${p.kind === 'client' ? 'clients' : 'suppliers'}/${p.id}/edit`}>
                    Edit details
                    <ArrowUpRight size={14} />
                  </a>
                )}
              </div>
              <div className="company-heading">
                <span className="company-avatar large">{initials(p.name)}</span>
                <h2>{p.name}</h2>
                <p>
                  {p.country} · {p.currency || 'Currency needs review'}
                </p>
              </div>
              <dl className="desk-facts">
                <div>
                  <dt>Contact</dt>
                  <dd>{p.contactName || 'Not recorded'}</dd>
                </div>
                <div>
                  <dt>Email</dt>
                  <dd>{p.email ? <a href={`mailto:${p.email}`}>{p.email}</a> : 'Not recorded'}</dd>
                </div>
                <div>
                  <dt>Phone</dt>
                  <dd>{p.phone || 'Not recorded'}</dd>
                </div>
              </dl>
              <div className="company-balances">
                <h3>{p.kind === 'client' ? 'Still to receive' : 'Still to pay'}</h3>
                {currencies.length ? (
                  currencies.map((c) => (
                    <div key={c}>
                      <span>{c}</span>
                      <Money
                        value={payments
                          .filter((p) => p.currency === c)
                          .reduce((sum, p) => sum + outstanding(p), 0)}
                        currency={c}
                      />
                    </div>
                  ))
                ) : (
                  <p className="muted">No payment obligations recorded.</p>
                )}
              </div>
              <h3 className="company-orders-heading">Orders together</h3>
              <div className="related-orders">
                {data.orders
                  .filter((o) => o.clientId === p.id || o.supplierId === p.id)
                  .map((o) => (
                    <a key={o.id} href={`#orders/${o.id}`}>
                      <span>
                        {o.description}
                        <small>
                          {o.reference} · {o.stage}
                        </small>
                      </span>
                      <ArrowUpRight size={16} />
                    </a>
                  ))}
              </div>
              {p.kind === 'supplier' && (
                <MoreDetails title="Payment preferences & verified agreements">
                  <p>Accepted methods: {p.methods.map((m) => LABELS[m]).join(', ')}.</p>
                  <p>Supported currencies: {p.currencies.join(', ')}.</p>
                  <p>
                    Digital assets:{' '}
                    {p.acceptsDigital ? 'Acceptance recorded by an employee' : 'Not verified'}.
                    Independent conversion and use:{' '}
                    {p.canUseDigital ? 'Verified by an employee' : 'Not verified'}.
                  </p>
                  <p>{p.verificationNote || 'No digital-asset agreement recorded.'}</p>
                </MoreDetails>
              )}
            </div>
          ) : (
            <div className="desk-welcome">
              <Users size={32} />
              <h2>Keep the right people close.</h2>
              <p>Find contact details and outstanding balances without opening another system.</p>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
