import { useState, useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { getStacks, getAppVersionStatus, triggerSelfUpdate, type AppVersionStatus, type Stack } from '../api';
import ConfirmModal from './ConfirmModal';
import { useVisibleInterval } from '../hooks/useVisibleInterval';
import Icon from './Icon';

export default function Sidebar({
  authEnabled,
  authUsername,
  onLogout,
  onChangePassword,
}: {
  authEnabled: boolean;
  authUsername: string | null;
  onLogout: () => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}) {
  const [stacks, setStacks] = useState<Stack[]>([]);
  const [appVersion, setAppVersion] = useState<AppVersionStatus | null>(null);
  const [search, setSearch] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [selfUpdateConfirm, setSelfUpdateConfirm] = useState(false);
  const [selfUpdateRunning, setSelfUpdateRunning] = useState(false);
  const [selfUpdateError, setSelfUpdateError] = useState('');
  const navigate = useNavigate();
  const location = useLocation();

  const fetchStacks = () => getStacks().then(setStacks).catch(console.error);
  const fetchAppVersion = (force = false) =>
    getAppVersionStatus(force).then(setAppVersion).catch(console.error);

  useEffect(() => {
    fetchStacks();

    const onStacksChanged = () => {
      fetchStacks();
    };

    window.addEventListener('dockwatch:stacks-changed', onStacksChanged);
    return () => {
      window.removeEventListener('dockwatch:stacks-changed', onStacksChanged);
    };
  }, []);

  // 10s auto-refresh for the sidebar, paused while the tab is hidden
  useVisibleInterval(fetchStacks, 10_000);

  useEffect(() => {
    fetchAppVersion(true);
    const id = setInterval(() => fetchAppVersion(false), 60 * 60 * 1000); // hourly check
    return () => clearInterval(id);
  }, []);

  const startSelfUpdate = async () => {
    setSelfUpdateConfirm(false);
    setSelfUpdateRunning(true);
    setSelfUpdateError('');
    try {
      const { reloadAfterSeconds } = await triggerSelfUpdate();
      // Wait until the new container answers, then reload to load the new UI.
      const startedAt = Date.now();
      const deadline = startedAt + Math.max(reloadAfterSeconds, 10) * 6 * 1000;
      let sawDowntime = false;
      const poll = async () => {
        try {
          const res = await fetch('/api/health', { cache: 'no-store' });
          if (!res.ok) sawDowntime = true;
          else if (sawDowntime || Date.now() - startedAt > reloadAfterSeconds * 1000) {
            window.location.reload();
            return;
          }
        } catch {
          sawDowntime = true;
        }
        if (Date.now() > deadline) {
          window.location.reload();
          return;
        }
        setTimeout(poll, 3000);
      };
      setTimeout(poll, 5000);
    } catch (err: any) {
      setSelfUpdateRunning(false);
      setSelfUpdateError(err?.message || 'Self-update failed');
    }
  };

  const filteredStacks = stacks.filter((s) => s.name.toLowerCase().includes(search.toLowerCase()));

  const isBranchBuild = (() => {
    const v = appVersion?.currentVersion || '';
    return /^(main|sha|pr-\d+)-[0-9a-f]{7,40}$/i.test(v);
  })();

  const primaryVersionText = (() => {
    if (!appVersion) return '...';
    if (isBranchBuild && appVersion.latestVersion) {
      return `v${appVersion.latestVersion}`;
    }
    return appVersion.currentVersion;
  })();

  const versionBadge = (() => {
    if (!appVersion) {
      return <span className="rounded-full bg-dock-border/40 px-2 py-0.5 text-xs font-semibold text-dock-muted">Checking...</span>;
    }
    if (appVersion.checkFailed) {
      return <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-xs font-semibold text-rose-300">Check Failed</span>;
    }
    if (appVersion.updateAvailable) {
      return (
        <a
          href={appVersion.releaseUrl || appVersion.githubUrl || 'https://github.com/robotnikz/dockwatch'}
          target="_blank"
          rel="noreferrer"
          className="cursor-pointer rounded-full border border-amber-400/40 bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/30 hover:text-amber-200"
          title="Open release page"
        >
          Update Available
        </a>
      );
    }
    return <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs font-semibold text-emerald-300">Up To Date</span>;
  })();

  return (
    <aside className="w-[280px] shrink-0 border-r border-dock-border/50 bg-dock-card/60 flex flex-col">
      <div className="p-5 flex items-center gap-3 cursor-pointer" onClick={() => navigate('/')}>
        <div className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border border-cyan-300/25 bg-slate-950">
          <span className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_18%,rgba(30,41,59,0.7),rgba(15,23,42,0.98)_62%)]" />
          <span className="pointer-events-none absolute inset-[2px] rounded-[10px] border border-cyan-200/10" />
          <Icon name="logo" size={20} className="relative text-cyan-300" />
        </div>
        <span className="text-xl font-bold text-white tracking-wide">DockWatch</span>
      </div>

      <div className="px-5 pb-4">
        <button
          onClick={() => navigate('/new')}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-dock-accent/15 px-4 py-2.5 text-sm font-semibold text-dock-accent transition hover:bg-dock-accent hover:text-dock-bg"
        >
          <span className="text-lg">+</span> Compose
        </button>
      </div>

      <div className="px-5 pb-4">
        <input
          type="text"
          placeholder="Search..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-lg border border-dock-border/60 bg-dock-bg/50 px-3 py-2 text-sm text-white outline-none transition focus:border-dock-accent/60 focus:bg-dock-bg"
        />
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-4 scrollbar-thin">
        <div className="space-y-1">
          {filteredStacks.map((stack) => {
            const isActive = stack.status === 'running';
            const navActive = location.pathname === `/stack/${stack.name}`;
            
            return (
              <NavLink
                key={stack.name}
                to={`/stack/${stack.name}`}
                className={`group flex items-center justify-between rounded-xl px-3 py-2.5 transition ${navActive ? 'bg-dock-panel shadow-sm' : 'hover:bg-dock-panel/50'}`}
              >
                <div className="flex items-center gap-3 overflow-hidden">
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${isActive ? 'bg-dock-accent/20 text-dock-accent' : 'bg-dock-border/40 text-dock-muted'}`}>
                    {isActive ? 'active' : 'inactive'}
                  </span>
                  <span className={`truncate text-sm font-medium ${navActive || isActive ? 'text-white' : 'text-dock-muted group-hover:text-white'}`}>
                    {stack.name}
                  </span>
                </div>
              </NavLink>
            );
          })}
        </div>
      </div>

      <div className="p-4 border-t border-dock-border/50 space-y-2">
        <NavLink 
          to="/" 
          className={({isActive}) => `block rounded-xl px-4 py-2 text-sm font-medium transition ${isActive ? 'text-dock-accent' : 'text-dock-muted hover:text-white'}`}
        >
          Overview
        </NavLink>
        <NavLink 
          to="/cleanup" 
          className={({isActive}) => `block rounded-xl px-4 py-2 text-sm font-medium transition ${isActive ? 'text-dock-accent' : 'text-dock-muted hover:text-white'}`}
        >
          Cleanup
        </NavLink>
        <NavLink 
          to="/settings" 
          className={({isActive}) => `block rounded-xl px-4 py-2 text-sm font-medium transition ${isActive ? 'text-dock-accent' : 'text-dock-muted hover:text-white'}`}
        >
          Settings
        </NavLink>
        <div className="rounded-xl border border-dock-border/60 bg-dock-bg/40 px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs uppercase tracking-wide text-dock-muted">DockWatch</span>
            {versionBadge}
          </div>
          <div className="mt-2 text-sm font-medium text-white">{primaryVersionText}</div>
          {appVersion && isBranchBuild ? (
            <div className="mt-1 text-xs text-dock-muted">Build: {appVersion.currentVersion}</div>
          ) : null}
          {appVersion?.latestVersion && appVersion.updateAvailable ? (
            <div className="mt-1 space-y-1">
              <div className="text-xs text-dock-muted">Latest: v{appVersion.latestVersion}</div>
              {appVersion.selfUpdate?.supported ? (
                <button
                  type="button"
                  onClick={() => setSelfUpdateConfirm(true)}
                  disabled={selfUpdateRunning}
                  className="mt-1 w-full rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/30 disabled:opacity-60"
                >
                  {selfUpdateRunning ? 'Updating, page reloads automatically...' : 'Install update'}
                </button>
              ) : appVersion.selfUpdate?.reason ? (
                <div className="text-xs text-dock-muted" title={appVersion.selfUpdate.reason}>
                  Update with <code>docker compose pull && docker compose up -d</code>
                </div>
              ) : null}
              {selfUpdateError ? <div className="text-xs text-rose-300">{selfUpdateError}</div> : null}
            </div>
          ) : null}
          <a
            href={appVersion?.releaseUrl || appVersion?.githubUrl || 'https://github.com/robotnikz/dockwatch'}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-block text-xs font-medium text-dock-accent hover:underline"
          >
            Open on GitHub
          </a>
        </div>

        {authEnabled && authUsername ? (
          <div className="rounded-xl border border-dock-border/60 bg-dock-bg/40 px-3 py-3">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              className="flex w-full items-center justify-between text-left"
            >
              <div>
                <div className="text-xs uppercase tracking-wide text-dock-muted">User</div>
                <div className="text-sm font-semibold text-white">{authUsername}</div>
              </div>
              <span className="text-xs text-dock-muted">{menuOpen ? 'Hide' : 'Menu'}</span>
            </button>

            {menuOpen ? (
              <div className="mt-3 space-y-2">
                {authMessage ? (
                  <div className={`rounded-lg px-2 py-1.5 text-xs ${authMessage.tone === 'success' ? 'bg-dock-green/10 text-dock-green' : 'bg-dock-red/10 text-dock-red'}`}>
                    {authMessage.text}
                  </div>
                ) : null}

                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  className="w-full rounded-lg border border-dock-border bg-dock-bg/70 px-2 py-1.5 text-xs text-white outline-none focus:border-dock-accent"
                />
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password"
                  className="w-full rounded-lg border border-dock-border bg-dock-bg/70 px-2 py-1.5 text-xs text-white outline-none focus:border-dock-accent"
                />
                <input
                  type="password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Confirm new password"
                  className="w-full rounded-lg border border-dock-border bg-dock-bg/70 px-2 py-1.5 text-xs text-white outline-none focus:border-dock-accent"
                />

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={async () => {
                    setAuthMessage(null);
                    if (newPassword.length < 8) {
                      setAuthMessage({ tone: 'error', text: 'New password must be at least 8 characters.' });
                      return;
                    }
                    if (newPassword !== confirmNewPassword) {
                      setAuthMessage({ tone: 'error', text: 'New passwords do not match.' });
                      return;
                    }

                    setAuthBusy(true);
                    try {
                      await onChangePassword(currentPassword, newPassword);
                      setCurrentPassword('');
                      setNewPassword('');
                      setConfirmNewPassword('');
                      setAuthMessage({ tone: 'success', text: 'Password updated.' });
                    } catch (err: any) {
                      setAuthMessage({ tone: 'error', text: err?.message || 'Failed to change password' });
                    } finally {
                      setAuthBusy(false);
                    }
                  }}
                  className="w-full rounded-lg bg-dock-accent/20 px-2 py-1.5 text-xs font-semibold text-dock-accent transition hover:bg-dock-accent/30 disabled:opacity-50"
                >
                  {authBusy ? 'Updating...' : 'Change password'}
                </button>

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={async () => {
                    setAuthBusy(true);
                    try {
                      await onLogout();
                    } finally {
                      setAuthBusy(false);
                    }
                  }}
                  className="w-full rounded-lg border border-dock-border px-2 py-1.5 text-xs font-semibold text-white transition hover:bg-dock-panel disabled:opacity-50"
                >
                  Logout
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <ConfirmModal
        isOpen={selfUpdateConfirm}
        title="Update DockWatch"
        message={`Pull v${appVersion?.latestVersion ?? 'latest'} and restart DockWatch? The UI is unavailable for a few seconds; your stacks keep running.`}
        confirmLabel="Update now"
        confirmTone="primary"
        onCancel={() => setSelfUpdateConfirm(false)}
        onConfirm={startSelfUpdate}
      />
    </aside>
  );
}
