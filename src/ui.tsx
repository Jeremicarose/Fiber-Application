import { useState, type ReactNode, type FormEvent } from 'react';
import { ArrowUpRight, ChevronRight, LoaderCircle } from 'lucide-react';
import {
  CURRENCIES,
  LABELS,
  money,
  type Currency,
  type Payment,
  type Snapshot,
  type User,
  type Dataset,
} from '../shared/domain.js';
export type Context = {
  data: Snapshot;
  user: User;
  dataset: Dataset;
  reload: () => Promise<void>;
  notify: (message: string) => void;
};
export const go = (path: string) => {
  window.location.hash = path;
};
export function Header({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}
export function Badge({ value, children }: { value: string; children?: ReactNode }) {
  return (
    <span className={`badge state-${value}`}>
      <span className="status-dot" />
      {children || LABELS[value] || value}
    </span>
  );
}
export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-mark">↗</div>
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function ErrorBox({ error }: { error: string }) {
  return error ? (
    <div className="error" role="alert">
      {error}
    </div>
  ) : null;
}
export function Field({
  label,
  children,
  hint,
  wide,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  wide?: boolean;
}) {
  return (
    <label className={`field${wide ? ' wide' : ''}`}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function CurrencyOptions() {
  return CURRENCIES.map((c) => <option key={c}>{c}</option>);
}
export function SaveButton({
  busy,
  children = 'Save record',
}: {
  busy: boolean;
  children?: ReactNode;
}) {
  return (
    <button className="button primary" disabled={busy} type="submit">
      {busy && <LoaderCircle size={16} className="spin" />}
      {busy ? 'Saving…' : children}
    </button>
  );
}
export function useSave() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(event: FormEvent, task: () => Promise<void>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}
export const form = (event: FormEvent<HTMLFormElement>) =>
  Object.fromEntries(new FormData(event.currentTarget));
export function DateText({ value, time = false }: { value: string | null; time?: boolean }) {
  return (
    <>
      {value
        ? new Intl.DateTimeFormat('en-GB', {
            dateStyle: 'medium',
            ...(time ? { timeStyle: 'short' as const } : {}),
            timeZone: 'UTC',
          }).format(new Date(value))
        : 'Not recorded'}
    </>
  );
}
export function Money({ value, currency }: { value: number | null; currency: Currency }) {
  return <span className="money">{value === null ? 'Not recorded' : money(value, currency)}</span>;
}
export function PaymentTable({
  payments,
  data,
  compact = false,
}: {
  payments: Payment[];
  data: Snapshot;
  compact?: boolean;
}) {
  if (!payments.length)
    return (
      <Empty title="No payments here yet">
        Create a payment against an order to start tracking its progress.
      </Empty>
    );
  return (
    <div className="table-wrap" role="region" aria-label="Payment records" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th>Payment / counterparty</th>
            {!compact && <th>Order</th>}
            <th>Amount expected</th>
            <th>Status</th>
            {!compact && <th>Due date</th>}
            <th>
              <span className="sr-only">Open payment</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {payments.map((p) => (
            <tr key={p.id}>
              <td>
                <a className="record-link" href={`#payments/${p.id}`}>
                  {p.reference}
                </a>
                <small>
                  {data.parties.find((x) => x.id === p.partyId)?.name}{' '}
                  <span className="direction-text">· {LABELS[p.direction]}</span>
                </small>
              </td>
              {!compact && (
                <td>
                  <a href={`#orders/${p.orderId}`}>
                    {data.orders.find((o) => o.id === p.orderId)?.reference}
                  </a>
                </td>
              )}
              <td>
                <Money value={p.expectedMinor} currency={p.currency} />
              </td>
              <td>
                <Badge value={p.status} />
              </td>
              {!compact && (
                <td>
                  <DateText value={p.dueDate} />
                </td>
              )}
              <td>
                <a
                  href={`#payments/${p.id}`}
                  className="icon-link"
                  aria-label={`Open ${p.reference}`}
                >
                  <ChevronRight size={16} />
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Panel({
  title,
  link,
  children,
  className = '',
}: {
  title: string;
  link?: { label: string; href: string };
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      <div className="panel-heading">
        <h2>{title}</h2>
        {link && (
          <a className="quiet-link" href={link.href}>
            {link.label}
            <ArrowUpRight size={14} />
          </a>
        )}
      </div>
      {children}
    </section>
  );
}
export function Back({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="back-link" href={href}>
      ← {children}
    </a>
  );
}
