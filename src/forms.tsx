import { useEffect, useState } from 'react';
import { ArrowUpRight, CheckCheck, Info, LockKeyhole, ShieldCheck } from 'lucide-react';
import {
  CURRENCIES,
  LABELS,
  METHODS,
  TRANSITIONS,
  amountInput,
  outstanding,
  reconcile,
  type Currency,
  type Order,
  type Party,
  type Payment,
  type Status,
  type User,
} from '../shared/domain.js';
import { api } from './api.js';
import {
  Back,
  Badge,
  CurrencyOptions,
  DateText,
  Empty,
  ErrorBox,
  Field,
  Header,
  Money,
  Panel,
  SaveButton,
  form,
  go,
  useSave,
  type Context,
} from './ui.js';
const localTime = (iso = new Date().toISOString()) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const isoTime = (value: FormDataEntryValue) => new Date(String(value)).toISOString();
const AmountInput = ({
  name,
  value = '',
  required = false,
  disabled = false,
}: {
  name: string;
  value?: string;
  required?: boolean;
  disabled?: boolean;
}) => (
  <input
    name={name}
    defaultValue={value}
    inputMode="decimal"
    pattern="[0-9]+(\.[0-9]{1,2})?"
    placeholder="0.00"
    required={required}
    disabled={disabled}
  />
);
export function PartyForm({
  data,
  kind,
  id,
  dataset,
  reload,
  notify,
}: Context & { kind: 'client' | 'supplier'; id?: string }) {
  const existing = data.parties.find((p) => p.id === id);
  const path = kind === 'client' ? 'clients' : 'suppliers';
  const save = useSave();
  const [digital, setDigital] = useState(existing?.acceptsDigital || false);
  if (id && !existing) return <Empty title="Contact not found" />;
  return (
    <>
      <Back href={`#${path}${id ? `/${id}` : ''}`}>{id ? 'Contact details' : path}</Back>
      <Header
        title={`${id ? 'Edit' : 'Register'} ${kind}`}
        subtitle="Keep company details and payment preferences in a shared record."
      />
      <form
        className="record-form"
        onSubmit={(e) => {
          const values = form(e);
          void save.run(e, async () => {
            const payload = {
              kind,
              name: values.name,
              contactName: values.contactName,
              email: values.email,
              phone: values.phone,
              country: values.country,
              currency: values.currency,
              currencies:
                kind === 'supplier'
                  ? CURRENCIES.filter((c) => values[`currency_${c}`])
                  : [values.currency],
              methods:
                kind === 'supplier'
                  ? METHODS.filter((m) => values[`method_${m}`])
                  : ['bank_transfer'],
              acceptsDigital: kind === 'supplier' && digital,
              canUseDigital: kind === 'supplier' && digital && values.canUseDigital === 'on',
              verificationNote: values.verificationNote || '',
              dataset,
              ...(existing ? { version: existing.version } : {}),
            };
            const result = await api<Party>(
              id ? `/parties/${id}` : '/parties',
              payload,
              id ? 'PUT' : 'POST',
            );
            await reload();
            notify('Contact saved.');
            go(`${path}/${result.id}`);
          });
        }}
      >
        <ErrorBox error={save.error} />
        <fieldset>
          <legend>Company details</legend>
          <div className="form-grid">
            <Field label="Company name">
              <input name="name" required maxLength={200} defaultValue={existing?.name} />
            </Field>
            <Field label="Country">
              <input
                name="country"
                required
                maxLength={200}
                defaultValue={existing?.country}
                placeholder="e.g. Kenya"
              />
            </Field>
            <Field label="Contact person">
              <input name="contactName" maxLength={150} defaultValue={existing?.contactName} />
            </Field>
            <Field label="Email">
              <input name="email" type="email" maxLength={254} defaultValue={existing?.email} />
            </Field>
            <Field label="Phone">
              <input name="phone" type="tel" maxLength={80} defaultValue={existing?.phone} />
            </Field>
            <Field label="Preferred currency">
              <select
                name="currency"
                defaultValue={existing?.currency || (kind === 'client' ? 'KES' : 'USD')}
              >
                <CurrencyOptions />
              </select>
            </Field>
          </div>
        </fieldset>
        {kind === 'supplier' && (
          <>
            <fieldset>
              <legend>Accepted payment arrangements</legend>
              <p className="muted">
                Record what the supplier has confirmed. Include the preferred currency in supported
                currencies.
              </p>
              <div className="checkbox-group">
                <strong>Supported currencies</strong>
                <div>
                  {CURRENCIES.map((c) => (
                    <label className="check" key={c}>
                      <input
                        type="checkbox"
                        name={`currency_${c}`}
                        defaultChecked={existing ? existing.currencies.includes(c) : c === 'USD'}
                      />
                      {c}
                    </label>
                  ))}
                </div>
              </div>
              <div className="checkbox-group">
                <strong>Accepted payment methods</strong>
                <div>
                  {METHODS.map((m) => (
                    <label className="check" key={m}>
                      <input
                        type="checkbox"
                        name={`method_${m}`}
                        defaultChecked={
                          existing ? existing.methods.includes(m) : m === 'bank_transfer'
                        }
                      />
                      {LABELS[m]}
                    </label>
                  ))}
                </div>
              </div>
            </fieldset>
            <fieldset>
              <legend>Digital-asset verification</legend>
              <p className="muted">
                These are business facts that require verification. Recording acceptance does not
                enable payments through Fiber.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={digital}
                  onChange={(e) => setDigital(e.target.checked)}
                />
                I have verified that this supplier accepts digital assets
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  name="canUseDigital"
                  disabled={!digital}
                  defaultChecked={existing?.canUseDigital}
                />
                I have verified that this supplier can independently convert and use the assets
              </label>
              <Field
                label="Verification evidence"
                hint="Name the contact, date, accepted assets and networks, and supporting document or conversation."
                wide
              >
                <textarea
                  name="verificationNote"
                  rows={3}
                  maxLength={4000}
                  minLength={digital ? 10 : undefined}
                  required={digital}
                  defaultValue={existing?.verificationNote}
                />
              </Field>
            </fieldset>
          </>
        )}
        <div className="form-actions">
          <a className="button" href={`#${path}`}>
            Cancel
          </a>
          <SaveButton busy={save.busy}>Save {kind}</SaveButton>
        </div>
      </form>
    </>
  );
}
export function OrderForm({ data, id, dataset, reload, notify }: Context & { id?: string }) {
  const existing = data.orders.find((o) => o.id === id);
  const save = useSave();
  const [client, setClient] = useState(existing?.clientId || '');
  const [supplier, setSupplier] = useState(existing?.supplierId || '');
  const [clientCurrency, setClientCurrency] = useState<Currency>(existing?.clientCurrency || 'KES');
  const [supplierCurrency, setSupplierCurrency] = useState<Currency>(
    existing?.supplierCurrency || 'USD',
  );
  if (id && !existing) return <Empty title="Order not found" />;
  if (
    !data.parties.some((p) => p.kind === 'client') ||
    !data.parties.some((p) => p.kind === 'supplier')
  )
    return (
      <>
        <Back href="#orders">Orders</Back>
        <Header title="Create order" />
        <Empty title="Register both sides of the order">
          An order needs a client and a supplier.
        </Empty>
        <div className="button-row">
          <a className="button primary" href="#clients/new">
            Register client
          </a>
          <a className="button" href="#suppliers/new">
            Register supplier
          </a>
        </div>
      </>
    );
  return (
    <>
      <Back href={`#orders${id ? `/${id}` : ''}`}>Orders</Back>
      <Header
        title={id ? 'Update order' : 'Create order'}
        subtitle="Link the client enquiry, supplier quotation and payment obligations."
      />
      <form
        className="record-form"
        onSubmit={(e) => {
          const values = form(e);
          void save.run(e, async () => {
            const result = await api<Order>(
              id ? `/orders/${id}` : '/orders',
              { ...values, dataset, ...(existing ? { version: existing.version } : {}) },
              id ? 'PUT' : 'POST',
            );
            await reload();
            notify('Order saved.');
            go(`orders/${result.id}`);
          });
        }}
      >
        <ErrorBox error={save.error} />
        <fieldset>
          <legend>Order details</legend>
          <div className="form-grid">
            <Field label="Order reference">
              <input
                name="reference"
                required
                maxLength={200}
                defaultValue={existing?.reference}
                placeholder="e.g. AK-2026-001"
              />
            </Field>
            <Field label="Workflow stage">
              <select name="stage" defaultValue={existing?.stage || data.stages[0]}>
                {data.stages.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field label="Description" wide>
              <input
                name="description"
                required
                maxLength={200}
                defaultValue={existing?.description}
                placeholder="Equipment, service or procurement requirement"
              />
            </Field>
            <Field label="Client">
              <select
                name="clientId"
                required
                value={client}
                onChange={(e) => {
                  setClient(e.target.value);
                  const p = data.parties.find((p) => p.id === e.target.value);
                  if (p) setClientCurrency(p.currency);
                }}
              >
                <option value="">Select client</option>
                {data.parties
                  .filter((p) => p.kind === 'client')
                  .map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Supplier">
              <select
                name="supplierId"
                required
                value={supplier}
                onChange={(e) => {
                  setSupplier(e.target.value);
                  const p = data.parties.find((p) => p.id === e.target.value);
                  if (p) setSupplierCurrency(p.currency);
                }}
              >
                <option value="">Select supplier</option>
                {data.parties
                  .filter((p) => p.kind === 'supplier')
                  .map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
        </fieldset>
        <fieldset>
          <legend>Quotations & payment date</legend>
          <div className="form-grid">
            <Field label="Client quotation amount">
              <AmountInput
                name="clientQuote"
                value={
                  existing ? amountInput(existing.clientQuoteMinor, existing.clientCurrency) : '0'
                }
                required
              />
            </Field>
            <Field label="Client quotation currency">
              <select
                name="clientCurrency"
                value={clientCurrency}
                onChange={(e) => setClientCurrency(e.target.value as Currency)}
              >
                <CurrencyOptions />
              </select>
            </Field>
            <Field label="Supplier quotation amount">
              <AmountInput
                name="supplierQuote"
                value={
                  existing
                    ? amountInput(existing.supplierQuoteMinor, existing.supplierCurrency)
                    : '0'
                }
                required
              />
            </Field>
            <Field label="Supplier quotation currency">
              <select
                name="supplierCurrency"
                value={supplierCurrency}
                onChange={(e) => setSupplierCurrency(e.target.value as Currency)}
              >
                <CurrencyOptions />
              </select>
            </Field>
            <Field label="Expected payment date">
              <input
                type="date"
                name="expectedDate"
                required
                defaultValue={existing?.expectedDate}
              />
            </Field>
            <Field label="Notes" wide>
              <textarea
                name="notes"
                rows={3}
                maxLength={4000}
                defaultValue={existing?.notes}
                placeholder="Payment terms, fulfilment dependencies, or details to confirm"
              />
            </Field>
          </div>
        </fieldset>
        <div className="form-actions">
          <a className="button" href="#orders">
            Cancel
          </a>
          <SaveButton busy={save.busy}>Save order</SaveButton>
        </div>
      </form>
    </>
  );
}
export function PaymentForm({ data, dataset, reload, notify }: Context) {
  const params = new URLSearchParams(location.hash.split('?')[1]);
  const save = useSave();
  const [orderId, setOrderId] = useState(params.get('order') || '');
  const [direction, setDirection] = useState<'incoming' | 'outgoing'>(
    params.get('direction') === 'outgoing' ? 'outgoing' : 'incoming',
  );
  const order = data.orders.find((o) => o.id === orderId);
  const currency = order
    ? direction === 'incoming'
      ? order.clientCurrency
      : order.supplierCurrency
    : 'USD';
  const [settlement, setSettlement] = useState<Currency>(currency);
  const party = data.parties.find(
    (p) => p.id === (direction === 'incoming' ? order?.clientId : order?.supplierId),
  );
  useEffect(() => setSettlement(currency), [currency]);
  if (!data.orders.length)
    return (
      <>
        <Header title="Record payment" />
        <Empty
          title="Create an order first"
          action={
            <a className="button primary" href="#orders/new">
              Create order
            </a>
          }
        >
          Each payment belongs to an order and its client or supplier.
        </Empty>
      </>
    );
  return (
    <>
      <Back href={`#${direction}`}>
        {direction === 'incoming' ? 'Incoming payments' : 'Supplier payments'}
      </Back>
      <Header
        title="Record payment"
        subtitle="Create an obligation, then track approval and external payment activity."
      />
      <div className="notice neutral">
        <Info size={18} />
        <span>This creates a draft record. It does not send money or confirm receipt.</span>
      </div>
      <form
        className="record-form"
        onSubmit={(e) => {
          const values = form(e);
          void save.run(e, async () => {
            const result = await api<Payment>('/payments', {
              ...values,
              currency,
              requestedAt: isoTime(values.requestedAt),
              dataset,
            });
            await reload();
            notify('Draft payment recorded.');
            go(`payments/${result.id}`);
          });
        }}
      >
        <ErrorBox error={save.error} />
        <fieldset>
          <legend>Payment obligation</legend>
          <div className="form-grid">
            <Field label="Payment reference">
              <input name="reference" required maxLength={200} placeholder="e.g. PAY-2026-001" />
            </Field>
            <Field label="Direction">
              <select
                name="direction"
                value={direction}
                onChange={(e) => setDirection(e.target.value as 'incoming' | 'outgoing')}
              >
                <option value="incoming">Incoming from client</option>
                <option value="outgoing">Outgoing to supplier</option>
              </select>
            </Field>
            <Field label="Associated order" wide>
              <select
                name="orderId"
                required
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
              >
                <option value="">Select order</option>
                {data.orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.reference} · {o.description}
                  </option>
                ))}
              </select>
              {party && (
                <small>
                  {direction === 'incoming' ? 'Client' : 'Supplier'}: {party.name}
                </small>
              )}
            </Field>
            <Field
              label={`Expected amount (${currency})`}
              hint="Use the instalment amount if this payment covers only part of the order."
            >
              <AmountInput
                key={`${orderId}-${direction}`}
                name="expected"
                required
                value={
                  order
                    ? amountInput(
                        direction === 'incoming'
                          ? order.clientQuoteMinor
                          : order.supplierQuoteMinor,
                        currency,
                      )
                    : ''
                }
              />
            </Field>
            <Field label="Payment method">
              <select name="method">
                {METHODS.filter(
                  (m) => direction === 'incoming' || !party || party.methods.includes(m),
                ).map((m) => (
                  <option key={m} value={m}>
                    {LABELS[m]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Payment requested (your local time)">
              <input name="requestedAt" type="datetime-local" required defaultValue={localTime()} />
            </Field>
            <Field label="Due date">
              <input
                name="dueDate"
                type="date"
                required
                key={orderId}
                defaultValue={order?.expectedDate}
              />
            </Field>
          </div>
        </fieldset>
        <fieldset>
          <legend>Receipt currency</legend>
          <div className="form-grid">
            <Field label="Currency the recipient receives">
              <select
                name="settlementCurrency"
                value={settlement}
                onChange={(e) => setSettlement(e.target.value as Currency)}
              >
                <CurrencyOptions />
              </select>
            </Field>
            <Field
              label={`FX rate: 1 ${currency} in ${settlement}`}
              hint="Record the effective agreed rate. Update it during reconciliation if needed."
            >
              <input
                name="fxRate"
                key={`${currency}-${settlement}`}
                required
                inputMode="decimal"
                pattern="[0-9]+(\.[0-9]{1,8})?"
                defaultValue="1"
                readOnly={currency === settlement}
              />
            </Field>
            <Field label="Notes" wide>
              <textarea
                name="notes"
                maxLength={4000}
                rows={3}
                placeholder="Payment terms or information to confirm"
              />
            </Field>
          </div>
        </fieldset>
        <div className="form-actions">
          <a className="button" href={`#${direction}`}>
            Cancel
          </a>
          <SaveButton busy={save.busy}>Create draft payment</SaveButton>
        </div>
      </form>
    </>
  );
}
const actionLabels: Record<Status, string> = {
  draft: 'Return to draft',
  awaiting_approval: 'Request approval',
  approved: 'Approve payment',
  initiated: 'Record initiation',
  processing: 'Record processing',
  received: 'Confirm receipt',
  available: 'Confirm usable funds',
  failed: 'Record failure',
  cancelled: 'Cancel payment',
};
function TransitionForm({ payment: p, user, reload, notify }: Context & { payment: Payment }) {
  const permitted = TRANSITIONS[p.status].filter(
    (s) =>
      user.role === 'admin' ||
      (user.role === 'approver' ? ['approved', 'draft'].includes(s) : s !== 'approved'),
  );
  const [status, setStatus] = useState<Status>(permitted[0] || 'draft');
  const save = useSave();
  if (!permitted.length)
    return (
      <div className="padded muted">
        {TRANSITIONS[p.status].length
          ? 'An approver or administrator must perform the next step.'
          : 'This payment has no further status transitions. Corrections remain available in reconciliation.'}
      </div>
    );
  const needsAmount = ['initiated', 'received', 'available'].includes(status);
  const c = status === 'initiated' ? p.currency : p.settlementCurrency;
  return (
    <form
      className="padded"
      onSubmit={(e) => {
        const values = form(e);
        void save.run(e, async () => {
          await api(`/payments/${p.id}/transition`, {
            status,
            version: p.version,
            occurredAt: isoTime(values.occurredAt),
            transactionRef: values.transactionRef || '',
            note: values.note || '',
            ...(needsAmount ? { amount: values.amount } : {}),
          });
          await reload();
          notify('Payment status updated.');
        });
      }}
    >
      <ErrorBox error={save.error} />
      <div className="form-grid">
        <Field label="Next action">
          <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            {permitted.map((s) => (
              <option key={s} value={s}>
                {actionLabels[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Event time (your local time)">
          <input name="occurredAt" type="datetime-local" required defaultValue={localTime()} />
        </Field>
        {needsAmount && (
          <>
            <Field
              label={`Observed amount (${c})`}
              hint="Enter the actual amount shown by the bank, provider or recipient."
            >
              <AmountInput name="amount" key={status} required />
            </Field>
            <Field label="Bank / provider transaction reference">
              <input
                name="transactionRef"
                required
                defaultValue={p.transactionRef}
                maxLength={200}
              />
            </Field>
          </>
        )}
        <Field label={status === 'failed' ? 'Failure reason' : 'Supporting note'} wide>
          <textarea
            name="note"
            rows={2}
            maxLength={4000}
            minLength={status === 'failed' ? 5 : undefined}
            required={status === 'failed'}
            placeholder="Evidence or context for this update"
          />
        </Field>
      </div>
      <p className="muted">
        {status === 'initiated'
          ? 'Record only a payment already initiated with your external provider. This action sends no funds.'
          : status === 'approved'
            ? 'Approval authorizes the recorded obligation. It does not initiate payment.'
            : status === 'received'
              ? 'Confirm only after receipt is evidenced. Funds may still be unavailable for use.'
              : status === 'available'
                ? 'Confirm the amount the recipient can now use. This is separate from receipt.'
                : 'Every change is recorded with your name and the event time.'}
      </p>
      <SaveButton busy={save.busy}>{actionLabels[status]}</SaveButton>
    </form>
  );
}
function ReconcileForm({ payment: p, reload, notify }: Context & { payment: Payment }) {
  const save = useSave();
  return (
    <form
      className="padded"
      onSubmit={(e) => {
        const values = form(e);
        void save.run(e, async () => {
          await api(
            `/payments/${p.id}/reconciliation`,
            {
              ...values,
              initiated: values.initiated || null,
              received: values.received || null,
              usable: values.usable || null,
              version: p.version,
            },
            'PUT',
          );
          await reload();
          notify('Reconciliation saved with an audit record.');
        });
      }}
    >
      <ErrorBox error={save.error} />
      <p className="muted">
        All fees are recorded in {p.currency}. Include only measured charges. FX costs are reported
        separately and are not subtracted again from the effective conversion rate.
      </p>
      <div className="form-grid">
        {[
          { name: 'bankFee', label: 'Bank fees', value: p.bankFeeMinor },
          { name: 'intermediaryFee', label: 'Intermediary fees', value: p.intermediaryFeeMinor },
          { name: 'fxCost', label: 'Recorded FX costs', value: p.fxCostMinor },
          { name: 'otherFee', label: 'Other charges', value: p.otherFeeMinor },
          {
            name: 'deductedFee',
            label: 'Charges deducted from principal',
            value: p.deductedFeeMinor,
          },
        ].map((f) => (
          <Field
            key={f.name}
            label={`${f.label} (${p.currency})`}
            hint={
              f.name === 'deductedFee'
                ? 'Subset of bank, intermediary and other fees, not an additional cost.'
                : undefined
            }
          >
            <AmountInput name={f.name} value={amountInput(f.value, p.currency)} required />
          </Field>
        ))}
        <Field label={`Effective rate: 1 ${p.currency} in ${p.settlementCurrency}`}>
          <input
            name="fxRate"
            defaultValue={p.fxRate}
            required
            inputMode="decimal"
            readOnly={p.currency === p.settlementCurrency}
            pattern="[0-9]+(\.[0-9]{1,8})?"
          />
        </Field>
        <Field
          label={`Initiated (${p.currency})`}
          hint={!p.initiatedAt ? 'Record initiation above to unlock this field.' : undefined}
        >
          <AmountInput
            name="initiated"
            value={amountInput(p.initiatedMinor, p.currency)}
            disabled={!p.initiatedAt}
            required={!!p.initiatedAt}
          />
        </Field>
        <Field
          label={`Received (${p.settlementCurrency})`}
          hint={!p.receivedAt ? 'Confirm receipt above to unlock this field.' : undefined}
        >
          <AmountInput
            name="received"
            value={amountInput(p.receivedMinor, p.settlementCurrency)}
            disabled={!p.receivedAt}
            required={!!p.receivedAt}
          />
        </Field>
        <Field
          label={`Usable (${p.settlementCurrency})`}
          hint={!p.usableAt ? 'Confirm usable funds above to unlock this field.' : undefined}
        >
          <AmountInput
            name="usable"
            value={amountInput(p.usableMinor, p.settlementCurrency)}
            disabled={!p.usableAt}
            required={!!p.usableAt}
          />
        </Field>
        <Field label="Evidence / reason for this reconciliation" wide>
          <textarea
            name="reason"
            required
            minLength={5}
            maxLength={2000}
            rows={2}
            placeholder="e.g. Reconciled against the bank statement dated…"
          />
        </Field>
      </div>
      <SaveButton busy={save.busy}>Save reconciliation</SaveButton>
    </form>
  );
}
export function PaymentDetail(context: Context & { id: string }) {
  const { data, id, user } = context;
  const p = data.payments.find((p) => p.id === id);
  if (!p) return <Empty title="Payment not found">Check the record source in the sidebar.</Empty>;
  const r = reconcile(p);
  const party = data.parties.find((x) => x.id === p.partyId);
  const order = data.orders.find((o) => o.id === p.orderId);
  const timeline = [
    { name: 'Requested', time: p.requestedAt },
    { name: 'Approved', time: p.approvedAt },
    { name: 'Initiated', time: p.initiatedAt },
    { name: 'Received', time: p.receivedAt },
    { name: 'Usable', time: p.usableAt },
  ];
  return (
    <>
      <Back href={`#${p.direction}`}>{LABELS[p.direction]} payments</Back>
      <Header
        title={p.reference}
        subtitle={`${LABELS[p.direction]} · ${party?.name}`}
        action={<Badge value={p.status} />}
      />
      <div className="payment-summary">
        <div>
          <span>Amount expected</span>
          <strong>
            <Money value={p.expectedMinor} currency={p.currency} />
          </strong>
        </div>
        <div>
          <span>Remaining obligation</span>
          <strong>
            <Money value={outstanding(p)} currency={p.currency} />
          </strong>
        </div>
        <div>
          <span>Due date</span>
          <strong>
            <DateText value={p.dueDate} />
          </strong>
        </div>
        <div>
          <span>Associated order</span>
          <a href={`#orders/${p.orderId}`}>{order?.reference}</a>
        </div>
      </div>
      <Panel title="Payment timeline">
        <ol className="payment-timeline">
          {timeline.map((t, i) => (
            <li key={t.name} className={t.time ? 'recorded' : ''}>
              <span className="timeline-check">{t.time ? <CheckCheck size={16} /> : i + 1}</span>
              <strong>{t.name}</strong>
              <time>
                <DateText value={t.time} time />
              </time>
              {i > 0 && t.time && timeline[i - 1].time && (
                <small>
                  {((Date.parse(t.time) - Date.parse(timeline[i - 1].time!)) / 3_600_000).toFixed(
                    1,
                  )}{' '}
                  hours after {timeline[i - 1].name.toLowerCase()}
                </small>
              )}
            </li>
          ))}
        </ol>
      </Panel>
      <div className="detail-grid">
        <Panel title="Payment record">
          <dl className="facts">
            <div>
              <dt>Method</dt>
              <dd>{LABELS[p.method]} (recorded externally)</dd>
            </div>
            <div>
              <dt>Transaction reference</dt>
              <dd>{p.transactionRef || 'Not recorded'}</dd>
            </div>
            <div>
              <dt>Receipt currency</dt>
              <dd>{p.settlementCurrency}</dd>
            </div>
            <div>
              <dt>FX rate</dt>
              <dd>
                1 {p.currency} = {p.fxRate} {p.settlementCurrency}
              </dd>
            </div>
            <div>
              <dt>Notes</dt>
              <dd className="preserve-lines">{p.notes || 'No notes'}</dd>
            </div>
          </dl>
        </Panel>
        <Panel title="Reconciliation checks">
          <dl className="facts">
            <div>
              <dt>Expected receipt after deductions</dt>
              <dd>
                <Money value={r.predicted} currency={p.settlementCurrency} />
              </dd>
            </div>
            <div>
              <dt>Initiated − expected</dt>
              <dd className={r.initiatedDifference ? 'text-danger' : ''}>
                <Money value={r.initiatedDifference} currency={p.currency} />
              </dd>
            </div>
            <div>
              <dt>Received − expected receipt</dt>
              <dd className={r.receivedDifference ? 'text-danger' : ''}>
                <Money value={r.receivedDifference} currency={p.settlementCurrency} />
              </dd>
            </div>
            <div>
              <dt>Usable − received</dt>
              <dd className={r.usableDifference ? 'text-danger' : ''}>
                <Money value={r.usableDifference} currency={p.settlementCurrency} />
              </dd>
            </div>
          </dl>
        </Panel>
      </div>
      <Panel title="Update payment status">
        <TransitionForm key={`${p.id}-${p.version}`} {...context} payment={p} />
      </Panel>
      {user.role !== 'approver' && p.status !== 'cancelled' && (
        <Panel title="Record costs & reconcile amounts">
          <ReconcileForm key={`reconcile-${p.version}`} {...context} payment={p} />
        </Panel>
      )}
      <Panel title="Audit history">
        <div className="audit-list">
          {data.events
            .filter((e) => e.entityId === id)
            .map((e) => {
              let detail = e.detail;
              try {
                const obj = JSON.parse(detail);
                detail =
                  obj.reason ||
                  obj.note ||
                  [
                    obj.from ? `Previous status: ${LABELS[obj.from]}.` : '',
                    obj.transactionRef ? `Reference: ${obj.transactionRef}.` : '',
                    obj.amount ? `Observed amount: ${obj.amount}.` : '',
                  ]
                    .filter(Boolean)
                    .join(' ');
              } catch {
                /* Human-written note. */
              }
              return (
                <div key={e.id}>
                  <div>
                    <strong>
                      {e.action.startsWith('Status: ') ? LABELS[e.action.slice(8)] : e.action}
                    </strong>
                    <span>{e.actor}</span>
                  </div>
                  <p>{detail}</p>
                  <small>
                    Event: <DateText value={e.occurredAt} time /> · Recorded:{' '}
                    <DateText value={e.recordedAt} time />
                  </small>
                </div>
              );
            })}
        </div>
      </Panel>
    </>
  );
}
interface Provider {
  id: string;
  execute: boolean;
  reason: string;
}
export function SettingsPage({ data, user, reload, notify }: Context) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState('');
  const stagesSave = useSave();
  const accountSave = useSave();
  const demoSave = useSave();
  useEffect(() => {
    api<Provider[]>('/providers')
      .then(setProviders)
      .catch((e) => setError(e.message));
    if (user.role === 'admin')
      api<User[]>('/users')
        .then(setUsers)
        .catch((e) => setError(e.message));
  }, [user.role]);
  return (
    <>
      <Header
        title="Workspace settings"
        subtitle="Configure your operational workflow, team access and payment capabilities."
      />
      <ErrorBox error={error} />
      <Panel title="Payment providers">
        <div className="provider-list">
          {providers.map((p) => (
            <div key={p.id}>
              <span className="provider-icon">
                {p.id === 'fiber' ? <LockKeyhole size={22} /> : <ShieldCheck size={22} />}
              </span>
              <div>
                <h3>{p.id === 'fiber' ? 'Fiber Network' : 'Manual payment tracking'}</h3>
                <p>{p.reason}</p>
                <Badge value={p.id === 'fiber' ? 'draft' : 'received'}>
                  {p.id === 'fiber' ? 'Execution unavailable' : 'Recording enabled'}
                </Badge>
              </div>
            </div>
          ))}
        </div>
        <div className="padded">
          <p className="muted">
            Fiber is a payment network. It does not provide fiat conversion, bank withdrawals,
            working capital or supplier acceptance. Network settlement and usable business funds
            must be verified separately.
          </p>
          <a
            href="https://www.fiber.world/docs/concept/payments/invoice-guide"
            target="_blank"
            rel="noreferrer"
          >
            Official Fiber invoice documentation <ArrowUpRight size={13} />
          </a>
        </div>
      </Panel>
      {user.role === 'admin' && (
        <>
          <Panel title="Order workflow">
            <form
              className="padded"
              onSubmit={(e) => {
                const values = form(e);
                void stagesSave.run(e, async () => {
                  await api(
                    '/settings/stages',
                    {
                      stages: String(values.stages)
                        .split('\n')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    },
                    'PUT',
                  );
                  await reload();
                  notify('Order workflow updated.');
                });
              }}
            >
              <ErrorBox error={stagesSave.error} />
              <Field
                label="One stage per line"
                hint="Reorder or add stages to match the confirmed business process. Move existing orders before removing a stage."
              >
                <textarea name="stages" rows={9} defaultValue={data.stages.join('\n')} required />
              </Field>
              <SaveButton busy={stagesSave.busy}>Save workflow</SaveButton>
            </form>
          </Panel>
          <Panel title="Employee access">
            <div className="table-wrap" role="region" aria-label="Employee accounts" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>{u.name}</td>
                      <td>{u.email}</td>
                      <td>{LABELS[u.role]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <form
              className="padded"
              onSubmit={(e) => {
                const values = form(e);
                const element = e.currentTarget;
                void accountSave.run(e, async () => {
                  await api('/users', values);
                  setUsers(await api<User[]>('/users'));
                  element.reset();
                  notify('Employee account created.');
                });
              }}
            >
              <h3>Add employee</h3>
              <ErrorBox error={accountSave.error} />
              <div className="form-grid">
                <Field label="Employee name">
                  <input name="name" required maxLength={200} />
                </Field>
                <Field label="Employee email">
                  <input name="email" type="email" required autoComplete="off" />
                </Field>
                <Field
                  label="Initial password"
                  hint="At least 12 characters. Share through your approved secure channel."
                >
                  <input
                    name="password"
                    type="password"
                    minLength={12}
                    maxLength={128}
                    required
                    autoComplete="new-password"
                  />
                </Field>
                <Field label="Role">
                  <select name="role">
                    <option value="finance">Finance (records and reconciliation)</option>
                    <option value="approver">Approver (approve or return requests)</option>
                    <option value="admin">Administrator (all permissions)</option>
                  </select>
                </Field>
              </div>
              <p className="muted">
                Administrators can both record and approve payments. Separate finance and approver
                accounts restrict those duties; mandatory two-person approval is not enforced.
              </p>
              <SaveButton busy={accountSave.busy}>Create employee account</SaveButton>
            </form>
          </Panel>
          <Panel title="Explore with demo records">
            <form
              className="padded"
              onSubmit={(e) =>
                void demoSave.run(e, async () => {
                  const result = await api<{ imported: boolean }>('/demo', {});
                  await reload();
                  notify(
                    result.imported
                      ? 'Demo records added. Select Demo workspace in the sidebar.'
                      : 'Demo records already exist. Select Demo workspace in the sidebar.',
                  );
                })
              }
            >
              <p>
                Load fictional clients, suppliers, orders and payments into a separate demo dataset.
                Your live records are kept separate. This action does not send money.
              </p>
              <ErrorBox error={demoSave.error} />
              <SaveButton busy={demoSave.busy}>Load demo records</SaveButton>
            </form>
          </Panel>
        </>
      )}
      <Panel title="Using this workspace">
        <div className="padded guide">
          <p>
            <strong>Start with contacts and an order.</strong> Record quotations in their original
            currencies, then create each incoming or outgoing payment obligation. Use separate
            records for instalments.
          </p>
          <p>
            <strong>Follow the evidence.</strong> Request approval, record the external transfer,
            confirm receipt, then record when funds can be used. Use the bank or provider reference
            at each settlement step.
          </p>
          <p>
            <strong>Reconcile the amounts.</strong> Record fees and the effective FX rate.
            Differences remain visible; partial receipt leaves an outstanding balance.
          </p>
          <p>
            <strong>Interpret the metrics carefully.</strong> Unrecorded fees count as zero.
            Duration averages use only complete timestamp pairs. Reported business losses and fee
            estimates are not inserted as measured facts. IPO and L&gt;C remain undefined.
          </p>
        </div>
      </Panel>
    </>
  );
}
