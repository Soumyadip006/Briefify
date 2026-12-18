import { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  LogOut,
  Mail,
  Sparkles,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import BriefiFyLogo3D from './BriefiFyLogo3D';
import { soundFx } from '../utils/soundFx';

export function getUserInitials(displayName = '', email = '') {
  const parts = String(displayName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  if (parts.length === 1 && parts[0].length > 0) {
    return parts[0][0].toUpperCase();
  }
  const mailChar = String(email || '').trim()[0];
  return mailChar ? mailChar.toUpperCase() : 'U';
}

export default function AuthModal({
  open,
  user,
  demoCredentials = { email: 'supernova123@briefify.app', password: 'Obscura' },
  onClose,
  onAuthRequest,
  onLogout,
}) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      // Wipe sensitive credential inputs from React state as soon as modal closes
      setPassword('');
      setShowPassword(false);
      setErrorMsg('');
      return undefined;
    }
    setErrorMsg('');
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => () => {
    setPassword('');
    setShowPassword(false);
  }, []);

  if (!open) return null;

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setPassword('');
    setShowPassword(false);
    setErrorMsg('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setShowPassword(false);
    setSubmitting(true);
    try {
      await onAuthRequest(mode, {
        email: email.trim(),
        displayName: displayName.trim(),
        password,
      });
      setPassword('');
      setDisplayName('');
      onClose?.();
    } catch (err) {
      setErrorMsg(err.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async () => {
    soundFx.playButtonTap();
    setMode('login');
    // Do not copy demo credentials into controlled <input> state so password managers never save them
    setEmail('');
    setPassword('');
    setDisplayName('');
    setShowPassword(false);
    setErrorMsg('');
    setSubmitting(true);
    try {
      await onAuthRequest('login', {
        email: demoCredentials.email,
        password: demoCredentials.password,
      });
      onClose?.();
    } catch (err) {
      setErrorMsg(err.message || 'Demo login failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="auth-modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="auth-modal-card" role="dialog" aria-modal="true" aria-label="Profile Account">
        <div className="auth-modal-head">
          <div className="auth-modal-brand">
            <BriefiFyLogo3D size={38} />
            <div>
              <h2 className="auth-modal-title">{user ? 'Your Profile' : 'Briefify Profile'}</h2>
              <p className="auth-modal-sub">
                {user ? 'Your saved briefs are isolated to this account.' : 'Sign in to isolate your saved briefs privately.'}
              </p>
            </div>
          </div>
          <button type="button" className="mini-btn" aria-label="Close account modal" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        {user ? (
          <div className="auth-signedin-box">
            <div className="auth-user-card">
              <div className="auth-avatar">
                {user.isDemo ? (
                  <span className="auth-avatar-demo">DEMO</span>
                ) : (
                  <span className="auth-avatar-initials">
                    {getUserInitials(user.displayName, user.email)}
                  </span>
                )}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div className="auth-user-name">
                  <span>{user.isDemo ? 'DEMO' : user.displayName}</span>
                </div>
                <div className="auth-user-email">{user.email}</div>
              </div>
            </div>

            <div className="auth-actions-row">
              <button
                type="button"
                className="btn"
                style={{ flex: 1, justifyContent: 'center' }}
                onClick={async () => {
                  soundFx.playSelectChime();
                  setSubmitting(true);
                  await onLogout?.();
                  setSubmitting(false);
                  onClose?.();
                }}
                disabled={submitting}
              >
                <LogOut size={14} />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Demo Account Credentials Box (always visible for easy testing) */}
            <div className="demo-creds-box">
              <div className="demo-creds-head">
                <Sparkles size={13} color="#5eead4" />
                <span>Demo Account</span>
              </div>
              <div className="demo-creds-grid">
                <div>
                  <span className="demo-cred-k">Email</span>
                  <code className="demo-cred-v">{demoCredentials.email}</code>
                </div>
                <div>
                  <span className="demo-cred-k">Password</span>
                  <code className="demo-cred-v">{demoCredentials.password}</code>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-emerald demo-login-btn"
                disabled={submitting}
                onClick={handleDemoLogin}
              >
                <LogIn size={13} />
                <span>{submitting ? 'Signing in...' : '1-Click Demo Login'}</span>
              </button>
            </div>

            <div className="auth-tabs-row" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                className={`auth-tab-btn ${mode === 'login' ? 'active' : ''}`}
                onClick={() => switchMode('login')}
              >
                <LogIn size={13} />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                className={`auth-tab-btn ${mode === 'register' ? 'active' : ''}`}
                onClick={() => switchMode('register')}
              >
                <UserPlus size={13} />
                <span>Create Account</span>
              </button>
            </div>

            <form className="auth-form" method="post" autoComplete="on" onSubmit={handleSubmit}>
              {mode === 'register' && (
                <label className="auth-field" htmlFor="auth-display-name">
                  <span>Display Name</span>
                  <div className="auth-input-wrap">
                    <User size={13} color="#94a3b8" />
                    <input
                      id="auth-display-name"
                      name="name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={40}
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Alex Rivera"
                    />
                  </div>
                </label>
              )}

              <label className="auth-field" htmlFor="auth-email">
                <span>Email</span>
                <div className="auth-input-wrap">
                  <Mail size={13} color="#94a3b8" />
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    required
                    maxLength={190}
                    autoComplete={mode === 'register' ? 'email' : 'username'}
                    spellCheck={false}
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>
              </label>

              <label className="auth-field" htmlFor="auth-password">
                <span>Password</span>
                <div className="auth-input-wrap">
                  <KeyRound size={13} color="#94a3b8" />
                  <input
                    id="auth-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={mode === 'register' ? 8 : 1}
                    maxLength={128}
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    spellCheck={false}
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </label>

              {errorMsg && <div className="auth-error-msg">{errorMsg}</div>}

              <button
                type="submit"
                className="btn btn-primary auth-submit-btn"
                disabled={submitting}
                onClick={() => soundFx.playButtonTap()}
              >
                {mode === 'register' ? <UserPlus size={14} /> : <LogIn size={14} />}
                <span>
                  {submitting
                    ? 'Please wait...'
                    : mode === 'register'
                    ? 'Create Private Account'
                    : 'Sign In'}
                </span>
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
