import { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  Clock3,
  Plus,
  Search,
  TriangleAlert,
  CheckCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  CURRENCIES,
  LABELS,
  METHODS,
  STATUSES,
  average,
  hoursBetween,
  isOverdue,
  money,
  outstanding,
  reconcile,
  summarize,
  totalCost,
  type Currency,
} from '../shared/domain.js';
import {
  Back,
  Badge,
  CurrencyOptions,
  DateText,
  Empty,
  Header,
  Money,
  Panel,
  PaymentTable,
  type Context,
} from './ui.js';
const add = (href: string, label: string) => (
  <a className="button primary" href={href}>
    <Plus size={16} />
    {label}
  </a>
);
const duration = (hours: number | null) =>
  hours === null
    ? 'No observations'
    : hours >= 48
      ? `${(hours / 24).toFixed(1)} days`
      : `${hours.toFixed(1)} hours`;
export function Dashboard({ data, user }: Context) {
  const [currency, setCurrency] = useState<Currency>('USD');
  const payments = data.payments.filter((p) => p.currency === currency);
  const stats = summarize(payments);
  const totals = stats.currencies[0];
  const attention = payments.filter(
    (p) => isOverdue(p) || ['failed', 'awaiting_approval'].includes(p.status),
  );
  const upcoming = payments
    .filter((p) => outstanding(p) > 0 && !isOverdue(p))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 4);
  const awaiting = new Set(payments.filter((p) => outstanding(p) > 0).map((p) => p.orderId)).size;
  return (
    <>
      <Header
        title="Payment overview"
        subtitle="A clear view of what is due, moving and ready to use."
        action={user.role !== 'approver' && add('#payments/new', 'Record payment')}
      />
      <div className="view-toolbar">
        <div className="live-caption">
          <span className="workspace-dot" />
          Current database records <span>·</span>{' '}
          {new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' }).format(new Date())}
        </div>
        <label className="inline-field">
          Reporting currency
          <select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
            <CurrencyOptions />
          </select>
        </label>
      </div>
      <section className="metric-strip" aria-label={`Payment overview in ${currency}`}>
        <div>
          <span className="metric-label">
            <ArrowDownLeft size={16} />
            Client receivables
          </span>
          <strong>{money(totals?.incoming || 0, currency)}</strong>
          <small>Outstanding from clients</small>
        </div>
        <div>
          <span className="metric-label">
            <ArrowUpRight size={16} />
            Supplier obligations
          </span>
          <strong>{money(totals?.outgoing || 0, currency)}</strong>
          <small>Outstanding to suppliers</small>
        </div>
        <div>
          <span className="metric-label">
            <Clock3 size={16} />
            Average settlement
          </span>
          <strong>{duration(stats.settlement.value)}</strong>
          <small>Initiated → received · {stats.settlement.samples} observations</small>
        </div>
        <div>
          <span className="metric-label">
            <CheckCheck size={16} />
            Transaction charges
          </span>
          <strong>{money(totals?.charges || 0, currency)}</strong>
          <small>Bank, intermediary and other fees</small>
        </div>
      </section>
      <div className="count-strip">
        <span>
          <i className="dot green" />
          <b>{stats.completed}</b> Available
        </span>
        <span>
          <i className="dot blue" />
          <b>{stats.pending}</b> Pending
        </span>
        <span>
          <i className="dot red" />
          <b>{stats.failed}</b> Failed
        </span>
        <span>
          <i className="dot amber" />
          <b>{stats.overdue}</b> Overdue
        </span>
        <span className="count-end">
          <b>{awaiting}</b> Orders awaiting payment
        </span>
      </div>
      <div className="dashboard-grid">
        <Panel
          title="Payments requiring attention"
          link={{ label: 'View payments', href: '#reconciliation' }}
          className="attention-panel"
        >
          {attention.length ? (
            <div className="attention-list">
              {attention.slice(0, 4).map((p) => (
                <a className="attention-row" href={`#payments/${p.id}`} key={p.id}>
                  <span className={`attention-icon ${p.status === 'failed' ? 'danger' : ''}`}>
                    <TriangleAlert size={17} />
                  </span>
                  <div>
                    <strong>{data.parties.find((x) => x.id === p.partyId)?.name}</strong>
                    <small>
                      {p.reference} ·{' '}
                      {p.status === 'failed'
                        ? 'Payment failed'
                        : p.status === 'awaiting_approval'
                          ? 'Needs approval'
                          : 'Payment overdue'}
                    </small>
                  </div>
                  <div className="align-right">
                    <Money value={outstanding(p)} currency={p.currency} />
                    <small>
                      Due <DateText value={p.dueDate} />
                    </small>
                  </div>
                  <ArrowUpRight size={16} />
                </a>
              ))}
            </div>
          ) : (
            <Empty title="No payments need attention">
              No overdue, failed or unapproved {currency} payments are recorded.
            </Empty>
          )}
        </Panel>
        <Panel title="Payment status">
          <div className="distribution">
            <span className="distribution-total">
              <b>{payments.length}</b> {currency} payment records
            </span>
            {stats.distribution
              .filter((s) => s.count > 0)
              .map((s) => (
                <div className="distribution-row" key={s.status}>
                  <span>{LABELS[s.status]}</span>
                  <meter
                    aria-label={LABELS[s.status]}
                    value={s.count}
                    max={Math.max(payments.length, 1)}
                  />
                  <b>{s.count}</b>
                </div>
              ))}
            {!payments.length && (
              <p className="muted">Record a {currency} payment to see its status here.</p>
            )}
          </div>
        </Panel>
        <Panel
          title="Recent payment records"
          link={{ label: 'All payments', href: '#reconciliation' }}
          className="recent-panel"
        >
          <PaymentTable payments={payments.slice(0, 5)} data={data} compact />
        </Panel>
        <Panel title="Upcoming deadlines">
          <div className="deadline-list">
            {upcoming.map((p) => (
              <a href={`#payments/${p.id}`} key={p.id}>
                <div className="date-tile">
                  <span>
                    {new Date(p.dueDate).toLocaleDateString('en-GB', {
                      month: 'short',
                      timeZone: 'UTC',
                    })}
                  </span>
                  <b>{p.dueDate.slice(-2)}</b>
                </div>
                <div>
                  <strong>{data.parties.find((x) => x.id === p.partyId)?.name}</strong>
                  <small>
                    {LABELS[p.direction]} · {p.reference}
                  </small>
                  <Money value={outstanding(p)} currency={p.currency} />
                </div>
              </a>
            ))}
            {!upcoming.length && (
              <Empty title="No upcoming deadlines">
                Outstanding payments due today or later appear here.
              </Empty>
            )}
          </div>
        </Panel>
      </div>
      <Panel title="Recent payment activity">
        <div className="activity-list">
          {data.events
            .filter((e) => payments.some((p) => p.id === e.entityId))
            .slice(0, 5)
            .map((e) => (
              <div key={e.id}>
                <span className="activity-dot" />
                <div>
                  <a href={`#payments/${e.entityId}`}>
                    {data.payments.find((p) => p.id === e.entityId)?.reference}
                  </a>
                  <span>
                    {' '}
                    · {e.action.startsWith('Status: ') ? LABELS[e.action.slice(8)] : e.action}
                  </span>
                  <small>{e.actor}</small>
                </div>
                <time>
                  <DateText value={e.recordedAt} time />
                </time>
              </div>
            ))}
          {!payments.length && (
            <p className="muted padded">Activity will appear after a payment is recorded.</p>
          )}
        </div>
      </Panel>
      <p className="calculation-note">
        All figures above use {currency} records only. Receipt reduces an obligation; “Available”
        separately records when funds became usable. No savings are assumed.
      </p>
    </>
  );
}
export function Parties({ data, kind, user }: Context & { kind: 'client' | 'supplier' }) {
  const [query, setQuery] = useState('');
  const plural = kind === 'client' ? 'clients' : 'suppliers';
  const rows = data.parties.filter(
    (p) =>
      p.kind === kind &&
      `${p.name} ${p.country} ${p.contactName}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <Header
        title={kind === 'client' ? 'Clients' : 'Suppliers'}
        subtitle={
          kind === 'client'
            ? 'Business contacts, associated orders and receivables.'
            : 'Supplier relationships, accepted payment methods and obligations.'
        }
        action={user.role !== 'approver' && add(`#${plural}/new`, `Register ${kind}`)}
      />
      <div className="filterbar">
        <label className="search">
          <Search size={16} />
          <input
            aria-label={`Search ${plural}`}
            placeholder={`Search ${plural} or countries…`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <span className="muted">
          {rows.length} {plural}
        </span>
      </div>
      <section className="panel">
        {rows.length ? (
          <div className="table-wrap" role="region" aria-label={`${plural} directory`} tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Country</th>
                  <th>Contact</th>
                  <th>{kind === 'client' ? 'Preferred currency' : 'Accepted methods'}</th>
                  <th>Orders</th>
                  {kind === 'supplier' && <th>Digital assets</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <a className="record-link" href={`#${plural}/${p.id}`}>
                        {p.name}
                      </a>
                      <small>{p.email || 'No email recorded'}</small>
                    </td>
                    <td>{p.country}</td>
                    <td>{p.contactName || 'Not recorded'}</td>
                    <td>
                      {kind === 'client' ? p.currency : p.methods.map((m) => LABELS[m]).join(', ')}
                    </td>
                    <td>
                      {
                        data.orders.filter((o) => o.clientId === p.id || o.supplierId === p.id)
                          .length
                      }
                    </td>
                    {kind === 'supplier' && (
                      <td>
                        <Badge value={p.acceptsDigital ? 'received' : 'draft'}>
                          {p.acceptsDigital ? 'Acceptance verified' : 'Not verified'}
                        </Badge>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title={query ? 'No matching contacts' : `Register your first ${kind}`}>
            Add a company and its contact details before creating an order.
          </Empty>
        )}
      </section>
    </>
  );
}
export function PartyDetail({ data, id, user }: Context & { id: string }) {
  const p = data.parties.find((p) => p.id === id);
  if (!p)
    return (
      <Empty title="Contact not found">Check the record source selected in the sidebar.</Empty>
    );
  const rows = data.payments.filter((x) => x.partyId === p.id);
  const totals = summarize(rows).currencies;
  const orders = data.orders.filter((o) => o.clientId === id || o.supplierId === id);
  const plural = p.kind === 'client' ? 'clients' : 'suppliers';
  return (
    <>
      <Back href={`#${plural}`}>{plural === 'clients' ? 'Clients' : 'Suppliers'}</Back>
      <Header
        title={p.name}
        subtitle={`${p.country} · ${p.kind === 'client' ? 'Client' : 'Supplier'}`}
        action={
          user.role !== 'approver' && (
            <a className="button" href={`#${plural}/${id}/edit`}>
              Edit contact
            </a>
          )
        }
      />
      <div className="detail-grid">
        <Panel title="Company details">
          <dl className="facts">
            <div>
              <dt>Contact</dt>
              <dd>{p.contactName || 'Not recorded'}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{p.email || 'Not recorded'}</dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>{p.phone || 'Not recorded'}</dd>
            </div>
            <div>
              <dt>Preferred currency</dt>
              <dd>{p.currency}</dd>
            </div>
            <div>
              <dt>Supported currencies</dt>
              <dd>{p.currencies.join(', ')}</dd>
            </div>
            <div>
              <dt>Payment methods</dt>
              <dd>{p.methods.map((m) => LABELS[m]).join(', ')}</dd>
            </div>
          </dl>
        </Panel>
        <Panel title="Outstanding balances">
          <div className="balance-list">
            {totals.length ? (
              totals.map((t) => (
                <div key={t.currency}>
                  <span>{t.currency}</span>
                  <strong>
                    {money(p.kind === 'client' ? t.incoming : t.outgoing, t.currency)}
                  </strong>
                </div>
              ))
            ) : (
              <p className="muted">No payment obligations have been recorded.</p>
            )}
          </div>
        </Panel>
      </div>
      {p.kind === 'supplier' && (
        <Panel title="Digital-asset readiness">
          <div className="padded">
            <p>
              <strong>Acceptance:</strong>{' '}
              {p.acceptsDigital ? 'Employee-verified acceptance' : 'Not verified'}.{' '}
              <strong>Independent conversion and use:</strong>{' '}
              {p.canUseDigital ? 'Employee-verified' : 'Not verified'}.
            </p>
            <p>
              {p.verificationNote ||
                'No verification evidence has been recorded. This supplier must not be assumed to accept digital assets.'}
            </p>
            {p.verifiedAt && (
              <p className="muted">
                Recorded on <DateText value={p.verifiedAt} time />. This business record does not
                enable Fiber execution.
              </p>
            )}
          </div>
        </Panel>
      )}
      <Panel title="Associated orders">
        <div className="simple-list">
          {orders.map((o) => (
            <a key={o.id} href={`#orders/${o.id}`}>
              <strong>{o.reference}</strong>
              <span>{o.description}</span>
              <Badge value="draft">{o.stage}</Badge>
            </a>
          ))}
          {!orders.length && <p className="muted">No orders linked yet.</p>}
        </div>
      </Panel>
      <Panel title="Payment history">
        <PaymentTable payments={rows} data={data} />
      </Panel>
    </>
  );
}
export function Orders({ data, user }: Context) {
  const [query, setQuery] = useState('');
  const [stage, setStage] = useState('');
  const rows = data.orders.filter(
    (o) =>
      (!stage || o.stage === stage) &&
      `${o.reference} ${o.description}`.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <Header
        title="Orders"
        subtitle="Follow procurement from the first enquiry through fulfilment."
        action={user.role !== 'approver' && add('#orders/new', 'Create order')}
      />
      <div className="filterbar">
        <label className="search">
          <Search size={16} />
          <input
            aria-label="Search orders"
            placeholder="Search reference or description…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter by order stage"
          value={stage}
          onChange={(e) => setStage(e.target.value)}
        >
          <option value="">All stages</option>
          {data.stages.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <span className="muted">{rows.length} orders</span>
      </div>
      <section className="panel">
        {rows.length ? (
          <div className="table-wrap" role="region" aria-label="Orders" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Client / supplier</th>
                  <th>Client quotation</th>
                  <th>Stage</th>
                  <th>Expected payment</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <a className="record-link" href={`#orders/${o.id}`}>
                        {o.reference}
                      </a>
                      <small>{o.description}</small>
                    </td>
                    <td>
                      {data.parties.find((p) => p.id === o.clientId)?.name}
                      <small>{data.parties.find((p) => p.id === o.supplierId)?.name}</small>
                    </td>
                    <td>
                      <Money value={o.clientQuoteMinor} currency={o.clientCurrency} />
                    </td>
                    <td>
                      <Badge value="draft">{o.stage}</Badge>
                    </td>
                    <td>
                      <DateText value={o.expectedDate} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title={query || stage ? 'No matching orders' : 'Start with a client enquiry'}>
            Register a client and supplier, then create an order to link their quotations and
            payments.
          </Empty>
        )}
      </section>
    </>
  );
}
export function OrderDetail({ data, id, user }: Context & { id: string }) {
  const order = data.orders.find((o) => o.id === id);
  if (!order) return <Empty title="Order not found">Check the record source in the sidebar.</Empty>;
  const rows = data.payments.filter((p) => p.orderId === id);
  const supplierRows = rows.filter((p) => p.direction === 'outgoing' && outstanding(p) > 0);
  return (
    <>
      <Back href="#orders">Orders</Back>
      <Header
        title={order.reference}
        subtitle={order.description}
        action={
          user.role !== 'approver' && (
            <a className="button" href={`#orders/${id}/edit`}>
              Update order
            </a>
          )
        }
      />
      <ol className="workflow">
        {data.stages.map((s, i) => (
          <li
            key={s}
            className={
              i === data.stages.indexOf(order.stage)
                ? 'current'
                : i < data.stages.indexOf(order.stage)
                  ? 'past'
                  : ''
            }
          >
            <span>{i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      {supplierRows.length > 0 && (
        <div className="notice">
          <TriangleAlert size={18} />
          <span>
            {supplierRows.length} supplier payment obligation
            {supplierRows.length > 1 ? 's remain' : ' remains'} outstanding. Confirm whether this is
            delaying fulfilment.
          </span>
        </div>
      )}
      <div className="detail-grid">
        <Panel title="Client quotation">
          <dl className="facts">
            <div>
              <dt>Client</dt>
              <dd>
                <a href={`#clients/${order.clientId}`}>
                  {data.parties.find((p) => p.id === order.clientId)?.name}
                </a>
              </dd>
            </div>
            <div>
              <dt>Quoted amount</dt>
              <dd>
                <Money value={order.clientQuoteMinor} currency={order.clientCurrency} />
              </dd>
            </div>
            <div>
              <dt>Recorded payment obligations</dt>
              <dd>
                <Money
                  value={rows
                    .filter((p) => p.direction === 'incoming' && p.status !== 'cancelled')
                    .reduce((s, p) => s + p.expectedMinor, 0)}
                  currency={order.clientCurrency}
                />
              </dd>
            </div>
          </dl>
        </Panel>
        <Panel title="Supplier quotation">
          <dl className="facts">
            <div>
              <dt>Supplier</dt>
              <dd>
                <a href={`#suppliers/${order.supplierId}`}>
                  {data.parties.find((p) => p.id === order.supplierId)?.name}
                </a>
              </dd>
            </div>
            <div>
              <dt>Quoted amount</dt>
              <dd>
                <Money value={order.supplierQuoteMinor} currency={order.supplierCurrency} />
              </dd>
            </div>
            <div>
              <dt>Recorded payment obligations</dt>
              <dd>
                <Money
                  value={rows
                    .filter((p) => p.direction === 'outgoing' && p.status !== 'cancelled')
                    .reduce((s, p) => s + p.expectedMinor, 0)}
                  currency={order.supplierCurrency}
                />
              </dd>
            </div>
          </dl>
        </Panel>
      </div>
      <Panel
        title="Payment coordination"
        link={
          user.role !== 'approver'
            ? { label: 'Record payment', href: `#payments/new?order=${id}` }
            : undefined
        }
      >
        <div className="padded">
          <p>
            Expected payment: <DateText value={order.expectedDate} />.
          </p>
          {order.notes && <p className="preserve-lines">{order.notes}</p>}
        </div>
        <PaymentTable payments={rows} data={data} />
      </Panel>
    </>
  );
}
export function Payments({
  data,
  direction,
  user,
}: Context & { direction: 'incoming' | 'outgoing' }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [currency, setCurrency] = useState('');
  const rows = data.payments.filter(
    (p) =>
      p.direction === direction &&
      (!status || p.status === status || (status === 'overdue' && isOverdue(p))) &&
      (!currency || p.currency === currency) &&
      `${p.reference} ${data.parties.find((x) => x.id === p.partyId)?.name}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <Header
        title={direction === 'incoming' ? 'Incoming payments' : 'Supplier payments'}
        subtitle={
          direction === 'incoming'
            ? 'Track client payments from the request to usable funds.'
            : 'Coordinate approvals, record transfers and confirm supplier receipt.'
        }
        action={
          user.role !== 'approver' && add(`#payments/new?direction=${direction}`, 'Record payment')
        }
      />
      <div className="filterbar">
        <label className="search">
          <Search size={16} />
          <input
            aria-label="Search payments"
            placeholder="Search payment or company…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter payment status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="overdue">Overdue</option>
          {STATUSES.map((s) => (
            <option value={s} key={s}>
              {LABELS[s]}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter payment currency"
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
        >
          <option value="">All currencies</option>
          <CurrencyOptions />
        </select>
        <span className="muted">{rows.length} payments</span>
      </div>
      <section className="panel">
        <PaymentTable payments={rows} data={data} />
      </section>
      <div className="notice neutral">
        <CalendarDays size={18} />
        <span>
          These records track payments made outside Akeenah Flow. Initiation, receipt and
          availability are separate steps.
        </span>
      </div>
    </>
  );
}
export function Analytics({ data }: Context) {
  const [filters, setFilters] = useState({
    from: '',
    to: '',
    currency: '',
    country: '',
    supplier: '',
    client: '',
    method: '',
    direction: '',
  });
  const set = (key: keyof typeof filters, value: string) =>
    setFilters((f) => ({ ...f, [key]: value }));
  const invalidRange = !!filters.from && !!filters.to && filters.from > filters.to;
  const rows = data.payments.filter((p) => {
    const order = data.orders.find((o) => o.id === p.orderId);
    const party = data.parties.find((x) => x.id === p.partyId);
    return (
      !invalidRange &&
      (!filters.from || p.requestedAt.slice(0, 10) >= filters.from) &&
      (!filters.to || p.requestedAt.slice(0, 10) <= filters.to) &&
      (!filters.currency || p.currency === filters.currency) &&
      (!filters.country || party?.country === filters.country) &&
      (!filters.supplier || order?.supplierId === filters.supplier) &&
      (!filters.client || order?.clientId === filters.client) &&
      (!filters.method || p.method === filters.method) &&
      (!filters.direction || p.direction === filters.direction)
    );
  });
  const stats = summarize(rows);
  return (
    <>
      <Header
        title="Payment analytics"
        subtitle="Measure recorded costs and the time spent at each payment stage."
      />
      <section className="panel analytics-filters">
        <div className="filter-title">
          <SlidersHorizontal size={16} />
          <strong>Filter records</strong>
          <button
            className="text-button"
            onClick={() =>
              setFilters({
                from: '',
                to: '',
                currency: '',
                country: '',
                supplier: '',
                client: '',
                method: '',
                direction: '',
              })
            }
          >
            Reset filters
          </button>
        </div>
        <div className="filter-grid">
          <label>
            Requested from
            <input type="date" value={filters.from} onChange={(e) => set('from', e.target.value)} />
          </label>
          <label>
            Requested to
            <input type="date" value={filters.to} onChange={(e) => set('to', e.target.value)} />
          </label>
          <label>
            Currency
            <select value={filters.currency} onChange={(e) => set('currency', e.target.value)}>
              <option value="">All currencies</option>
              <CurrencyOptions />
            </select>
          </label>
          <label>
            Counterparty country
            <select value={filters.country} onChange={(e) => set('country', e.target.value)}>
              <option value="">All countries</option>
              {[...new Set(data.parties.map((p) => p.country))].sort().map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Supplier on order
            <select value={filters.supplier} onChange={(e) => set('supplier', e.target.value)}>
              <option value="">All suppliers</option>
              {data.parties
                .filter((p) => p.kind === 'supplier')
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Client on order
            <select value={filters.client} onChange={(e) => set('client', e.target.value)}>
              <option value="">All clients</option>
              {data.parties
                .filter((p) => p.kind === 'client')
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Payment method
            <select value={filters.method} onChange={(e) => set('method', e.target.value)}>
              <option value="">All methods</option>
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {LABELS[m]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Direction
            <select value={filters.direction} onChange={(e) => set('direction', e.target.value)}>
              <option value="">Both directions</option>
              <option value="incoming">Incoming</option>
              <option value="outgoing">Outgoing</option>
            </select>
          </label>
        </div>
        {invalidRange && (
          <div className="error" role="alert">
            The start date must be on or before the end date.
          </div>
        )}
      </section>
      <div className="view-toolbar">
        <p className="muted">
          {rows.length} matching payments · {stats.overdue} overdue · {stats.failed} failed
        </p>
        <span className="subtle-label">Observed data only</span>
      </div>
      <Panel title="Where time is spent">
        <div className="time-grid">
          {[
            { label: 'Internal approval', detail: 'Requested → approved', result: stats.approval },
            { label: 'Initiation delay', detail: 'Approved → initiated', result: stats.initiation },
            {
              label: 'Settlement duration',
              detail: 'Initiated → received',
              result: stats.settlement,
            },
            {
              label: 'Time to usable funds',
              detail: 'Initiated → available',
              result: stats.availability,
            },
          ].map((s) => (
            <div key={s.label}>
              <span>{s.label}</span>
              <strong>{duration(s.result.value)}</strong>
              <small>{s.detail}</small>
              <small>{s.result.samples} complete observations</small>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Costs and obligations by currency">
        <div className="table-wrap" role="region" aria-label="Costs by currency" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Currency</th>
                <th>Bank fees</th>
                <th>Intermediaries</th>
                <th>Other fees</th>
                <th>FX costs</th>
                <th>Total charges¹</th>
                <th>Average cost²</th>
                <th>Receivables</th>
                <th>Obligations</th>
              </tr>
            </thead>
            <tbody>
              {stats.currencies.map((s) => (
                <tr key={s.currency}>
                  <td>
                    <b>{s.currency}</b>
                    <small>{s.count} records</small>
                  </td>
                  {[
                    s.bank,
                    s.intermediary,
                    s.other,
                    s.fx,
                    s.charges,
                    s.averageCost,
                    s.incoming,
                    s.outgoing,
                  ].map((v, i) => (
                    <td key={i}>
                      <Money value={v} currency={s.currency} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <Empty title="No matching observations">
            Adjust the filters or record payments to start measuring costs and delays.
          </Empty>
        )}
        <p className="calculation-note padded">
          ¹ Bank + intermediary + other fees. ² All recorded fees and FX costs divided by the number
          of matching payment records. Unentered costs count as zero, so incomplete records can
          understate costs. These are not verified “banking losses.”
        </p>
      </Panel>
      <Panel title="Compare payment methods">
        <div
          className="table-wrap"
          role="region"
          aria-label="Payment method comparison"
          tabIndex={0}
        >
          <table>
            <thead>
              <tr>
                <th>Method</th>
                <th>Currency</th>
                <th>Payments</th>
                <th>Average recorded cost</th>
                <th>Average settlement</th>
                <th>Measured settlements</th>
              </tr>
            </thead>
            <tbody>
              {CURRENCIES.flatMap((c) =>
                METHODS.map((m) => ({
                  currency: c,
                  method: m,
                  rows: rows.filter((p) => p.currency === c && p.method === m),
                })),
              )
                .filter((g) => g.rows.length)
                .map((g) => {
                  const settled = average(
                    g.rows
                      .filter((p) => p.status !== 'cancelled')
                      .map((p) => hoursBetween(p.initiatedAt, p.receivedAt)),
                  );
                  return (
                    <tr key={g.currency + g.method}>
                      <td>{LABELS[g.method]}</td>
                      <td>{g.currency}</td>
                      <td>{g.rows.length}</td>
                      <td>
                        <Money
                          value={Math.round(
                            g.rows.reduce((s, p) => s + totalCost(p), 0) / g.rows.length,
                          )}
                          currency={g.currency}
                        />
                      </td>
                      <td>{duration(settled.value)}</td>
                      <td>{settled.samples}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </Panel>
      <p className="calculation-note">
        Averages exclude missing timestamps and cancelled payments. Method comparisons are
        descriptive, not proof that one method causes lower costs or faster settlement. There are no
        measured Fiber transfers.
      </p>
    </>
  );
}
export function Reconciliation({ data }: Context) {
  const [onlyDiscrepancies, setOnlyDiscrepancies] = useState(false);
  const rows = data.payments
    .filter((p) => p.status !== 'cancelled')
    .filter((p) => {
      const r = reconcile(p);
      return (
        !onlyDiscrepancies ||
        [r.initiatedDifference, r.receivedDifference, r.usableDifference].some(
          (v) => v !== null && v !== 0,
        )
      );
    });
  return (
    <>
      <Header
        title="Payment reconciliation"
        subtitle="Compare the obligation with what was sent, received and made usable."
      />
      <div className="filterbar">
        <label className="check">
          <input
            type="checkbox"
            checked={onlyDiscrepancies}
            onChange={(e) => setOnlyDiscrepancies(e.target.checked)}
          />
          Show discrepancies only
        </label>
        <span className="muted">{rows.length} records</span>
      </div>
      <section className="panel">
        <div className="table-wrap" role="region" aria-label="Payment reconciliation" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Payment</th>
                <th>Expected</th>
                <th>Initiated</th>
                <th>Deducted fees</th>
                <th>Received</th>
                <th>Usable</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const r = reconcile(p);
                const discrepancy = [
                  r.initiatedDifference,
                  r.receivedDifference,
                  r.usableDifference,
                ].some((v) => v !== null && v !== 0);
                return (
                  <tr key={p.id}>
                    <td>
                      <a className="record-link" href={`#payments/${p.id}`}>
                        {p.reference}
                      </a>
                      <small>{data.parties.find((x) => x.id === p.partyId)?.name}</small>
                    </td>
                    <td>
                      <Money value={p.expectedMinor} currency={p.currency} />
                    </td>
                    <td>
                      <Money value={p.initiatedMinor} currency={p.currency} />
                    </td>
                    <td>
                      <Money value={p.deductedFeeMinor} currency={p.currency} />
                    </td>
                    <td>
                      <Money value={p.receivedMinor} currency={p.settlementCurrency} />
                    </td>
                    <td>
                      <Money value={p.usableMinor} currency={p.settlementCurrency} />
                    </td>
                    <td>
                      <Badge
                        value={
                          discrepancy ? 'failed' : p.usableMinor === null ? 'draft' : 'available'
                        }
                      >
                        {discrepancy
                          ? 'Difference found'
                          : p.usableMinor === null
                            ? 'Incomplete'
                            : 'Matched'}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <Empty
            title={onlyDiscrepancies ? 'No recorded discrepancies' : 'No payments to reconcile'}
          >
            Missing observations remain incomplete until receipt and availability are recorded.
          </Empty>
        )}
      </section>
      <div className="notice neutral">
        <CheckCheck size={18} />
        <span>
          Expected receipt = (initiated amount − deducted fees) × recorded FX rate, rounded to the
          receipt currency’s precision. FX costs are reported separately because the effective
          exchange rate already reflects conversion.
        </span>
      </div>
    </>
  );
}
