import { useEffect, useState } from 'react';
import {
  ACTION_LABELS,
  LABELS,
  METHODS,
  allowedActions,
  amountInput,
  nextPaymentAction,
  type Currency,
  type Order,
  type Payment,
  type Status,
} from '../shared/domain.js';
import { api } from './api.js';
import {
  Back,
  CurrencyOptions,
  Empty,
  ErrorBox,
  Field,
  Header,
  Money,
  SaveButton,
  form,
  go,
  useSave,
  type Context,
} from './ui.js';
import { ConflictReview, MoreDetails, SavedNotice } from './task-ui.js';
const localTime = (iso = new Date().toISOString()) => {
  const d = new Date(iso);
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
export const decimalPattern = '[0-9]+(\\.[0-9]{1,2})?';
export function OrderEditor({ data, id, dataset, reload, notify }: Context & { id?: string }) {
  const existing = data.orders.find((o) => o.id === id);
  const save = useSave();
  const [version, setVersion] = useState(existing?.version || 1);
  const [client, setClient] = useState(
    existing?.clientId || (data.parties.some((p) => p.kind === 'client') ? '' : 'new'),
  );
  const [supplier, setSupplier] = useState(
    existing?.supplierId || (data.parties.some((p) => p.kind === 'supplier') ? '' : 'new'),
  );
  const [clientCurrency, setClientCurrency] = useState<Currency>(existing?.clientCurrency || 'KES');
  const [supplierCurrency, setSupplierCurrency] = useState<Currency>(
    existing?.supplierCurrency || 'USD',
  );
  const [reference, setReference] = useState(existing?.reference || '');
  useEffect(() => {
    if (!id)
      api<{ reference: string }>(`/references/orders?dataset=${dataset}`)
        .then((r) => setReference(r.reference))
        .catch(() => {});
  }, [id, dataset]);
  if (id && !existing) return <Empty title="Order not found" />;
  function contact(
    kind: 'client' | 'supplier',
    selected: string,
    setSelected: (value: string) => void,
    currency: Currency,
    setCurrency: (value: Currency) => void,
  ) {
    return (
      <section className="contact-section">
        <Field label={kind === 'client' ? 'Client' : 'Supplier'}>
          <select
            name={`${kind}Id`}
            value={selected}
            required
            onChange={(e) => {
              setSelected(e.target.value);
              const p = data.parties.find((p) => p.id === e.target.value);
              if (p) setCurrency(p.currency);
            }}
          >
            <option value="">Choose an existing {kind}</option>
            {data.parties
              .filter((p) => p.kind === kind)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.country}
                </option>
              ))}
            <option value="new">+ Add a new {kind} here</option>
          </select>
        </Field>
        {selected === 'new' && (
          <div className="inline-contact">
            <Field label={`${kind === 'client' ? 'Client' : 'Supplier'} company name`}>
              <input
                name={`new${kind === 'client' ? 'Client' : 'Supplier'}.name`}
                required
                maxLength={200}
              />
            </Field>
            <Field label={`${kind === 'client' ? 'Client' : 'Supplier'} country`}>
              <input
                name={`new${kind === 'client' ? 'Client' : 'Supplier'}.country`}
                required
                maxLength={200}
              />
            </Field>
            {kind === 'supplier' && (
              <Field label="Supplier’s accepted payment method">
                <select name="newSupplier.method" required defaultValue="">
                  <option value="">Choose a confirmed method</option>
                  {METHODS.map((m) => (
                    <option value={m} key={m}>
                      {LABELS[m]}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
        )}
        <Field
          label={`${kind === 'client' ? 'Client' : 'Supplier'} currency`}
          hint={
            selected === 'new'
              ? 'Also saved as this company’s preferred currency.'
              : 'Reused from the contact; change if the quotation uses another supported currency.'
          }
        >
          <select
            name={`${kind}Currency`}
            value={currency}
            onChange={(e) => setCurrency(e.target.value as Currency)}
          >
            <CurrencyOptions />
          </select>
        </Field>
        <Field
          label={`${kind === 'client' ? 'Client' : 'Supplier'} quotation (${currency})`}
          hint="Leave blank until quoted. A quotation does not create a debt."
        >
          <input
            name={`${kind}Quote`}
            inputMode="decimal"
            pattern={decimalPattern}
            defaultValue={
              existing &&
              (kind === 'client' ? existing.clientQuoteKnown : existing.supplierQuoteKnown)
                ? amountInput(
                    kind === 'client' ? existing.clientQuoteMinor : existing.supplierQuoteMinor,
                    currency,
                  )
                : ''
            }
            placeholder="Not yet quoted"
          />
        </Field>
      </section>
    );
  }
  return (
    <>
      <Back href={id ? `#orders/${id}` : '#orders'}>Orders</Back>
      <Header
        title={id ? 'Update order' : 'Create an order'}
        subtitle="Choose the companies, or add them here. Save quotations without creating a payment obligation."
      />
      <form
        className="record-form"
        onSubmit={(e) => {
          const v = form(e);
          void save.run(e, async () => {
            const newContact = (kind: 'Client' | 'Supplier', currency: Currency) => ({
              name: v[`new${kind}.name`],
              country: v[`new${kind}.country`],
              currency,
              ...(kind === 'Supplier' ? { method: v['newSupplier.method'] } : {}),
            });
            const payload = {
              reference: reference || undefined,
              description: v.description,
              clientId: client === 'new' ? undefined : client,
              supplierId: supplier === 'new' ? undefined : supplier,
              ...(client === 'new' ? { newClient: newContact('Client', clientCurrency) } : {}),
              ...(supplier === 'new'
                ? { newSupplier: newContact('Supplier', supplierCurrency) }
                : {}),
              clientCurrency,
              supplierCurrency,
              clientQuote: v.clientQuote || null,
              supplierQuote: v.supplierQuote || null,
              expectedDate: v.expectedDate || '',
              stage: v.stage,
              notes: v.notes || '',
              dataset,
              ...(id ? { version } : {}),
            };
            const result = await api<Order>(
              id ? `/orders/${id}` : '/orders',
              payload,
              id ? 'PUT' : 'POST',
            );
            await reload();
            notify('Order saved. Prepare a payment only when the amount is agreed and owed.');
            go(`orders/${result.id}`);
          });
        }}
      >
        <ErrorBox error={save.error} />
        {save.conflict && id && (
          <ConflictReview
            kind="orders"
            id={id}
            dataset={dataset}
            onUse={(v) => {
              setVersion(v);
              save.clearError();
            }}
          />
        )}
        <fieldset>
          <legend>What is being ordered?</legend>
          <Field label="Order description">
            <input
              name="description"
              required
              maxLength={200}
              defaultValue={existing?.description}
              placeholder="Equipment or service required"
            />
          </Field>
          <div className="form-grid contact-columns">
            {contact('client', client, setClient, clientCurrency, setClientCurrency)}
            {contact('supplier', supplier, setSupplier, supplierCurrency, setSupplierCurrency)}
          </div>
        </fieldset>
        <MoreDetails title="More details: reference, stage and dates">
          <div className="form-grid">
            <Field
              label="Order reference"
              hint="Suggested automatically. You can use your own reference."
            >
              <input
                name="reference"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                maxLength={200}
              />
            </Field>
            <Field label="Current stage">
              <select name="stage" defaultValue={existing?.stage || data.stages[0]}>
                {data.stages.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field label="Expected payment date, if known">
              <input type="date" name="expectedDate" defaultValue={existing?.expectedDate} />
            </Field>
            <Field label="Notes" wide>
              <textarea name="notes" maxLength={4000} defaultValue={existing?.notes} />
            </Field>
          </div>
        </MoreDetails>
        <div className="form-actions">
          <a className="button" href={id ? `#orders/${id}` : '#orders'}>
            Cancel
          </a>
          <SaveButton busy={save.busy}>{id ? 'Save changes' : 'Create order'}</SaveButton>
        </div>
      </form>
    </>
  );
}
interface Preparation {
  orderId: string;
  orderVersion: number;
  partyId: string;
  partyName: string;
  currency: Currency;
  dueDate: string;
  reference: string;
  suggestedAmount: string;
  quoted: number | null;
  allocated: number;
  outstanding: number;
  unallocated: number | null;
  methods: string[];
  existingPayments: Payment[];
}
export function PaymentComposer({
  data,
  dataset,
  reload,
  notify,
  orderId: initialOrder,
  direction: initialDirection,
  embedded = false,
  onClose,
  openPayment: contextOpen,
}: Context & {
  orderId?: string;
  direction?: Payment['direction'];
  embedded?: boolean;
  onClose?: () => void;
}) {
  const params = new URLSearchParams(location.hash.split('?')[1]);
  const [orderId, setOrderId] = useState(initialOrder || params.get('order') || '');
  const [direction, setDirection] = useState<Payment['direction']>(
    initialDirection || (params.get('direction') === 'outgoing' ? 'outgoing' : 'incoming'),
  );
  const [prep, setPrep] = useState<Preparation | null>(null);
  const [loadError, setLoadError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [settlement, setSettlement] = useState<Currency>('USD');
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState('');
  const [reference, setReference] = useState('');
  const [requestedAt] = useState(localTime());
  const save = useSave();
  useEffect(() => {
    let active = true;
    setPrep(null);
    setLoadError('');
    if (orderId)
      api<Preparation>(`/orders/${orderId}/preparation?dataset=${dataset}&direction=${direction}`)
        .then((p) => {
          if (active) {
            setPrep(p);
            setSettlement(p.currency);
            setAmount(p.suggestedAmount);
            setDue(p.dueDate);
            setReference(p.reference);
          }
        })
        .catch((e) => {
          if (active) setLoadError(e.message);
        });
    return () => {
      active = false;
    };
  }, [orderId, direction, dataset, refresh]);
  if (!data.orders.length)
    return (
      <Empty
        title="Start with an order"
        action={
          <a href="#orders/new" className="button primary">
            Create order
          </a>
        }
      >
        You can add the client and supplier on the same form.
      </Empty>
    );
  return (
    <section className={embedded ? 'embedded-composer' : ''}>
      {!embedded && (
        <>
          <Back href={orderId ? `#orders/${orderId}` : '#orders'}>Order</Back>
          <Header
            title="Prepare a payment"
            subtitle="Review the known details, confirm the amount owed, and send it for approval."
          />
        </>
      )}
      <form
        className="record-form"
        onSubmit={(e) => {
          const v = form(e);
          const draft = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'draft';
          void save.run(e, async () => {
            if (!prep) throw new Error('Select an order first.');
            const result = await api<Payment>('/payments', {
              reference,
              orderId,
              direction,
              currency: prep.currency,
              settlementCurrency: settlement,
              method: v.method,
              expected: amount,
              dueDate: due,
              requestedAt: new Date(String(v.requestedAt)).toISOString(),
              notes: v.notes || '',
              fxRate: settlement === prep.currency ? '1' : v.fxRate,
              dataset,
              confirmObligation: v.confirmObligation === 'on',
              confirmAdditional: v.confirmAdditional === 'on',
              submitForApproval: !draft,
              orderVersion: prep.orderVersion,
            });
            await reload();
            notify(
              draft
                ? 'Draft saved. Request approval from the payment page.'
                : 'Payment prepared. An approver can now review it. No funds sent.',
            );
            if (contextOpen) contextOpen(result.id);
            else go(`payments/${result.id}`);
          });
        }}
      >
        <ErrorBox error={loadError || save.error} />
        {save.conflict && (
          <p className="notice">
            The order or reference changed. Your entries remain visible.{' '}
            <button
              className="button"
              type="button"
              onClick={() => {
                setRefresh((n) => n + 1);
                save.clearError();
              }}
            >
              Reload order suggestions
            </button>
          </p>
        )}
        {!embedded && (
          <div className="form-grid">
            <Field label="Order">
              <select value={orderId} onChange={(e) => setOrderId(e.target.value)} required>
                <option value="">Choose order</option>
                {data.orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.reference} · {o.description}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Payment direction">
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as Payment['direction'])}
              >
                <option value="incoming">Client payment to Akeenah</option>
                <option value="outgoing">Akeenah payment to supplier</option>
              </select>
            </Field>
          </div>
        )}
        {prep ? (
          <>
            <div className="known-context">
              <strong>
                {direction === 'incoming' ? 'From' : 'To'} {prep.partyName}
              </strong>
              <span>
                {data.orders.find((o) => o.id === orderId)?.reference} · {prep.currency} ·{' '}
                {reference}
              </span>
              <p>
                Quotation: <Money value={prep.quoted} currency={prep.currency} />. Already
                allocated: <Money value={prep.allocated} currency={prep.currency} />. Still owed on
                existing payments: <Money value={prep.outstanding} currency={prep.currency} />.
              </p>
              {prep.existingPayments
                .filter((p) => p.status !== 'cancelled')
                .map((p) => (
                  <a key={p.id} href={`#payments/${p.id}`}>
                    {p.reference} · {LABELS[p.status]}{' '}
                  </a>
                ))}
            </div>
            <div className="form-grid">
              <Field
                label={`Amount owed (${prep.currency})`}
                hint={
                  prep.suggestedAmount
                    ? 'Suggested from the quote amount not yet assigned to a payment. Confirm the agreement and edit for an instalment.'
                    : 'No remaining quote amount is known. Enter only an agreed obligation.'
                }
              >
                <input
                  name="expected"
                  inputMode="decimal"
                  pattern={decimalPattern}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </Field>
              <Field label="Payment due">
                <input
                  name="dueDate"
                  type="date"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                  required
                />
              </Field>
              <Field
                label="Payment method"
                hint="Reused from the supplier’s accepted methods for outgoing payments."
              >
                <select name="method">
                  {prep.methods.map((m) => (
                    <option key={m} value={m}>
                      {LABELS[m]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {prep.existingPayments.some(
              (p) =>
                p.status !== 'cancelled' &&
                amountInput(p.expectedMinor, p.currency) ===
                  Number(amount).toFixed(p.currency === 'JPY' ? 0 : 2) &&
                p.dueDate === due,
            ) && (
              <Field label="Possible duplicate obligation">
                <span className="check">
                  <input name="confirmAdditional" type="checkbox" required />I checked the existing
                  payments above. This is a separate agreed obligation.
                </span>
              </Field>
            )}
            <Field label="Confirm the obligation">
              <span className="check">
                <input name="confirmObligation" type="checkbox" required />
                <span>
                  I checked the agreement: this amount is owed. A quotation alone is not
                  confirmation.
                </span>
              </span>
            </Field>
            <MoreDetails title="More details: reference, receipt currency and notes">
              <div className="form-grid">
                <Field label="Payment reference">
                  <input
                    name="reference"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    required
                    maxLength={200}
                  />
                </Field>
                <Field label="Requested on (your local time)">
                  <input
                    name="requestedAt"
                    type="datetime-local"
                    defaultValue={requestedAt}
                    required
                  />
                </Field>
                <Field label="Currency the recipient will receive">
                  <select
                    name="settlementCurrency"
                    value={settlement}
                    onChange={(e) => setSettlement(e.target.value as Currency)}
                  >
                    <CurrencyOptions />
                  </select>
                </Field>
                {settlement !== prep.currency && (
                  <Field
                    label={`Agreed rate: 1 ${prep.currency} in ${settlement}`}
                    hint="Enter a known rate. No rate is estimated or supplied by this app."
                  >
                    <input
                      key={settlement}
                      name="fxRate"
                      required
                      inputMode="decimal"
                      pattern="[0-9]+(\.[0-9]{1,8})?"
                      placeholder="Enter the agreed rate"
                    />
                  </Field>
                )}
                <Field label="Notes for the approver" wide>
                  <textarea name="notes" maxLength={4000} />
                </Field>
              </div>
            </MoreDetails>
            <p className="muted">
              This records an obligation and requests internal approval. It sends no money.
            </p>
            <div className="form-actions">
              {onClose && (
                <button className="button" type="button" onClick={onClose}>
                  Close form
                </button>
              )}
              <button className="button" value="draft" type="submit" disabled={save.busy}>
                Save draft
              </button>
              <SaveButton busy={save.busy}>Prepare and request approval</SaveButton>
            </div>
          </>
        ) : orderId && !loadError ? (
          <p role="status">Loading order details…</p>
        ) : null}
      </form>
    </section>
  );
}
export function PaymentActions(context: Context & { payment: Payment }) {
  const { payment: p, user, reload, notify, dataset } = context;
  const next = nextPaymentAction(p, user.role);
  const isFiber = p.method === 'fiber_testnet';
  const choices = allowedActions(p, user.role).filter(
    (s) => !isFiber || !['initiated', 'processing', 'failed'].includes(s),
  );
  const [status, setStatus] = useState<Status | undefined>(
    next.status && choices.includes(next.status) ? next.status : undefined,
  );
  const [version, setVersion] = useState(p.version);
  // Keep the stale-write token aligned with the saved record after a refresh (for example after a
  // Fiber execution increments the version twice for prepare + verify).
  useEffect(() => setVersion(p.version), [p.version]);
  const [success, setSuccess] = useState('');
  const save = useSave();
  const [review, setReview] = useState(
    p.outcomeUncertain || (p.status === 'failed' && !p.failureVerified),
  );
  const [reviewOutcome, setReviewOutcome] = useState('uncertain');
  const afterSaving: Record<Status, string> = {
    draft: 'The request goes back to finance for review.',
    awaiting_approval: 'An approver will find this in Today. No money is sent.',
    approved:
      'Finance can record the transfer after using the bank or provider. Approval sends no money.',
    initiated: 'The amount stays outstanding until receipt is confirmed.',
    processing: 'The payment stays open while you wait for recipient confirmation.',
    received: 'Flow calculates any unpaid amount. Usable funds are confirmed separately.',
    available: 'Usable funds are recorded. Any unpaid remainder stays visible.',
    failed:
      'The obligation stays visible. Verify the original result before preparing a replacement.',
    cancelled: 'This record closes. This does not cancel a transfer at the bank.',
  };
  const needsAmount = status && ['initiated', 'received', 'available'].includes(status);
  const currency = status === 'initiated' ? p.currency : p.settlementCurrency;
  const defaultAmount =
    status === 'initiated'
      ? amountInput(p.expectedMinor, p.currency)
      : status === 'available'
        ? amountInput(p.receivedMinor, p.settlementCurrency)
        : '';
  const hasReview =
    !isFiber &&
    user.role !== 'approver' &&
    ['approved', 'initiated', 'processing', 'failed'].includes(p.status);
  const replace =
    p.status === 'failed' && p.failureVerified && !p.outcomeUncertain && user.role !== 'approver';
  const canFiber = isFiber && p.direction === 'outgoing' && user.role !== 'approver';
  const [fiberCapability, setFiberCapability] = useState<{
    execute: boolean;
    trackNetworkStatus: boolean;
    reason: string;
  } | null>(null);
  useEffect(() => {
    let active = true;
    if (isFiber)
      api<Array<{ id: string; execute: boolean; trackNetworkStatus: boolean; reason: string }>>(
        '/providers',
      )
        .then((providers) => {
          if (active)
            setFiberCapability(
              providers.find((provider) => provider.id === 'fiber_testnet') || null,
            );
        })
        .catch(() => {
          if (active) setFiberCapability(null);
        });
    return () => {
      active = false;
    };
  }, [isFiber]);
  return (
    <section className="next-step" id={`next-step-${p.id}`}>
      <h2>{isFiber && !status ? 'Review the test-network payment' : next.label}</h2>
      <p>
        {isFiber && !status
          ? 'Network confirmation and usable business funds are separate. Review the available evidence.'
          : next.detail}
      </p>
      {success && <SavedNotice>{success}</SavedNotice>}
      {canFiber && (
        <MoreDetails title="Test-network payment details">
          <p>SUSD test asset only. This does not settle a USD bank obligation.</p>
          <p>
            {fiberCapability?.reason ||
              'Network availability has not been verified. No execution action is available.'}
          </p>
          {p.fiberPaymentHash && (
            <p>
              Recorded network result: {p.fiberSenderStatus || 'Unknown'} at the sender;{' '}
              {p.fiberRecipientStatus || 'Unknown'} at the recipient.
            </p>
          )}
          {fiberCapability?.execute &&
            p.status === 'approved' &&
            !['succeeded', 'pending', 'uncertain'].includes(p.fiberExecutionState) && (
              <form
                onSubmit={(e) =>
                  void save.run(e, async () => {
                    await api(`/payments/${p.id}/fiber/execute`, { version });
                    await reload();
                    notify('Network result recorded. Review the recipient evidence.');
                  })
                }
              >
                <label className="check">
                  <input type="checkbox" required />I authorize this test-asset transfer.
                </label>
                <SaveButton busy={save.busy}>Send approved test assets</SaveButton>
              </form>
            )}
          {p.fiberPaymentHash && fiberCapability?.trackNetworkStatus && (
            <form
              onSubmit={(e) =>
                void save.run(e, async () => {
                  await api(`/payments/${p.id}/fiber/refresh`, { version });
                  await reload();
                  notify('Network status checked.');
                })
              }
            >
              <SaveButton busy={save.busy}>Check existing network result</SaveButton>
            </form>
          )}
          {p.fiberExecutionState === 'uncertain' && (
            <p>Outcome uncertain. Check the existing payment; do not send another attempt.</p>
          )}
        </MoreDetails>
      )}
      <ErrorBox error={save.error} />
      {save.conflict && (
        <ConflictReview
          kind="payments"
          id={p.id}
          dataset={dataset}
          onUse={(v) => {
            setVersion(v);
            save.clearError();
            // A Fiber attempt can finish on the server while this tab still holds the old record.
            // Reload so a pending or uncertain result replaces the retry action.
            void reload();
          }}
        />
      )}
      {status && choices.length > 0 && !review && (
        <form
          onSubmit={(e) => {
            const v = form(e);
            void save.run(e, async () => {
              const result = await api<Payment>(`/payments/${p.id}/transition`, {
                status,
                version,
                confirmed: needsAmount || status === 'failed' ? v.confirmed === 'on' : true,
                ...(v.occurredAt
                  ? { occurredAt: new Date(String(v.occurredAt)).toISOString() }
                  : {}),
                transactionRef: v.transactionRef || p.transactionRef,
                note: v.note || '',
                ...(needsAmount ? { amount: v.amount } : {}),
              });
              await reload();
              const message = `${LABELS[result.status]} saved. ${nextPaymentAction(result, user.role).detail}`;
              setSuccess(message);
              notify(message);
            });
          }}
        >
          {needsAmount && (
            <div className="form-grid">
              <Field
                label={
                  status === 'initiated'
                    ? `Amount sent (${currency})`
                    : status === 'received'
                      ? `Amount received (${currency})`
                      : `Amount usable (${currency})`
                }
                hint={
                  status === 'received'
                    ? 'Enter the amount confirmed by the recipient or bank. It is not inferred from sending.'
                    : 'Suggested from the recorded amount; check and edit before confirming.'
                }
              >
                <input
                  key={status}
                  name="amount"
                  defaultValue={defaultAmount}
                  required
                  inputMode="decimal"
                  pattern={decimalPattern}
                />
              </Field>
              {status === 'initiated' || !p.transactionRef ? (
                <Field label="Bank or provider reference">
                  <input
                    name="transactionRef"
                    defaultValue={p.transactionRef}
                    required
                    maxLength={200}
                  />
                </Field>
              ) : (
                <p className="known-context">
                  Using recorded reference <strong>{p.transactionRef}</strong>
                </p>
              )}
            </div>
          )}
          {status === 'approved' && p.notes && (
            <p className="approval-summary">
              <strong>Supporting note</strong>
              {p.notes}
            </p>
          )}
          {(needsAmount || status === 'failed') && (
            <Field label="Confirm evidence">
              <span className="check">
                <input name="confirmed" type="checkbox" required />
                <span>
                  {status === 'initiated'
                    ? 'I checked that this transfer was made outside Akeenah Flow.'
                    : status === 'received'
                      ? 'I checked evidence of this amount arriving.'
                      : status === 'available'
                        ? 'I checked that the recipient can use this amount.'
                        : 'The provider confirmed failure and no payment to the recipient.'}
                </span>
              </span>
            </Field>
          )}
          <MoreDetails title="Change time, reference or action">
            <div className="form-grid">
              <Field label="Action">
                <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
                  {choices.map((s) => (
                    <option value={s} key={s}>
                      {ACTION_LABELS[s]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                label="When it happened (your local time)"
                hint="Leave blank to record the current time."
              >
                <input name="occurredAt" type="datetime-local" />
              </Field>
              {p.transactionRef && status !== 'initiated' && (
                <Field label="Different supporting reference, if needed">
                  <input name="transactionRef" defaultValue={p.transactionRef} maxLength={200} />
                </Field>
              )}
              <Field label={status === 'failed' ? 'Failure evidence' : 'Supporting note'} wide>
                <textarea
                  name="note"
                  required={status === 'failed'}
                  minLength={status === 'failed' ? 5 : undefined}
                  maxLength={4000}
                />
              </Field>
            </div>
          </MoreDetails>
          <p className="muted">
            Event time defaults to now. Change it under More details for an earlier event.
          </p>
          <div className="action-outcome">
            <span>After saving</span>
            <p>{afterSaving[status]}</p>
          </div>
          <SaveButton busy={save.busy}>{ACTION_LABELS[status]}</SaveButton>
        </form>
      )}
      {!status &&
        !hasReview &&
        user.role !== 'approver' &&
        p.status !== 'cancelled' &&
        (context.openReconciliation ? (
          <button className="button" onClick={context.openReconciliation}>
            Review amounts and costs
          </button>
        ) : (
          <a className="button" href={`#payments/${p.id}?action=reconcile`}>
            Review amounts and costs
          </a>
        ))}
      {hasReview && (
        <>
          <button type="button" className="text-button" onClick={() => setReview((v) => !v)}>
            {review
              ? 'Close result check'
              : 'Result uncertain or payment failed? Check the original transfer'}
          </button>
          {review && (
            <form
              onSubmit={(e) => {
                const v = form(e);
                void save.run(e, async () => {
                  await api(`/payments/${p.id}/review`, {
                    version,
                    outcome: reviewOutcome,
                    confirmed: v.confirmed === 'on',
                    note: v.note,
                  });
                  await reload();
                  notify('External result recorded. No payment was sent or retried.');
                });
              }}
            >
              <Field label="What has been established?">
                <select value={reviewOutcome} onChange={(e) => setReviewOutcome(e.target.value)}>
                  <option value="uncertain">Result is uncertain; needs checking</option>
                  <option value="still_processing">Provider says it is still processing</option>
                  <option value="not_sent">Provider confirms it failed without paying</option>
                </select>
              </Field>
              <Field label="Evidence or reason for checking">
                <textarea name="note" required minLength={5} maxLength={4000} />
              </Field>
              <Field label="Confirm this report">
                <span className="check">
                  <input name="confirmed" type="checkbox" required />I checked the available
                  information. This is my recorded report.
                </span>
              </Field>
              <SaveButton busy={save.busy}>Save result check</SaveButton>
            </form>
          )}
        </>
      )}
      {replace && (
        <MoreDetails title="Prepare a replacement after verified failure" open={replace}>
          <form
            onSubmit={(e) => {
              const v = form(e);
              void save.run(e, async () => {
                const replacement = await api<Payment>(`/payments/${p.id}/replacement`, {
                  version,
                  confirmed: v.confirmed === 'on',
                  note: v.note,
                });
                await reload();
                notify('Replacement prepared for a new approval. No money sent.');
                if (context.openPayment) context.openPayment(replacement.id);
                else go(`payments/${replacement.id}`);
              });
            }}
          >
            <p>
              The original obligation moves to a new record, so it is not counted twice. Original
              costs and history are retained.
            </p>
            <Field label="Reason for replacement">
              <textarea name="note" required minLength={5} maxLength={4000} />
            </Field>
            <label className="check">
              <input type="checkbox" name="confirmed" required />
              The original did not pay. Prepare the same obligation for fresh approval.
            </label>
            <SaveButton busy={save.busy}>Prepare replacement for approval</SaveButton>
          </form>
        </MoreDetails>
      )}
      {p.reviewNote && <p className="muted">Latest employee report: {p.reviewNote}</p>}
    </section>
  );
}
