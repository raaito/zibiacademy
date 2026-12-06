import React, { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { useAuth } from '../context/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { toast } from 'react-hot-toast';

const ResetPasswordFlow = () => {
  const { user, loading, isPasswordRecovery, clearPasswordRecovery } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resetComplete, setResetComplete] = useState(false);

  // Request-link state when navigated from Login or when link is missing/expired
  const [requestEmail, setRequestEmail] = useState(() => location.state?.email || '');
  const [requestSent, setRequestSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [urlError] = useState(() => {
    if (typeof window === 'undefined') return '';
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const queryParams = new URLSearchParams(window.location.search);
    const errDesc =
      hashParams.get('error_description') ||
      queryParams.get('error_description') ||
      hashParams.get('error') ||
      queryParams.get('error');
    return errDesc ? errDesc.replace(/\+/g, ' ') : '';
  });

  useEffect(() => {
    if (cooldown > 0) {
      const t = setInterval(() => setCooldown(c => Math.max(0, c - 1)), 1000);
      return () => clearInterval(t);
    }
  }, [cooldown]);

  const handlePasswordUpdate = async (e) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      return toast.error('Passphrase must be at least 8 characters long.');
    }
    if (newPassword !== confirmPassword) {
      return toast.error('Passphrases do not match.');
    }

    setIsSubmitting(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });

    if (error) {
      toast.error(error.message);
      setIsSubmitting(false);
      return;
    }

    // Clear URL tokens, recovery flag, and sign out so user logs in fresh
    window.history.replaceState(null, '', '/reset-password');
    clearPasswordRecovery();
    localStorage.removeItem('zibi_session_token');
    await supabase.auth.signOut();

    setResetComplete(true);
    setIsSubmitting(false);
    toast.success('Passphrase updated successfully!');
  };

  const handleRequestNewLink = async (e) => {
    e.preventDefault();
    if (cooldown > 0) {
      return toast.error(`Please wait ${cooldown}s before requesting another link.`);
    }
    const cleanEmail = requestEmail.trim().toLowerCase();
    if (!cleanEmail) {
      return toast.error('Please enter your email address.');
    }

    setIsSubmitting(true);
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${window.location.origin}/reset-password`
    });

    if (error && (error.status === 429 || /rate limit|too many/i.test(error.message || ''))) {
      toast.error('Too many reset requests. Please wait a moment before trying again.');
      setIsSubmitting(false);
      return;
    }

    setRequestSent(true);
    setCooldown(60);
    setIsSubmitting(false);
    toast.success('If an account exists for that email, a reset link has been sent.');
  };

  if (loading) {
    return (
      <main className="login-wrapper">
        <div className="glass-panel login-card" style={{ textAlign: 'center', padding: '3rem' }}>
          <p style={{ color: 'var(--text-muted)' }}>Verifying recovery link…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="login-wrapper">
      <div className="glass-panel login-card">
        {resetComplete ? (
          <>
            <header className="login-header">
              <h2>Passphrase Updated</h2>
              <p>Your account passphrase has been securely changed.</p>
            </header>
            <div style={{
              padding: '1.25rem',
              background: 'rgba(0, 204, 102, 0.08)',
              border: '1px solid rgba(0, 204, 102, 0.4)',
              borderRadius: '6px',
              marginBottom: '1.5rem',
              textAlign: 'center',
              color: 'var(--text-ivory)',
              fontSize: '0.9rem',
              lineHeight: 1.5
            }}>
              You can now return to login with your new passphrase (or finish registering for a new program if you are a returning student).
            </div>
            <footer className="login-footer">
              <button onClick={() => navigate('/')} className="btn-premium primary" style={{ width: '100%', marginBottom: '0.75rem' }}>
                Go to Login
              </button>
              <button onClick={() => navigate('/register')} className="btn-premium secondary" style={{ width: '100%' }}>
                Go to Registration
              </button>
            </footer>
          </>
        ) : user && (isPasswordRecovery || !urlError) ? (
          <>
            <header className="login-header">
              <h2>Set New Passphrase</h2>
              <p>Enter a new passphrase for <strong>{user.email}</strong>.</p>
            </header>
            <form className="login-form" onSubmit={handlePasswordUpdate}>
              <div className="input-group">
                <label>New Passphrase (min. 8 characters)</label>
                <input
                  type="password"
                  placeholder="••••••••••••"
                  minLength={8}
                  required
                  disabled={isSubmitting}
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                />
              </div>
              <div className="input-group">
                <label>Confirm New Passphrase</label>
                <input
                  type="password"
                  placeholder="••••••••••••"
                  minLength={8}
                  required
                  disabled={isSubmitting}
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                />
              </div>
              <br />
              <button
                type="submit"
                className="btn-premium primary login-btn"
                disabled={isSubmitting}
                style={{ opacity: isSubmitting ? 0.7 : 1, cursor: isSubmitting ? 'wait' : 'pointer' }}
              >
                {isSubmitting ? 'Updating Passphrase…' : 'Update Passphrase'}
              </button>
            </form>
            <footer className="login-footer">
              <button
                type="button"
                onClick={async () => {
                  clearPasswordRecovery();
                  await supabase.auth.signOut();
                  navigate('/');
                }}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '0.85rem', cursor: 'pointer', textDecoration: 'underline' }}
              >
                Cancel and Return to Login
              </button>
            </footer>
          </>
        ) : (
          <>
            <header className="login-header">
              <h2>{urlError ? 'Reset Link Expired or Invalid' : 'Reset Passphrase'}</h2>
              <p>
                {urlError
                  ? 'Please request a fresh password reset link below.'
                  : 'Enter your registered email to receive a secure, single-use reset link.'}
              </p>
            </header>
            {urlError && (
              <div style={{
                color: '#ff4d4f',
                background: 'rgba(255,77,79,0.1)',
                padding: '0.9rem',
                borderRadius: '4px',
                marginBottom: '1.25rem',
                fontSize: '0.85rem',
                border: '1px solid rgba(255,77,79,0.25)',
                textAlign: 'center'
              }}>
                {urlError}
              </div>
            )}
            {requestSent && (
              <div style={{
                padding: '1rem',
                background: 'rgba(197, 160, 89, 0.1)',
                border: '1px solid var(--accent-gold)',
                borderRadius: '6px',
                marginBottom: '1.25rem',
                textAlign: 'center',
                color: 'var(--text-ivory)',
                fontSize: '0.88rem',
                lineHeight: 1.5
              }}>
                If an account exists for <strong>{requestEmail}</strong>, a reset link has been sent. Please check your inbox and spam folder.
              </div>
            )}
            <form className="login-form" onSubmit={handleRequestNewLink}>
              <div className="input-group">
                <label>Registered Email Address</label>
                <input
                  type="email"
                  placeholder="Enter your email"
                  required
                  disabled={isSubmitting}
                  value={requestEmail}
                  onChange={e => setRequestEmail(e.target.value)}
                />
              </div>
              <br />
              <button
                type="submit"
                className="btn-premium primary login-btn"
                disabled={isSubmitting || cooldown > 0}
                style={{ opacity: isSubmitting || cooldown > 0 ? 0.7 : 1, cursor: isSubmitting ? 'wait' : 'pointer' }}
              >
                {isSubmitting
                  ? 'Sending Link…'
                  : cooldown > 0
                    ? `Resend Available in ${cooldown}s`
                    : requestSent
                      ? 'Resend Reset Link'
                      : 'Send Reset Link'}
              </button>
            </form>
            <footer className="login-footer">
              <button onClick={() => navigate('/')} className="btn-premium secondary" style={{ width: '100%' }}>
                Back to Login
              </button>
            </footer>
          </>
        )}
      </div>
    </main>
  );
};

export default ResetPasswordFlow;
