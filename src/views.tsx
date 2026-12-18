import { useState } from 'react';
import { CalendarDays, Plus, Search, CheckCheck, SlidersHorizontal } from 'lucide-react';
import {
  CURRENCIES,
  costsComplete,
  feeObservation,
  FEE_LABELS,
  LABELS,
  METHODS,
  STATUSES,
  average,
  hoursBetween,
  isOverdue,
  reconcile,
  summarize,
  totalCost,
} from '../shared/domain.js';
import {
  Badge,
  CurrencyOptions,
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
          user.role !== 'approver' && add(`#payments/new?direction=${direction}`, 'Prepare payment')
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
                    <small>
                      {s.count} records · {s.unknownCosts} incomplete costs
                    </small>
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
          ¹ Sum of reported bank, intermediary and other fees; incomplete records make this a
          partial total. ² Average of records with all four cost categories reported, including
          explicit zeros. Unknown costs are excluded from that average. These are not verified
          “banking losses.”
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
                      <td>
                        {g.rows.length}
                        <small>{g.rows.filter(costsComplete).length} complete cost records</small>
                      </td>
                      <td>
                        <Money
                          value={
                            g.rows.some(costsComplete)
                              ? Math.round(
                                  g.rows
                                    .filter(costsComplete)
                                    .reduce((s, p) => s + totalCost(p), 0) /
                                    g.rows.filter(costsComplete).length,
                                )
                              : null
                          }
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
  const [query, setQuery] = useState('');
  const [onlyDiscrepancies, setOnlyDiscrepancies] = useState(false);
  const rows = data.payments
    .filter(
      (p) =>
        p.status !== 'cancelled' &&
        `${p.reference} ${data.parties.find((x) => x.id === p.partyId)?.name}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .filter((p) => {
      const r = reconcile(p);
      return !onlyDiscrepancies || r.feeReviewRequired || r.hasDiscrepancy;
    });
  return (
    <>
      <Header
        title="Payment reconciliation"
        subtitle="Compare the obligation with what was sent, received and made usable."
      />
      <div className="filterbar">
        <label className="search">
          <Search size={16} />
          <input
            aria-label="Search reconciliation"
            placeholder="Search reference or company…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={onlyDiscrepancies}
            onChange={(e) => setOnlyDiscrepancies(e.target.checked)}
          />
          Show discrepancies and fee reviews only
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
                <th>Still owed</th>
                <th>Fee agreement</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const r = reconcile(p);
                const discrepancy = r.hasDiscrepancy;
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
                      <Money value={feeObservation(p, 'deductedFeeMinor')} currency={p.currency} />
                    </td>
                    <td>
                      <Money value={p.receivedMinor} currency={p.settlementCurrency} />
                    </td>
                    <td>
                      <Money value={p.usableMinor} currency={p.settlementCurrency} />
                    </td>
                    <td>
                      <Money value={r.outstandingMinor} currency={p.currency} />
                    </td>
                    <td>{FEE_LABELS[p.feeResponsibility || 'unconfirmed']}</td>
                    <td>
                      <Badge
                        value={
                          r.feeReviewRequired
                            ? 'awaiting_approval'
                            : discrepancy
                              ? 'failed'
                              : p.usableMinor === null || r.costsIncomplete
                                ? 'draft'
                                : 'available'
                        }
                      >
                        {r.feeReviewRequired
                          ? 'Fee review needed'
                          : discrepancy
                            ? 'Difference found'
                            : p.usableMinor === null || r.costsIncomplete
                              ? 'Incomplete'
                              : 'Amounts match'}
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
          Expected transfer receipt = (initiated amount − deducted fees) × recorded FX rate. This
          checks the transfer, not the supplier agreement. The obligation is reduced only by
          confirmed receipt and the recipient’s explicitly agreed share of deducted fees.
          Unconfirmed fees leave the shortfall outstanding. FX costs are not deducted twice.
        </span>
      </div>
    </>
  );
}
