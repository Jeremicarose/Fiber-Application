import { useEffect, useState } from 'react';
import { ArrowUpRight, LockKeyhole, ShieldCheck } from 'lucide-react';
import {
  CURRENCIES,
  FEE_LABELS,
  FEE_RESPONSIBILITIES,
  LABELS,
  METHODS,
  feeObservation,
  amountInput,
  type Currency,
  type FeeResponsibility,
  type Party,
  type Payment,
  type User,
} from '../shared/domain.js';
import { MoreDetails, ConflictReview } from './task-ui.js';
import { api } from './api.js';
import {
  Back,
  Badge,
  CurrencyOptions,
  Empty,
  ErrorBox,
  Field,
  Header,
  Panel,
  SaveButton,
  form,
  go,
  useSave,
  type Context,
} from './ui.js';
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
    placeholder="Not recorded"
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
  const [preferredCurrency, setPreferredCurrency] = useState<Currency | ''>(
    existing ? (existing.currency ?? '') : kind === 'client' ? 'KES' : 'USD',
  );
  // Previously recorded support is retained on edit. A new supplier's implicit
  // default is not treated as additional confirmed support after changing preference.
  const [supportedCurrencies, setSupportedCurrencies] = useState<Currency[]>(
    existing?.currencies || [],
  );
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
              currency: preferredCurrency,
              currencies:
                kind === 'supplier'
                  ? CURRENCIES.filter(
                      (c) => c === preferredCurrency || supportedCurrencies.includes(c),
                    )
                  : [preferredCurrency],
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
            <Field
              label="Preferred currency"
              hint={
                existing && !existing.currency
                  ? 'This record needs a currency review. Confirm the preferred currency before saving.'
                  : undefined
              }
            >
              <select
                name="currency"
                required
                value={preferredCurrency}
                onChange={(e) => setPreferredCurrency(e.target.value as Currency)}
              >
                <option value="" disabled>
                  Choose a preferred currency
                </option>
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
                The preferred currency is included automatically. Select any other currencies the
                supplier has confirmed it accepts.
              </p>
              <div className="checkbox-group">
                <strong>Supported currencies</strong>
                <div>
                  {CURRENCIES.map((c) => (
                    <label className="check" key={c}>
                      <input
                        type="checkbox"
                        name={`currency_${c}`}
                        checked={c === preferredCurrency || supportedCurrencies.includes(c)}
                        disabled={c === preferredCurrency}
                        onChange={(e) =>
                          setSupportedCurrencies((current) =>
                            e.target.checked
                              ? [...current, c]
                              : current.filter((value) => value !== c),
                          )
                        }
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
export { OrderEditor as OrderForm, PaymentComposer as PaymentForm } from './journeys.js';
export function ReconcileForm({
  payment: p,
  reload,
  notify,
  dataset,
}: Context & { payment: Payment }) {
  const save = useSave();
  const [version, setVersion] = useState(p.version);
  const [feeResponsibility, setFeeResponsibility] = useState<FeeResponsibility>(
    p.feeResponsibility || 'unconfirmed',
  );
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
              recipientFee: feeResponsibility === 'shared' ? values.recipientFee : '0',
              initiated: values.initiated || null,
              received: values.received || null,
              usable: values.usable || null,
              version,
              bankFee: values.bankFee || null,
              intermediaryFee: values.intermediaryFee || null,
              fxCost: values.fxCost || null,
              otherFee: values.otherFee || null,
              deductedFee: values.deductedFee || null,
            },
            'PUT',
          );
          await reload();
          notify('Reconciliation saved with an audit record.');
        });
      }}
    >
      <ErrorBox error={save.error} />
      {save.conflict && (
        <ConflictReview
          kind="payments"
          id={p.id}
          dataset={dataset}
          onUse={(v) => {
            setVersion(v);
            save.clearError();
          }}
        />
      )}
      <p className="muted">
        All fees are recorded in {p.currency}. Include only measured charges. FX costs are reported
        separately and are not subtracted again from the effective conversion rate. Leave an unknown
        fee blank; enter 0 only when you checked that no charge applied.
      </p>
      <MoreDetails
        title="Fee agreement: only needed when charges are deducted"
        open={p.deductedFeeMinor > 0}
      >
        <div className="form-grid">
          <Field
            label="Who agreed to bear deducted fees?"
            hint={
              p.direction === 'outgoing'
                ? 'Sender is Akeenah; recipient is the supplier.'
                : 'Sender is the client; recipient is Akeenah.'
            }
          >
            <select
              name="feeResponsibility"
              value={feeResponsibility}
              onChange={(e) => setFeeResponsibility(e.target.value as FeeResponsibility)}
            >
              {FEE_RESPONSIBILITIES.map((value) => (
                <option key={value} value={value}>
                  {FEE_LABELS[value]}
                </option>
              ))}
            </select>
          </Field>
          {feeResponsibility === 'shared' && (
            <Field
              label={`Recipient’s agreed share of deducted fees (${p.currency})`}
              hint="Enter an amount, not a percentage. The sender remains responsible for the rest."
            >
              <AmountInput
                name="recipientFee"
                value={amountInput(
                  p.feeResponsibility === 'shared' ? p.recipientFeeMinor : 0,
                  p.currency,
                )}
                required
              />
            </Field>
          )}
          <Field
            label="Fee agreement evidence"
            wide
            hint="Record the agreed terms, document or contact, and date. A bank deduction alone does not prove agreement."
          >
            <textarea
              name="feeAgreementNote"
              rows={2}
              defaultValue={p.feeAgreementNote || ''}
              required={feeResponsibility !== 'unconfirmed'}
              minLength={feeResponsibility !== 'unconfirmed' ? 10 : undefined}
              maxLength={4000}
            />
          </Field>
          <p className="field wide muted">
            {feeResponsibility === 'unconfirmed' || feeResponsibility === 'sender'
              ? 'Deducted fees do not reduce the obligation. If the recipient is owed 1,000 and receives 755, 245 remains outstanding.'
              : 'Only the recipient’s agreed share reduces the obligation. Record actual received funds separately.'}
          </p>
        </div>
      </MoreDetails>
      <div className="form-grid">
        {[
          { name: 'bankFee', label: 'Bank fees', value: feeObservation(p, 'bankFeeMinor') },
          {
            name: 'intermediaryFee',
            label: 'Intermediary fees',
            value: feeObservation(p, 'intermediaryFeeMinor'),
          },
          { name: 'fxCost', label: 'Recorded FX costs', value: feeObservation(p, 'fxCostMinor') },
          { name: 'otherFee', label: 'Other charges', value: feeObservation(p, 'otherFeeMinor') },
          {
            name: 'deductedFee',
            label: 'Charges deducted from principal',
            value: feeObservation(p, 'deductedFeeMinor'),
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
            <AmountInput name={f.name} value={amountInput(f.value, p.currency)} />
          </Field>
        ))}
      </div>
      <MoreDetails title="Correct recorded amounts or the exchange rate">
        <div className="form-grid">
          {' '}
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
        </div>
      </MoreDetails>
      <div className="form-grid">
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
                {p.id.startsWith('fiber') ? <LockKeyhole size={22} /> : <ShieldCheck size={22} />}
              </span>
              <div>
                <h3>{p.id.startsWith('fiber') ? 'Fiber Network' : 'Manual payment tracking'}</h3>
                <p>{p.reason}</p>
                <Badge value={p.id.startsWith('fiber') ? 'draft' : 'received'}>
                  {p.id.startsWith('fiber') ? 'Execution unavailable' : 'Recording enabled'}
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
            Differences remain visible; partial receipt leaves an outstanding balance. Leave unknown
            costs blank; confirm zero costs only from evidence.
          </p>
          <p>
            <strong>Interpret the metrics carefully.</strong> Unrecorded fees are shown as unknown;
            cost averages use only records with all cost categories reported. Duration averages use
            only complete timestamp pairs. Reported business losses and fee estimates are not
            inserted as measured facts. IPO and L&gt;C remain undefined.
          </p>
        </div>
      </Panel>
    </>
  );
}
