import { useState, type ReactNode } from 'react';
import { api } from './api.js';
import { ErrorBox, Money } from './ui.js';
import { LABELS, type Snapshot, type Payment, type Order } from '../shared/domain.js';
export function MoreDetails({
  children,
  title = 'More details',
  open = false,
}: {
  children: ReactNode;
  title?: string;
  open?: boolean;
}) {
  return (
    <details className="more-details" open={open || undefined}>
      <summary>{title}</summary>
      <div className="more-content">{children}</div>
    </details>
  );
}
export function ConflictReview({
  kind,
  id,
  dataset,
  onUse,
}: {
  kind: 'orders' | 'payments';
  id: string;
  dataset: string;
  onUse: (version: number) => void;
}) {
  const [latest, setLatest] = useState<Order | Payment | null>(null);
  const [error, setError] = useState('');
  return (
    <section className="conflict-review" aria-label="Review another employee’s changes">
      <p>Your entries have been kept. Compare the latest saved record before trying again.</p>
      <ErrorBox error={error} />
      {latest ? (
        <>
          <p>
            <strong>{latest.reference}</strong>
            {'status' in latest ? (
              <>
                {' '}
                · {LABELS[latest.status]} · Expected{' '}
                <Money value={latest.expectedMinor} currency={latest.currency} />. Received{' '}
                <Money value={latest.receivedMinor} currency={latest.settlementCurrency} />.<br />
                Reference: {latest.transactionRef || 'Not recorded'}. Fee terms:{' '}
                {latest.feeAgreementNote || 'Unconfirmed'}.
              </>
            ) : (
              <>
                {' '}
                · {latest.stage} · {latest.description}
                <br />
                Client quotation:{' '}
                <Money
                  value={latest.clientQuoteKnown ? latest.clientQuoteMinor : null}
                  currency={latest.clientCurrency}
                />{' '}
                · Supplier quotation:{' '}
                <Money
                  value={latest.supplierQuoteKnown ? latest.supplierQuoteMinor : null}
                  currency={latest.supplierCurrency}
                />
              </>
            )}
          </p>
          <p>{latest.notes || 'No notes recorded.'}</p>
          <button type="button" className="button" onClick={() => onUse(latest.version)}>
            I reviewed this; keep my entries
          </button>
        </>
      ) : (
        <button
          type="button"
          className="button"
          onClick={async () => {
            try {
              const s = await api<Snapshot>(`/snapshot?dataset=${dataset}`);
              const r = s[kind].find((r) => r.id === id);
              if (!r) throw new Error('The record is no longer available in this workspace.');
              setLatest(r);
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          Review latest saved record
        </button>
      )}
    </section>
  );
}
export function SavedNotice({ children }: { children: ReactNode }) {
  return (
    <div className="saved-notice" role="status">
      {children}
    </div>
  );
}
