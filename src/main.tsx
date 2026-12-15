import React, { useEffect, useState, useCallback, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Building2,
  CheckCheck,
  ChevronDown,
  CircleHelp,
  LayoutDashboard,
  LogOut,
  Package,
  Settings,
  Users,
} from 'lucide-react';
import type { Dataset, Snapshot, User } from '../shared/domain.js';
import { api } from './api.js';
import { ErrorBox, Field, SaveButton, form, useSave, type Context } from './ui.js';
import {
  Dashboard,
  Payments,
  Analytics,
  Reconciliation,
  Parties,
  PartyDetail,
  Orders,
  OrderDetail,
} from './views.js';
import { PartyForm, OrderForm, PaymentForm, PaymentDetail, SettingsPage } from './forms.js';
import './styles.css';

function Auth({ onLogin }: { onLogin: (user: User, dataset?: Dataset) => void }) {
  const [setup, setSetup] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState('');
  const save = useSave();
  useEffect(() => {
    api<{ needsSetup: boolean }>('/auth/setup')
      .then((r) => setSetup(r.needsSetup))
      .catch((e) => setLoadError(e.message));
  }, []);
  return (
    <main className="auth-shell">
      <section className="auth-brand">
        <div className="brand">
          <span className="brand-icon">
            <Activity size={23} />
          </span>
          <span>
            Akeenah <b>Flow</b>
          </span>
        </div>
        <div>
          <span className="auth-kicker">Payment operations</span>
          <h1>
            Every payment.
            <br />A clearer picture.
          </h1>
          <p>
            Bring your orders, client payments and supplier obligations into one working record.
          </p>
          <div className="auth-principles">
            <span>
              <CheckCheck size={18} /> Follow funds from request to availability
            </span>
            <span>
              <CheckCheck size={18} /> Understand recorded costs and delays
            </span>
            <span>
              <CheckCheck size={18} /> Keep settlement evidence together
            </span>
          </div>
        </div>
        <small>Built for the way Akeenah coordinates business.</small>
      </section>
      <section className="auth-content">
        <div className="auth-form">
          <span className="subtle-label">AKEENAH GROUP</span>
          <h2>{setup ? 'Set up your workspace' : 'Welcome back'}</h2>
          <p>
            {setup
              ? 'Create the first administrator account. Your records are stored on this server.'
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
                  onLogin(result.user, result.dataset);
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
            Manual payments are recorded here. Funds are sent through your existing bank or
            provider.
          </p>
        </div>
      </section>
    </main>
  );
}
const nav = [
  { path: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { path: 'orders', label: 'Orders', icon: Package },
  { path: 'clients', label: 'Clients', icon: Users },
  { path: 'suppliers', label: 'Suppliers', icon: Building2 },
  { path: 'incoming', label: 'Incoming payments', icon: ArrowDownLeft },
  { path: 'outgoing', label: 'Supplier payments', icon: ArrowUpRight },
  { path: 'analytics', label: 'Analytics', icon: BarChart3 },
  { path: 'reconciliation', label: 'Reconciliation', icon: CheckCheck },
];
function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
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
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    api<{ user: User }>('/auth/me')
      .then((r) => setUser(r.user))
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
    const result = await api<Snapshot>(`/snapshot?dataset=${dataset}`);
    if (currentDataset.current === dataset) {
      setData(result);
      setError('');
    }
  }, [dataset]);
  useEffect(() => {
    if (user) {
      let active = true;
      setData(null);
      api<Snapshot>(`/snapshot?dataset=${dataset}`)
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
  if (!user)
    return (
      <Auth
        onLogin={(u, d) => {
          setUser(u);
          if (d) {
            setDataset(d);
            localStorage.setItem('af_dataset', d);
          }
          location.hash = 'dashboard';
        }}
      />
    );
  const [page, id, edit] = route.split('?')[0].split('/');
  const context: Context | null = data ? { data, user, dataset, reload, notify: setNotice } : null;
  let content: React.ReactNode;
  if (!context)
    content = (
      <div className="loading-page" role="status">
        <div className="skeleton title" />
        <div className="skeleton line" />
        <div className="skeleton block" />
        Loading workspace records…
      </div>
    );
  else if (page === 'dashboard' || !page) content = <Dashboard {...context} />;
  else if (page === 'clients' || page === 'suppliers')
    content =
      id === 'new' || edit === 'edit' ? (
        <PartyForm
          key={route}
          {...context}
          kind={page === 'clients' ? 'client' : 'supplier'}
          id={id === 'new' ? undefined : id}
        />
      ) : id ? (
        <PartyDetail {...context} id={id} />
      ) : (
        <Parties {...context} kind={page === 'clients' ? 'client' : 'supplier'} />
      );
  else if (page === 'orders')
    content =
      id === 'new' || edit === 'edit' ? (
        <OrderForm key={route} {...context} id={id === 'new' ? undefined : id} />
      ) : id ? (
        <OrderDetail {...context} id={id} />
      ) : (
        <Orders {...context} />
      );
  else if (page === 'payments')
    content =
      id === 'new' ? (
        <PaymentForm key={route} {...context} />
      ) : (
        <PaymentDetail key={route} {...context} id={id} />
      );
  else if (page === 'incoming' || page === 'outgoing')
    content = <Payments key={page} {...context} direction={page} />;
  else if (page === 'analytics') content = <Analytics {...context} />;
  else if (page === 'reconciliation') content = <Reconciliation {...context} />;
  else if (page === 'settings') content = <SettingsPage {...context} />;
  else
    content = (
      <div className="empty">
        <h1>Page not found</h1>
        <a href="#dashboard">Return to overview</a>
      </div>
    );
  return (
    <div className="app-shell">
      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
      >
        Skip to content
      </a>
      <aside className="sidebar">
        <a href="#dashboard" className="brand">
          <span className="brand-icon">
            <Activity size={22} />
          </span>
          <span>
            Akeenah <b>Flow</b>
          </span>
        </a>
        <div className="workspace-name">
          <span className="company-mark">AG</span>
          <div>
            <strong>Akeenah Group</strong>
            <small>Payment operations</small>
          </div>
          <ChevronDown size={14} aria-hidden />
        </div>
        <nav aria-label="Main navigation">
          <span className="nav-label">Workspace</span>
          {nav.map(({ path, label, icon: Icon }, i) => (
            <React.Fragment key={path}>
              {i === 4 && <span className="nav-label">Payments & reporting</span>}
              <a
                href={`#${path}`}
                className={page === path ? 'active' : ''}
                aria-current={page === path ? 'page' : undefined}
              >
                <Icon size={18} strokeWidth={1.7} />
                {label}
                {path === 'outgoing' && data && (
                  <span className="nav-count">
                    {
                      data.payments.filter(
                        (p) => p.direction === 'outgoing' && p.status === 'awaiting_approval',
                      ).length
                    }
                  </span>
                )}
              </a>
            </React.Fragment>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <a href="#settings">
            <Settings size={18} />
            Workspace settings
          </a>
          <div className="mode-control">
            <label htmlFor="dataset">Record source</label>
            <select
              aria-label="Record source"
              id="dataset"
              value={dataset}
              onChange={(e) => {
                const d = e.target.value as Dataset;
                setDataset(d);
                localStorage.setItem('af_dataset', d);
                location.hash = 'dashboard';
              }}
            >
              <option value="live">Live business records</option>
              <option value="demo">Demo workspace</option>
            </select>
          </div>
          <div className="user-profile">
            <span className="avatar">
              {user.name
                .split(' ')
                .map((n) => n[0])
                .slice(0, 2)
                .join('')}
            </span>
            <div>
              <strong>{user.name}</strong>
              <small>{user.role === 'admin' ? 'Administrator' : user.role}</small>
            </div>
            <button
              className="icon-button"
              aria-label="Sign out"
              onClick={async () => {
                try {
                  await api('/auth/logout', {});
                  setUser(null);
                  setData(null);
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <div className="topbar">
          <div>
            <span className="workspace-dot" />
            Operations workspace<span className="topbar-divider">/</span>
            <span>
              {nav.find((n) => n.path === page)?.label ||
                (page === 'settings' ? 'Settings' : 'Record details')}
            </span>
          </div>
          <a href="#settings" className="help-link">
            <CircleHelp size={16} />
            Workspace guide
          </a>
        </div>
        {dataset === 'demo' && (
          <div className="demo-banner">
            <span>
              <strong>Demo workspace</strong> All records are fictional. No payments have been
              executed.
            </span>
            <button
              onClick={() => {
                setDataset('live');
                localStorage.setItem('af_dataset', 'live');
                location.hash = 'dashboard';
              }}
            >
              Switch to live records <ArrowUpRight size={13} />
            </button>
          </div>
        )}
        <main id="main-content" tabIndex={-1}>
          <ErrorBox error={error} />
          {error && (
            <button
              className="button"
              onClick={() => void reload().catch((e) => setError(e.message))}
            >
              Reload records
            </button>
          )}
          {content}
        </main>
        <footer className="page-footer">
          <span>
            Akeenah Flow ·{' '}
            {dataset === 'demo'
              ? 'Fictional demonstration data'
              : 'Employee-recorded business data'}
          </span>
          <span>Dates and times shown in UTC</span>
        </footer>
      </div>
      {notice && (
        <div className="toast" role="status">
          <CheckCheck size={18} />
          {notice}
        </div>
      )}
    </div>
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
      <App />
    </Boundary>
  </React.StrictMode>,
);
