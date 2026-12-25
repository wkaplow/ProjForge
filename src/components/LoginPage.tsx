import { AlertCircle, Eye, EyeOff, Lock, LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { USER_ACCESS_ROLE_META, UserAccessRole } from '../types/requirements';
import { TenicaLogo } from './BrandMark';

interface LoginPageProps {
  setupRequired: boolean;
  loading: boolean;
  connectionError: string | null;
  onRetryConnection: () => void;
  onLogin: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  onSetupAdmin: (input: {
    name: string;
    email: string;
    password: string;
    jobTitle?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

const ROLE_ORDER: UserAccessRole[] = [
  'administrator',
  'project_owner',
  'developer',
  'read_only',
];

export function LoginPage({
  setupRequired,
  loading,
  connectionError,
  onRetryConnection,
  onLogin,
  onSetupAdmin,
}: LoginPageProps) {
  const [name, setName] = useState('');
  const [jobTitle, setJobTitle] = useState('Program Administrator');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setSubmitting(true);
    const res = await onLogin(email.trim(), password);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Unable to sign in.');
    }
  };

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.trim()) {
      setError('Please enter an administrator email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    const res = await onSetupAdmin({
      name: name.trim(),
      email: email.trim(),
      password,
      jobTitle: jobTitle.trim() || 'System Administrator',
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Failed to create administrator account.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand & Access Role Architecture Panel */}
      <aside className="lg:w-[440px] xl:w-[480px] bg-black text-white border-b lg:border-b-0 lg:border-r border-neutral-800 px-8 py-10 flex flex-col justify-between shrink-0">
        <div>
          <div className="bg-white rounded-lg px-4 py-3 inline-flex items-center">
            <TenicaLogo className="h-8 w-auto" />
          </div>

          <div className="mt-8">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-400">
              ProjForge Workspace
            </p>
            <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Requirements &amp; Release Control
            </h1>
            <p className="mt-3 text-sm text-neutral-400 leading-relaxed">
              Sign in with your organization account to manage requirements, user stories,
              releases, and delivery dependencies across your assigned projects.
            </p>
          </div>

          {/* Defined Roles Overview */}
          <div className="mt-8 pt-6 border-t border-neutral-800">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-400">
              Defined Access Roles
            </h2>
            <dl className="mt-4 space-y-3.5">
              {ROLE_ORDER.map((roleKey) => {
                const meta = USER_ACCESS_ROLE_META[roleKey];
                return (
                  <div
                    key={roleKey}
                    className="border-l-2 border-neutral-800 pl-3.5 hover:border-brand-500 transition-colors"
                  >
                    <dt className="text-xs font-semibold text-white">{meta.label}</dt>
                    <dd className="mt-0.5 text-xs text-neutral-400 leading-relaxed">
                      {meta.description}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        </div>

        <div className="mt-10 pt-5 border-t border-neutral-900 flex items-center justify-between text-[11px] text-neutral-500">
          <span>TENICA Global Solutions</span>
          <span className="font-mono">SQLite Role-Enforced</span>
        </div>
      </aside>

      {/* Right Authentication Form Surface */}
      <main className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="h-1 bg-brand-600" />

          <div className="p-7 sm:p-8">
            {loading ? (
              <div className="py-12 text-center">
                <div className="mx-auto w-8 h-8 border-2 border-slate-200 border-t-brand-600 rounded-full animate-spin" />
                <p className="mt-4 text-xs font-medium text-slate-600">
                  Checking workspace authentication...
                </p>
              </div>
            ) : connectionError ? (
              <div className="py-4 space-y-4">
                <div className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{connectionError}</span>
                </div>
                <button
                  type="button"
                  onClick={onRetryConnection}
                  className="w-full py-2.5 px-4 text-xs font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors"
                >
                  Retry Connection
                </button>
              </div>
            ) : setupRequired ? (
              <div>
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-brand-50 text-brand-700 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Initial Administrator Setup
                    </h2>
                    <p className="text-xs text-slate-500">
                      Create the first Administrator account to secure this workspace.
                    </p>
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="mt-5 flex items-start gap-2 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleSetupSubmit} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="setup-name"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Full Name *
                    </label>
                    <input
                      id="setup-name"
                      type="text"
                      required
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g., Maya Lin"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="setup-email"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Administrator Email *
                    </label>
                    <input
                      id="setup-email"
                      type="email"
                      required
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@company.com"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="setup-title"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Title / Function
                    </label>
                    <input
                      id="setup-title"
                      type="text"
                      value={jobTitle}
                      onChange={(e) => setJobTitle(e.target.value)}
                      placeholder="Program Administrator"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="setup-password"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Password * (min 8 characters)
                    </label>
                    <div className="relative">
                      <input
                        id="setup-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a strong password"
                        className="w-full pl-3 pr-10 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="setup-confirm"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Confirm Password *
                    </label>
                    <input
                      id="setup-confirm"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-600"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full mt-2 inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    <UserPlus className="w-4 h-4" />
                    {submitting ? 'Creating Administrator...' : 'Create Administrator & Sign In'}
                  </button>
                </form>

                <p className="mt-5 text-[11px] text-slate-500 leading-relaxed">
                  Once signed in, open <strong className="text-slate-700">Team &amp; Database</strong> to
                  create additional Administrator, Project Owner, Developer, and Read Only user accounts.
                </p>
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Sign in to ProjForge
                    </h2>
                    <p className="text-xs text-slate-500">
                      Enter your credentials to access your assigned projects.
                    </p>
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="mt-5 flex items-start gap-2 px-3.5 py-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Email Address
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      required
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full pl-3 pr-10 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full mt-2 inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-60 rounded-lg transition-colors"
                  >
                    <LogIn className="w-4 h-4" />
                    {submitting ? 'Signing In...' : 'Sign In'}
                  </button>
                </form>

                <p className="mt-5 text-[11px] text-slate-500 leading-relaxed">
                  Need an account or project assignment? Contact your workspace Administrator.
                </p>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
