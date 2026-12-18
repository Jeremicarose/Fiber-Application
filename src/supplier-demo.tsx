import { useEffect, useState } from 'react';
import { ArrowLeftRight, FlaskConical } from 'lucide-react';
import {
  COST_STEPS,
  DEMO_OBLIGATION,
  compareRoutes,
  estimateInput,
  type Comparison,
  type ComparisonSnapshot,
  type Estimate,
  type RouteEstimate,
  type RouteName,
} from '../shared/comparison.js';
import { money } from '../shared/domain.js';
import { api } from './api.js';
import { Badge, ErrorBox, Field, Header, Panel, type Context } from './ui.js';

const endpoint = '/demo/supplier-comparison';
const usd = (value: number | null) => (value === null ? 'Unknown' : money(value, 'USD'));
type DraftEstimate = { amount: string; note: string };
type DraftRoute = {
  costs: Record<(typeof COST_STEPS)[number]['id'], DraftEstimate>;
  hoursToUsable: DraftEstimate;
  usableUSD: DraftEstimate;
  receiptReference: string;
};
const asDraft = (route: RouteEstimate): DraftRoute => ({
  costs: Object.fromEntries(
    COST_STEPS.map(({ id }) => [
      id,
      { amount: estimateInput(route.costs[id]), note: route.costs[id].note },
    ]),
  ) as DraftRoute['costs'],
  hoursToUsable: {
    amount: estimateInput(route.hoursToUsable, false),
    note: route.hoursToUsable.note,
  },
  usableUSD: { amount: estimateInput(route.usableUSD), note: route.usableUSD.note },
  receiptReference: route.receiptReference,
});
const serialize = (route: DraftRoute) => {
  const entry = (v: DraftEstimate) => ({
    amount: v.amount.trim() === '' ? null : v.amount.trim(),
    note: v.note,
  });
  return {
    costs: Object.fromEntries(COST_STEPS.map(({ id }) => [id, entry(route.costs[id])])),
    hoursToUsable: entry(route.hoursToUsable),
    usableUSD: entry(route.usableUSD),
    receiptReference: route.receiptReference,
  };
};
function EstimateFields({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: DraftEstimate;
  onChange: (next: DraftEstimate) => void;
}) {
  return (
    <div className="demo-estimate-fields">
      <Field label={label} hint={hint}>
        <input
          inputMode="decimal"
          value={value.amount}
          placeholder="Unknown"
          pattern="[0-9]+(\.[0-9]{1,2})?"
          maxLength={12}
          onChange={(e) => onChange({ ...value, amount: e.target.value })}
        />
      </Field>
      <Field
        label={`Basis for ${label.toLowerCase()}`}
        hint="Explain each entered value, including zero. These remain assumptions."
      >
        <input
          value={value.note}
          maxLength={1500}
          required={value.amount.trim() !== ''}
          minLength={value.amount.trim() !== '' ? 10 : undefined}
          onChange={(e) => onChange({ ...value, note: e.target.value })}
        />
      </Field>
    </div>
  );
}
function RouteEditor({
  title,
  route,
  onChange,
}: {
  title: string;
  route: DraftRoute;
  onChange: (next: DraftRoute) => void;
}) {
  return (
    <details className="more-details demo-route-editor">
      <summary>Edit {title.toLowerCase()} assumptions</summary>
      <div className="more-content">
        <p>
          Enter costs in USD for this example. Leave a cost blank if it is unknown. Funding
          principal is not a fee. If a quote already includes an FX spread, do not add it again.
        </p>
        {COST_STEPS.map(({ id, label, hint }) => (
          <EstimateFields
            key={id}
            label={`${label} (USD)`}
            hint={hint}
            value={route.costs[id]}
            onChange={(next) => onChange({ ...route, costs: { ...route.costs, [id]: next } })}
          />
        ))}
        <EstimateFields
          label="Hours from approval to usable funds"
          hint="Whole journey, including acquisition, conversion and withdrawal. Not just the network transfer."
          value={route.hoursToUsable}
          onChange={(next) => onChange({ ...route, hoursToUsable: next })}
        />
        <details className="more-details">
          <summary>Optional simulated supplier confirmation</summary>
          <div className="more-content">
            <p>
              This is a fictional business observation. A testnet payment cannot create usable USD
              or complete this obligation.
            </p>
            <EstimateFields
              label="Simulated usable amount (USD)"
              hint="This does not change any live payment or independently prove receipt."
              value={route.usableUSD}
              onChange={(next) => onChange({ ...route, usableUSD: next })}
            />
            <Field label="Fictional receipt reference">
              <input
                value={route.receiptReference}
                maxLength={200}
                minLength={5}
                required={route.usableUSD.amount !== ''}
                onChange={(e) => onChange({ ...route, receiptReference: e.target.value })}
                placeholder="e.g. SIMULATED-BANK-001"
              />
            </Field>
          </div>
        </details>
      </div>
    </details>
  );
}
function ValueBasis({ value, hours = false }: { value: Estimate; hours?: boolean }) {
  return (
    <>
      <strong>
        {value.value === null ? 'Unknown' : hours ? `${value.value} hours` : usd(value.value)}
      </strong>
      <small>
        {value.value === null ? 'No estimate entered' : 'Assumption, not measured'}
        {value.note ? ` · ${value.note}` : ''}
      </small>
    </>
  );
}
function DemoEditor({
  initial,
  onSaved,
  notify,
}: {
  initial: Comparison;
  onSaved: (saved: Comparison) => void;
  notify: (message: string) => void;
}) {
  const [routes, setRoutes] = useState({
    bank: asDraft(initial.bank),
    fiber: asDraft(initial.fiber),
  });
  const [needs, setNeeds] = useState(initial.supplierNeeds);
  const [assumption, setAssumption] = useState(initial.supplierAssumption);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  return (
    <form
      className="panel padded"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setError('');
        try {
          const saved = await api<Comparison>(
            endpoint,
            {
              version: initial.version,
              bank: serialize(routes.bank),
              fiber: serialize(routes.fiber),
              supplierNeeds: needs,
              supplierAssumption: assumption,
            },
            'PUT',
          );
          onSaved(saved);
          notify('Demo assumptions saved. No payment was sent.');
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Change the assumptions</h2>
      <p>
        The example starts with USD funds and a USD 9,800 supplier obligation. Compare both routes
        to the same usable outcome. These estimates are not business evidence.
      </p>
      <ErrorBox error={error} />
      <fieldset disabled={busy} className="demo-fieldset">
        <div className="form-grid">
          <Field label="What must the supplier end up with?">
            <select
              value={needs}
              onChange={(e) => setNeeds(e.target.value as Comparison['supplierNeeds'])}
            >
              <option value="bank_usd">USD in its bank account</option>
              <option value="digital_asset">
                A digital asset it can use directly (assumption)
              </option>
            </select>
          </Field>
          <Field
            label="Supplier acceptance and usability assumption"
            hint="No supplier has confirmed this. Include any assumed conversion or withdrawal service."
          >
            <textarea
              rows={2}
              minLength={10}
              maxLength={1500}
              value={assumption}
              onChange={(e) => setAssumption(e.target.value)}
              required
            />
          </Field>
        </div>
        {(['bank', 'fiber'] as RouteName[]).map((name) => (
          <RouteEditor
            key={name}
            title={name === 'bank' ? 'Bank' : 'Fiber'}
            route={routes[name]}
            onChange={(next) => setRoutes({ ...routes, [name]: next })}
          />
        ))}
        <button type="submit" className="button primary">
          {busy ? 'Saving…' : 'Save comparison'}
        </button>
      </fieldset>
      {error.includes('Another employee') && (
        <p>
          Your edits are kept. Reload the page only after noting your changes; stale data has not
          overwritten the saved comparison.
        </p>
      )}
    </form>
  );
}
export function SupplierDemo({ dataset, user, notify }: Context) {
  const [snapshot, setSnapshot] = useState<ComparisonSnapshot | null>(null);
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [paymentHash, setPaymentHash] = useState('');
  useEffect(() => {
    let active = true;
    setSnapshot(null);
    setError('');
    if (dataset === 'demo')
      api<ComparisonSnapshot>(endpoint)
        .then((data) => {
          if (active) setSnapshot(data);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [dataset]);
  const editable = user.role === 'admin' || user.role === 'finance';
  if (dataset !== 'demo')
    return (
      <>
        <Header title="Supplier payment demo" />
        <div className="notice">
          <FlaskConical size={20} />
          <span>
            Choose <strong>Demo records</strong> in the workspace selector to open this fictional
            comparison. Live records are separate.
          </span>
        </div>
      </>
    );
  const comparison = snapshot?.comparison;
  const results = comparison ? compareRoutes(comparison) : null;
  return (
    <>
      <Header
        title="One supplier. Two payment routes."
        subtitle="Fictional international supplier · USD 9,800 obligation · no live funds moved"
      />
      <div className="notice">
        <FlaskConical size={20} />
        <span>
          <strong>Simulation, not proof of savings.</strong> Bank figures and route assumptions are
          fictional. Testnet evidence, if obtained, proves only a testnet transfer.
        </span>
      </div>
      <ErrorBox error={error} />
      {!snapshot && !error && <p role="status">Loading saved comparison…</p>}
      {snapshot && !comparison && (
        <section className="panel padded">
          <h2>Start with the example</h2>
          <p>
            Load one fictional supplier obligation. The bank example uses USD 245 in estimated
            charges and 48 hours to usable funds. Fiber costs start unknown.
          </p>
          <button
            type="button"
            className="button primary"
            disabled={!editable || busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                await api(endpoint, {});
                setSnapshot(await api<ComparisonSnapshot>(endpoint));
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? 'Loading…' : 'Load fictional example'}
          </button>
          {!editable && <p>Finance or an administrator can create the example.</p>}
        </section>
      )}
      {comparison && results && (
        <>
          <div className="metric-grid demo-summary">
            <div>
              <span>Supplier obligation</span>
              <strong>{usd(DEMO_OBLIGATION)}</strong>
              <small>One fictional obligation, not two payments</small>
            </div>
            <div>
              <span>Supplier needs</span>
              <strong>
                {comparison.supplierNeeds === 'bank_usd'
                  ? 'Usable bank USD'
                  : 'Usable digital asset'}
              </strong>
              <small>Acceptance remains an assumption</small>
            </div>
          </div>
          <Panel title="Complete cost comparison">
            <div
              className="table-wrap"
              role="region"
              aria-label="Bank versus Fiber estimated costs"
              tabIndex={0}
            >
              <table>
                <thead>
                  <tr>
                    <th>Cost for this payment</th>
                    <th>Bank route</th>
                    <th>Fiber route</th>
                  </tr>
                </thead>
                <tbody>
                  {COST_STEPS.map((step) => (
                    <tr key={step.id}>
                      <td>
                        <b>{step.label}</b>
                        <small>{step.hint}</small>
                      </td>
                      <td>
                        <ValueBasis value={comparison.bank.costs[step.id]} />
                      </td>
                      <td>
                        <ValueBasis value={comparison.fiber.costs[step.id]} />
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <th>Total route cost</th>
                    <td>
                      <b>{usd(results.bank.totalCost)}</b>
                      <small>
                        {results.bank.missing.length
                          ? `${results.bank.missing.length} costs unknown`
                          : 'All components estimated'}
                      </small>
                    </td>
                    <td>
                      <b>{usd(results.fiber.totalCost)}</b>
                      <small>
                        {results.fiber.missing.length
                          ? `${results.fiber.missing.length} costs unknown`
                          : 'All components estimated'}
                      </small>
                    </td>
                  </tr>
                  <tr>
                    <th>USD 9,800 plus route cost</th>
                    <td>{usd(results.bank.totalForFullObligation)}</td>
                    <td>{usd(results.fiber.totalForFullObligation)}</td>
                  </tr>
                  <tr>
                    <th>Approval to usable funds</th>
                    <td>
                      <ValueBasis value={comparison.bank.hoursToUsable} hours />
                    </td>
                    <td>
                      <ValueBasis value={comparison.fiber.hoursToUsable} hours />
                    </td>
                  </tr>
                  <tr>
                    <th>Simulated usable amount</th>
                    <td>
                      <ValueBasis value={comparison.bank.usableUSD} />
                    </td>
                    <td>
                      <ValueBasis value={comparison.fiber.usableUSD} />
                    </td>
                  </tr>
                  <tr>
                    <th>Remaining in simulated outcome</th>
                    <td>{usd(results.bank.outstanding)}</td>
                    <td>{usd(results.fiber.outstanding)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="padded">
              <p>
                <strong>No verified cheaper or faster route.</strong> Supplier acceptance and a
                usable conversion/withdrawal route have not been verified.
              </p>
              <p>
                {!results.matchedOutcome
                  ? 'Direct asset acceptance changes what the supplier receives. This USD-bank comparison cannot claim a cost or time advantage for that different outcome.'
                  : results.estimatedCostDifference === null
                    ? 'Cost difference cannot be calculated while a route has unknown costs.'
                    : results.estimatedCostDifference === 0
                      ? 'Both routes have the same estimated cost under these assumptions. This is not a measured result.'
                      : `Under the entered assumptions only, the Fiber route costs ${usd(Math.abs(results.estimatedCostDifference))} ${results.estimatedCostDifference > 0 ? 'less' : 'more'} than the bank route. This is not measured savings.`}
              </p>
              {results.estimatedTimeDifference !== null && (
                <p>
                  Estimated difference in time to usable funds: {results.estimatedTimeDifference}{' '}
                  hours (bank minus Fiber). This is not a measured improvement.
                </p>
              )}
              <small>
                Total outlay assumes the sender covers all route costs so the supplier retains the
                full obligation. A simulated receipt does not settle a live debt. Testnet token
                amounts are never valued as USD here.
              </small>
            </div>
          </Panel>
          {editable && (
            <DemoEditor
              key={`${comparison.id}-${comparison.version}`}
              initial={comparison}
              notify={notify}
              onSaved={(saved) =>
                setSnapshot((current) => (current ? { ...current, comparison: saved } : current))
              }
            />
          )}
          <Panel title="Real Fiber evidence, separate from the estimate">
            <div className="padded">
              <p>{snapshot.readiness.reason}</p>
              <p>
                This screen reads an existing testnet payment. It does not execute a transfer. Both
                the sender’s successful payment and the recipient’s paid invoice must agree before
                success is shown.
              </p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (busy) return;
                  setBusy(true);
                  setError('');
                  try {
                    await api(`${endpoint}/verify-testnet`, { paymentHash });
                    setSnapshot(await api<ComparisonSnapshot>(endpoint));
                    notify('Testnet evidence checked. The USD comparison is unchanged.');
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Field
                  label="Existing testnet payment hash"
                  hint="Use the hash from an actual transfer on your configured nodes. Do not paste keys or payment secrets."
                >
                  <input
                    value={paymentHash}
                    onChange={(e) => setPaymentHash(e.target.value)}
                    pattern="0x[0-9a-fA-F]{64}"
                    required
                    maxLength={66}
                    disabled={!snapshot.readiness.configured || !editable || busy}
                  />
                </Field>
                <button
                  type="submit"
                  className="button"
                  disabled={!snapshot.readiness.configured || !editable || busy}
                >
                  <ArrowLeftRight size={16} />
                  {busy ? 'Checking…' : 'Verify testnet evidence'}
                </button>
              </form>
              {!snapshot.observations.length && (
                <p className="muted">No real Fiber payment has been verified for this demo.</p>
              )}
              {snapshot.observations.map((observation) => (
                <div className="demo-observation" key={observation.id}>
                  <Badge value={observation.networkSuccess ? 'received' : 'draft'}>
                    {observation.networkSuccess
                      ? 'Testnet transfer verified'
                      : 'Not settled on both nodes'}
                  </Badge>
                  <p>
                    {observation.senderStatus} at sender · {observation.recipientStatus} at
                    recipient
                  </p>
                  <p>Checked {observation.checkedAt}</p>
                  <code>{observation.paymentHash}</code>
                  <p>
                    Invoice amount: {observation.invoiceAmountUnits} smallest asset units. Route
                    fee: {observation.feeUnits} smallest asset units.
                  </p>
                  <p>
                    Sender-reported network duration:{' '}
                    {observation.networkSeconds === null
                      ? 'not complete'
                      : `${observation.networkSeconds} seconds`}
                    .
                  </p>
                  <strong>
                    This does not verify USD value, supplier acceptance, conversion or usable bank
                    funds.
                  </strong>
                </div>
              ))}
            </div>
          </Panel>
        </>
      )}
    </>
  );
}
