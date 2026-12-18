import { toMinor } from './domain.js';

export const DEMO_OBLIGATION = 980000;
export const COST_STEPS = [
  {
    id: 'acquisition',
    label: 'Obtain the payment asset',
    hint: 'Purchase fees and any FX spread paid by the sender.',
  },
  {
    id: 'funding',
    label: 'Fund the channel',
    hint: 'Allocated on-chain fees, not the recoverable channel balance.',
  },
  {
    id: 'liquidity',
    label: 'Keep funds available',
    hint: 'Allocated financing or rebalancing cost, not the principal.',
  },
  {
    id: 'transfer',
    label: 'Transfer fees',
    hint: 'Bank, intermediary or network fees. Count each charge once.',
  },
  {
    id: 'conversion',
    label: 'Supplier conversion',
    hint: 'Supplier exchange fees and spread, if conversion is needed.',
  },
  {
    id: 'withdrawal',
    label: 'Supplier withdrawal',
    hint: 'Fees to reach the supplier’s bank or other usable account.',
  },
  { id: 'other', label: 'Other costs', hint: 'Any additional cost allocated to this payment.' },
] as const;
export type CostStep = (typeof COST_STEPS)[number]['id'];
export type RouteName = 'bank' | 'fiber';
export interface Estimate {
  value: number | null;
  note: string;
}
export interface RouteEstimate {
  costs: Record<CostStep, Estimate>;
  hoursToUsable: Estimate;
  usableUSD: Estimate;
  receiptReference: string;
}
export interface Comparison {
  id: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  bank: RouteEstimate;
  fiber: RouteEstimate;
  supplierNeeds: 'bank_usd' | 'digital_asset';
  supplierAssumption: string;
}
export interface FiberObservation {
  id: string;
  checkedAt: string;
  paymentHash: string;
  network: 'testnet';
  senderStatus: string;
  recipientStatus: string;
  networkSuccess: boolean;
  invoiceAmountUnits: string;
  feeUnits: string;
  networkSeconds: number | null;
  source: 'configured_nodes';
}
export interface ComparisonSnapshot {
  comparison: Comparison | null;
  observations: FiberObservation[];
  readiness: { configured: boolean; reason: string };
}
export function sampleComparison(id: string, now: string): Comparison {
  const costs = (bank: boolean) =>
    Object.fromEntries(
      COST_STEPS.map(({ id: step }) => [
        step,
        {
          value: bank ? (step === 'transfer' ? 24500 : 0) : null,
          note: bank
            ? step === 'transfer'
              ? 'Illustrative USD 245 sending/intermediary charges; not an Akeenah transaction.'
              : 'Illustrative assumption: already-funded USD bank payment; no extra cost assigned to this step.'
            : '',
        },
      ]),
    ) as Record<CostStep, Estimate>;
  return {
    id,
    version: 1,
    createdAt: now,
    updatedAt: now,
    supplierNeeds: 'bank_usd',
    supplierAssumption:
      'Fictional supplier needs USD 9,800 usable in its bank. No real supplier agreement has been obtained.',
    bank: {
      costs: costs(true),
      hoursToUsable: {
        value: 48,
        note: 'Illustrative 48 hours from approval to usable funds; not a measured bank result.',
      },
      usableUSD: { value: null, note: '' },
      receiptReference: '',
    },
    fiber: {
      costs: costs(false),
      hoursToUsable: { value: null, note: '' },
      usableUSD: { value: null, note: '' },
      receiptReference: '',
    },
  };
}
export function routeSummary(route: RouteEstimate) {
  const missing = COST_STEPS.filter(({ id }) => route.costs[id].value === null).map((x) => x.label);
  const knownCost = COST_STEPS.reduce((sum, { id }) => sum + (route.costs[id].value ?? 0), 0);
  return {
    knownCost,
    totalCost: missing.length ? null : knownCost,
    missing,
    totalForFullObligation: missing.length ? null : DEMO_OBLIGATION + knownCost,
    outstanding:
      route.usableUSD.value === null ? null : Math.max(0, DEMO_OBLIGATION - route.usableUSD.value),
    hours: route.hoursToUsable.value,
  };
}
export function compareRoutes(comparison: Comparison) {
  const bank = routeSummary(comparison.bank),
    fiber = routeSummary(comparison.fiber);
  // The baseline ends in bank USD. Direct asset acceptance changes the endpoint.
  const matchedOutcome = comparison.supplierNeeds === 'bank_usd';
  return {
    bank,
    fiber,
    matchedOutcome,
    estimatedCostDifference:
      !matchedOutcome || bank.totalCost === null || fiber.totalCost === null
        ? null
        : bank.totalCost - fiber.totalCost,
    estimatedTimeDifference:
      !matchedOutcome || bank.hours === null || fiber.hours === null
        ? null
        : bank.hours - fiber.hours,
    verifiedSavings: false as const,
    productionRouteAvailable: false as const,
  };
}
export const estimateInput = (estimate: Estimate, money = true) =>
  estimate.value === null ? '' : money ? (estimate.value / 100).toFixed(2) : String(estimate.value);
export const parseUSD = (value: string | null) => (value === null ? null : toMinor(value, 'USD'));
