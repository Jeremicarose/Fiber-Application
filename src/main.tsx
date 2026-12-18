import React, { useEffect, useState, useCallback, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { CheckCheck } from 'lucide-react';
import type { Dataset, Snapshot, User } from '../shared/domain.js';
import { api } from './api.js';
import { ErrorBox, Field, SaveButton, form, useSave, type Context } from './ui.js';
import { Payments, Analytics, Reconciliation } from './views.js';
import { PartyForm, OrderForm, PaymentForm, SettingsPage } from './forms.js';
import { SupplierDemo } from './supplier-demo.js';
import { JourneySlide } from './journey-slide.js';
import { showValidationError } from './ui.js';
import { FlowMark, FlowShell, TodayDesk, OrdersDesk, PeopleDesk } from './desk.js';
import { AppWalletProvider } from './wallet/provider.js';
import { WalletPage } from './wallet/page.js';
import { useWallet } from './wallet/context.js';
import './styles.css';
import './desk.css';
document.addEventListener(
  'invalid',
  (event) => {
    const el = event.target;
    if (
      el instanceof HTMLInputElement ||
      el instanceof HTMLSelectElement ||
      el instanceof HTMLTextAreaElement
    )
      showValidationError(el);
  },
  true,
);
document.addEventListener(
  'change',
  (event) => {
    const el = event.target as HTMLElement;
    const form = el.closest('form');
    if (form) form.dataset.dirty = 'true';
  },
  true,
);
document.addEventListener(
  'input',
  (event) => {
    const el = event.target as HTMLInputElement;
    const form = el?.closest('form');
    if (form) form.dataset.dirty = 'true';
    if (el?.validity?.valid) {
      el.removeAttribute('aria-invalid');
      const slot = el.closest('.field')?.querySelector('[data-field-error]') as HTMLElement | null;
      if (slot) slot.hidden = true;
    }
  },
  true,
);

function Auth({
  onLogin,
}: {
  onLogin: (user: User, dataset?: Dataset, demoMode?: boolean) => void;
}) {
  const [setup, setSetup] = useState<boolean | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [loadError, setLoadError] = useState('');
  const save = useSave();
  useEffect(() => {
    api<{ needsSetup: boolean; demoMode?: boolean }>('/auth/setup')
      .then((r) => {
        setSetup(r.needsSetup);
        setDemoMode(Boolean(r.demoMode));
      })
      .catch((e) => setLoadError(e.message));
  }, []);
  return (
    <main className="auth-shell">
      <section className="auth-brand">
        <div className="brand">
          <span className="brand-icon">
            <FlowMark />
          </span>
          <span>
            Akeenah <b>Flow</b>
          </span>
        </div>
        <div>
          <span className="auth-kicker">Payment operations</span>
          <h1>
            Client payments.
            <br />
            Supplier payments.
            <br />
            One shared record.
          </h1>
          <p>
            Track what clients owe, coordinate supplier payments, and record what actually arrived.
          </p>
          <div className="auth-principles">
            <span>
              <CheckCheck size={18} /> Start with an order and its companies
            </span>
            <span>
              <CheckCheck size={18} /> See the next action for each payment
            </span>
            <span>
              <CheckCheck size={18} /> Keep receipts, fees and history together
            </span>
          </div>
        </div>
        <small>Built for the way Akeenah coordinates business.</small>
      </section>
      <section className="auth-content">
        <div className="auth-form">
          <span className="subtle-label">AKEENAH GROUP</span>
          <h2>
            {setup ? 'Set up your workspace' : demoMode ? 'Public judge demo' : 'Welcome back'}
          </h2>
          <p>
            {setup
              ? 'Create the first administrator account. Your records are stored on this server.'
              : demoMode
                ? 'Sign in with the provided fictional Finance or Approver credentials. Payment execution is disabled.'
                : 'Sign in to your payment operations workspace.'}
          </p>
          <ErrorBox error={loadError || save.error} />
          {setup === null ? (
            <p role="status">Connecting to your workspace…</p>
          ) : (
            <form
              onSubmit={(e) => {
                const values = form(e);
                void save.run(e, async () => {
                  const result = await api<{ user: User; dataset?: Dataset }>(
                    setup ? '/auth/setup' : '/auth/login',
                    setup
                      ? {
                          name: values.name,
                          email: values.email,
                          password: values.password,
                          loadDemo: values.loadDemo === 'on',
                        }
                      : values,
                  );
                  onLogin(result.user, result.dataset, demoMode);
                });
              }}
            >
              {setup && (
                <Field label="Your name">
                  <input name="name" required maxLength={200} autoComplete="name" />
                </Field>
              )}
              <Field label="Work email">
                <input type="email" name="email" required autoComplete="username" maxLength={254} />
              </Field>
              <Field label="Password" hint={setup ? 'Use at least 12 characters.' : undefined}>
                <input
                  type="password"
                  name="password"
                  minLength={setup ? 12 : 1}
                  maxLength={128}
                  required
                  autoComplete={setup ? 'new-password' : 'current-password'}
                />
              </Field>
              {setup && (
                <label className="check">
                  <input type="checkbox" name="loadDemo" />
                  <span>
                    Include fictional demo records
                    <small>Kept separate from live business records.</small>
                  </span>
                </label>
              )}
              <SaveButton busy={save.busy}>{setup ? 'Create workspace' : 'Sign in'}</SaveButton>
            </form>
          )}
          <p className="auth-note">
            {demoMode
              ? 'Fictional records only. No real funds, bank transfers or testnet payments are sent.'
              : 'Manual payments are recorded here. Funds are sent through your existing bank or provider.'}
          </p>
          {!demoMode && (
            <a className="auth-wallet-link" href="#wallet">
              Create or open your wallet with email
            </a>
          )}
          <a className="auth-wallet-link" href="/docs/">
            Read the guide
          </a>
        </div>
      </section>
    </main>
  );
}
function App() {
  const wallet = useWallet();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [dataset, setDataset] = useState<Dataset>(() =>
    localStorage.getItem('af_dataset') === 'demo' ? 'demo' : 'live',
  );
  const [records, setData] = useState<Snapshot | null>(null);
  const currentDataset = useRef(dataset);
  currentDataset.current = dataset;
  const data = records?.dataset === dataset ? records : null;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [route, setRoute] = useState(location.hash.slice(1) || 'dashboard');
  useEffect(() => {
    const change = () => {
      setRoute(location.hash.slice(1) || 'dashboard');
      window.scrollTo(0, 0);
      requestAnimationFrame(() =>
        document.getElementById('main-content')?.focus({ preventScroll: true }),
      );
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    api<{ user: User; defaultDataset?: Dataset; demoMode?: boolean }>('/auth/me')
      .then((r) => {
        setUser(r.user);
        if (r.demoMode) setDemoMode(true);
        if (r.defaultDataset) {
          setDataset(r.defaultDataset);
          localStorage.setItem('af_dataset', r.defaultDataset);
        }
      })
      .catch(() => {})
      .finally(() => setAuthReady(true));
    const expire = () => {
      setUser(null);
      setData(null);
    };
    window.addEventListener('session-expired', expire);
    return () => window.removeEventListener('session-expired', expire);
  }, []);
  const reload = useCallback(async () => {
    const result = await api<Snapshot>(`/desk?dataset=${dataset}`);
    if (currentDataset.current === dataset) {
      setData(result);
      setError('');
    }
  }, [dataset]);
  useEffect(() => {
    if (user) {
      let active = true;
      setData(null);
      api<Snapshot>(`/desk?dataset=${dataset}`)
        .then((r) => {
          if (active) {
            setData(r);
            setError('');
          }
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
      return () => {
        active = false;
      };
    }
  }, [user, dataset]);
  useEffect(() => {
    if (!user) return;
    let active = true;
    let pending = false;
    const refresh = async () => {
      if (pending || document.hidden || document.querySelector('form[data-dirty="true"]')) return;
      pending = true;
      try {
        const result = await api<Snapshot>(`/desk?dataset=${dataset}`);
        if (
          active &&
          currentDataset.current === dataset &&
          !document.querySelector('form[data-dirty="true"]')
        ) {
          setData(result);
          setError('');
        }
      } catch {
        /* Keep saved data visible. The next explicit save still validates versions. */
      } finally {
        pending = false;
      }
    };
    const timer = setInterval(() => void refresh(), 30000);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [user, dataset]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  if (!authReady)
    return (
      <div className="initial-loading" role="status">
        Opening Akeenah Flow…
      </div>
    );
  if (!user && route === 'wallet') return <WalletPage publicView />;
  if (!user)
    return (
      <Auth
        onLogin={(u, d, isDemo) => {
          setUser(u);
          if (isDemo) setDemoMode(true);
          if (d) {
            setDataset(d);
            localStorage.setItem('af_dataset', d);
          }
          location.hash =
            !isDemo && wallet.configured && wallet.status !== 'connected' ? 'wallet' : 'dashboard';
        }}
      />
    );
  const [page, id, edit] = route.split('?')[0].split('/');
  const context: Context | null = data ? { data, user, dataset, reload, notify: setNotice } : null;
  let content: React.ReactNode;
  if (!context && error)
    content = (
      <section className="workspace-unavailable">
        <h1>Your workspace couldn’t be loaded</h1>
        <p>Use Refresh workspace to try again. Refreshing does not change your saved records.</p>
      </section>
    );
  else if (!context)
    content = (
      <div className="loading-page" role="status">
        <div className="skeleton title" />
        <div className="skeleton line" />
        <div className="skeleton block" />
        Loading workspace records…
      </div>
    );
  else if (page === 'dashboard' || page === 'today' || !page)
    content = <TodayDesk key={`today-${dataset}`} {...context} />;
  else if (page === 'people' || page === 'clients' || page === 'suppliers')
    content =
      id === 'new' || edit === 'edit' ? (
        <PartyForm
          key={route}
          {...context}
          kind={page === 'clients' ? 'client' : 'supplier'}
          id={id === 'new' ? undefined : id}
        />
      ) : (
        <PeopleDesk key={`people-${dataset}`} {...context} initialParty={id} />
      );
  else if (page === 'orders')
    content =
      id === 'new' || edit === 'edit' ? (
        <OrderForm key={route} {...context} id={id === 'new' ? undefined : id} />
      ) : (
        <OrdersDesk key={`orders-${dataset}`} {...context} initialOrder={id} />
      );
  else if (page === 'payments')
    content =
      id === 'new' ? (
        <PaymentForm key={route} {...context} />
      ) : (
        <TodayDesk key={`today-${dataset}`} {...context} initialPayment={id} />
      );
  else if (page === 'incoming' || page === 'outgoing')
    content = <Payments key={page} {...context} direction={page} />;
  else if (page === 'wallet') content = <WalletPage admin={user.role === 'admin'} />;
  else if (page === 'analytics') content = <Analytics {...context} />;
  else if (page === 'reconciliation') content = <Reconciliation {...context} />;
  else if (page === 'supplier-demo') content = <SupplierDemo {...context} />;
  else if (page === 'journey-slide') content = <JourneySlide />;
  else if (page === 'settings') content = <SettingsPage {...context} />;
  else
    content = (
      <div className="empty">
        <h1>Page not found</h1>
        <a href="#dashboard">Return to overview</a>
      </div>
    );
  if (page === 'journey-slide') return <>{content}</>;
  return (
    <FlowShell
      user={user}
      data={data}
      dataset={dataset}
      demoMode={demoMode}
      route={route}
      notice={notice}
      onDataset={(d) => {
        if (demoMode && d !== 'demo') return;
        setDataset(d);
        localStorage.setItem('af_dataset', d);
        location.hash = 'today';
      }}
      onLogout={() =>
        void api('/auth/logout', {})
          .then(() => {
            setUser(null);
            setData(null);
          })
          .catch((e) => setError(e.message))
      }
    >
      <ErrorBox error={error} />
      {error && (
        <button className="button" onClick={() => void reload().catch((e) => setError(e.message))}>
          Refresh workspace
        </button>
      )}
      {content}
    </FlowShell>
  );
}
class Boundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <main className="empty">
        <h1>This view could not be opened</h1>
        <p>Your saved records remain on the server.</p>
        <button
          className="button"
          onClick={() => {
            location.hash = 'dashboard';
            location.reload();
          }}
        >
          Reload overview
        </button>
      </main>
    ) : (
      this.props.children
    );
  }
}
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Boundary>
      <AppWalletProvider>
        <App />
      </AppWalletProvider>
    </Boundary>
  </React.StrictMode>,
);
