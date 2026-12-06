import React, { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import { toast } from 'react-hot-toast';

const AuthFlow = () => {
  const [step, setStep] = useState('login'); // login, register_select, register, password, program
  const [registrationType, setRegistrationType] = useState('general'); // general, supernatural, theology
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Login states
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginAttempts, setLoginAttempts] = useState(0);
  const [loginCooldown, setLoginCooldown] = useState(0);

  // Password reset request states
  const [resetEmail, setResetEmail] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetCooldown, setResetCooldown] = useState(0);

  // Register states
  const [regFullName, setRegFullName] = useState('');
  const [regMatriculation, setRegMatriculation] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');

  // Application Form States
  const [programmeApplied, setProgrammeApplied] = useState('');
  const [telephone, setTelephone] = useState('');
  const [address, setAddress] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [occupation, setOccupation] = useState('');
  const [highestQualification, setHighestQualification] = useState('');
  const [churchAttended, setChurchAttended] = useState('');
  const [reasonForApplication, setReasonForApplication] = useState('');
  const [twoReferees, setTwoReferees] = useState('');
  const [waterBaptismDesc, setWaterBaptismDesc] = useState('');
  const [holyGhostBaptism, setHolyGhostBaptism] = useState('');
  const [researchInterest, setResearchInterest] = useState('');
  const [sponsorshipDetails, setSponsorshipDetails] = useState('');
  const [courseOfSelection, setCourseOfSelection] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [avatarFile, setAvatarFile] = useState(null);

  const [matricLoading, setMatricLoading] = useState(false);
  const [matricHint, setMatricHint] = useState('');
  const [regProgram, setRegProgram] = useState('multi-semester');

  const { user, profile, loading, error: profileError, isPasswordRecovery } = useAuth();
  const navigate = useNavigate();

  const extractCycleYear = (cycleName) => {
    if (!cycleName) return String(new Date().getFullYear());
    const str = String(cycleName).trim();
    const fourDigitMatch = str.match(/\b(\d{4})\b/);
    if (fourDigitMatch) return fourDigitMatch[1];
    const twoDigitPairMatch = str.match(/\b(\d{2})\s*[/-]\s*(\d{2})\b/);
    if (twoDigitPairMatch) return `20${twoDigitPairMatch[1]}`;
    const twoDigitMatch = str.match(/\b(\d{2})\b/);
    if (twoDigitMatch) return `20${twoDigitMatch[1]}`;
    return String(new Date().getFullYear());
  };

  const generateMatric = async () => {
    setMatricLoading(true);
    setMatricHint('');
    let year = String(new Date().getFullYear());
    try {
      const { data: activeCohorts } = await supabase
        .from('academic_years')
        .select('name')
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(1);
      if (activeCohorts && activeCohorts.length > 0 && activeCohorts[0].name) {
        year = extractCycleYear(activeCohorts[0].name);
      }
    } catch (err) {
      console.warn('Could not read active cycle year for matriculation:', err);
    }

    const prefixMap = { 
      'ZIBI STEP': 'ZS', 
      'ZIBI REGULAR': 'ZR', 
      'School of Supernatural - Basic Studies': 'SSB',
      'School of Supernatural - Advanced Studies': 'SSA',
      'Other': 'ZBI' 
    };
    const prefix = prefixMap[programmeApplied] || prefixMap[courseOfSelection] || 'ZBI';
    const randomId = crypto.randomUUID().split('-')[0].toUpperCase();
    setRegMatriculation(`${prefix}-${year}-${randomId}`);
    setMatricLoading(false);
  };

  const handleMatricClick = () => {
    if (!programmeApplied && !courseOfSelection) {
      setMatricHint('Please select your Programme and Course of Selection first.');
      return;
    }
    if (registrationType !== 'supernatural' && !programmeApplied) {
      setMatricHint('Please select your Programme first.');
      return;
    }
    if (!courseOfSelection) {
      setMatricHint('Please select your Course of Selection first.');
      return;
    }
    generateMatric();
  };

  useEffect(() => {
    setRegMatriculation('');
  }, [programmeApplied, courseOfSelection]);

  useEffect(() => {
    if (programmeApplied === 'ZIBI STEP') {
      setCourseOfSelection('ZIBI - Leadership Refresher Course');
    } else if (programmeApplied === 'ZIBI REGULAR' && courseOfSelection === 'ZIBI - Leadership Refresher Course') {
      setCourseOfSelection('');
    }
  }, [programmeApplied]);

  // Auto-redirect if already logged in (unless recovering password)
  useEffect(() => {
    if (loading) return;

    if (isPasswordRecovery) {
      navigate('/reset-password', { replace: true });
      return;
    }

    if (user && profile) {
      if (profile.role === 'candidate' && profile.is_active !== true) {
        setErrorMsg("Account Inactive: Please contact the school registrar to activate your account.");
        setIsLoggingIn(false);
        supabase.auth.signOut();
        return;
      }
      if (profile.role === 'superadmin') navigate('/admin');
      else if (profile.role === 'examiner') navigate('/examiner');
      else if (profile.role === 'candidate') {
        if (!profile.program_type) {
          setStep('program');
        } else {
          navigate('/student');
        }
      }
    } else if (user && !profile && !loading) {
      setIsLoggingIn(false);
      if (profileError) {
        setErrorMsg(`Profile Error: ${profileError}`);
      } else {
        setErrorMsg("Your account profile could not be found. Please contact the registrar.");
      }
    }
  }, [user, profile, loading, profileError, isPasswordRecovery, navigate]);

  useEffect(() => {
    if (loginCooldown > 0) {
      const t = setInterval(() => setLoginCooldown(c => Math.max(0, c - 1)), 1000);
      return () => clearInterval(t);
    }
  }, [loginCooldown]);

  useEffect(() => {
    if (resetCooldown > 0) {
      const t = setInterval(() => setResetCooldown(c => Math.max(0, c - 1)), 1000);
      return () => clearInterval(t);
    }
  }, [resetCooldown]);

  const handleForgotPasswordSubmit = async (e) => {
    e.preventDefault();
    if (resetCooldown > 0) {
      toast.error(`Please wait ${resetCooldown}s before requesting another reset link.`);
      return;
    }
    const cleanEmail = resetEmail.trim().toLowerCase();
    if (!cleanEmail) {
      toast.error('Please enter your email address.');
      return;
    }

    setResetLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${window.location.origin}/reset-password`
    });

    if (error && (error.status === 429 || /rate limit|too many/i.test(error.message || ''))) {
      toast.error('Too many reset requests. Please wait a moment and try again.');
      setResetLoading(false);
      return;
    }

    setResetSent(true);
    setResetCooldown(60);
    setResetLoading(false);
    toast.success('If an account exists for that email, a reset link has been sent.');
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (loginCooldown > 0) {
      toast.error(`Too many attempts. Wait ${loginCooldown}s before trying again.`);
      return;
    }
    setIsLoggingIn(true);
    setErrorMsg('');

    const { error } = await supabase.auth.signInWithPassword({
      email: loginEmail,
      password: loginPassword,
    });

    if (error) {
      const newCount = loginAttempts + 1;
      setLoginAttempts(newCount);
      const delay = Math.min(Math.pow(2, newCount) * 2, 120);
      setLoginCooldown(delay);
      toast.error(error.message);
      setIsLoggingIn(false);
    }
    // On success, useEffect will redirect
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    if (regPassword !== regConfirmPassword) {
      return toast.error("Passwords do not match");
    }
    setIsLoggingIn(true);

    const { data, error } = await supabase.auth.signUp({
      email: regEmail,
      password: regPassword,
    });

    if (error) {
      toast.error(error.message);
      setIsLoggingIn(false);
    } else if (data?.user) {
      // Upload avatar if exists
      let uploadedAvatarUrl = null;
      if (avatarFile) {
        const validTypes = ['image/png', 'image/jpeg', 'image/webp'];
        if (!validTypes.includes(avatarFile.type)) {
          toast.error('Only PNG, JPEG, and WebP images are allowed.');
          setIsLoggingIn(false);
          return;
        }
        if (avatarFile.size > 2 * 1024 * 1024) {
          toast.error('Image must be less than 2MB.');
          setIsLoggingIn(false);
          return;
        }
        const fileExt = avatarFile.name.split('.').pop();
        const fileName = `${data.user.id}-${Math.random()}.${fileExt}`;
        const { error: uploadError } = await supabase.storage.from('avatars').upload(fileName, avatarFile);
        if (!uploadError) {
          const { data: publicUrlData } = supabase.storage.from('avatars').getPublicUrl(fileName);
          uploadedAvatarUrl = publicUrlData.publicUrl;
        }
      }

      // Automatically assign candidate to the latest active academic year cycle
      let defaultCohortId = null;
      try {
        const { data: activeCohorts } = await supabase
          .from('academic_years')
          .select('id')
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(1);
        if (activeCohorts && activeCohorts.length > 0) {
          defaultCohortId = activeCohorts[0].id;
        }
      } catch (err) {
        console.warn('Could not determine active cohort for new registrant:', err);
      }

      // Insert profile
      const { error: profileError } = await supabase.from('profiles').insert({
        id: data.user.id,
        email: regEmail,
        full_name: regFullName,
        matriculation_number: regMatriculation,
        role: 'candidate',
        is_active: false,
        cohort_id: defaultCohortId,
        program_type: (courseOfSelection.includes('PGD') || courseOfSelection.includes('Diploma') || courseOfSelection.includes('Certificate')) ? 'multi-semester' : 'stretch',
        programme_applied: programmeApplied,
        telephone: telephone,
        address: address,
        date_of_birth: dateOfBirth,
        occupation: occupation,
        highest_qualification: highestQualification,
        church_attended: churchAttended,
        reason_for_application: reasonForApplication,
        two_referees: twoReferees,
        water_baptism_desc: waterBaptismDesc,
        holy_ghost_baptism: holyGhostBaptism,
        research_interest: researchInterest,
        sponsorship_details: sponsorshipDetails,
        course_of_selection: courseOfSelection,
        avatar_url: uploadedAvatarUrl,
        registration_type: registrationType
      });

      if (profileError) {
        toast.error(profileError.message);
        setIsLoggingIn(false);
      } else {
        await supabase.auth.signOut(); // Prevent auto-login
        toast.success("Application submitted successfully!");
        setStep('program'); // Or whatever the final step is in this component
        setIsLoggingIn(false);
      }
      // On success, useEffect will pick up the new user session but step will be 'program'
    }
  };

  const handleProgramSubmit = async (e) => {
    e.preventDefault();
    setIsLoggingIn(true);
    const { error } = await supabase.from('profiles').update({ program_type: regProgram }).eq('id', user.id);
    if (error) {
      toast.error(error.message);
      setIsLoggingIn(false);
    } else {
      window.location.href = '/student'; // Reload to fetch fresh profile
    }
  };

  return (
    <main className="login-wrapper">
      <div className="glass-panel login-card">
        {step === 'forgot_password' ? (
          <>
            <header className="login-header">
              <h2>Reset Passphrase</h2>
              <p>Enter your registered email to receive a secure, single-use reset link.</p>
            </header>
            {resetSent && (
              <div style={{
                padding: '1rem',
                background: 'rgba(197, 160, 89, 0.1)',
                border: '1px solid var(--accent-gold)',
                borderRadius: '6px',
                marginBottom: '1.5rem',
                color: 'var(--text-ivory)',
                fontSize: '0.88rem',
                lineHeight: 1.5,
                textAlign: 'center'
              }}>
                If an account exists for <strong>{resetEmail}</strong>, a password reset link has been sent. Check your inbox and spam folder.
              </div>
            )}
            <form className="login-form" onSubmit={handleForgotPasswordSubmit}>
              <div className="input-group">
                <label>Registered Email</label>
                <input
                  type="email"
                  placeholder="Enter your email"
                  disabled={resetLoading}
                  value={resetEmail}
                  onChange={e => setResetEmail(e.target.value)}
                  required
                />
              </div>
              <br />
              <button
                type="submit"
                className="btn-premium primary login-btn"
                disabled={resetLoading || resetCooldown > 0}
                style={{ opacity: resetLoading || resetCooldown > 0 ? 0.7 : 1, cursor: resetLoading ? 'wait' : 'pointer' }}
              >
                {resetLoading
                  ? 'Sending Link…'
                  : resetCooldown > 0
                    ? `Resend Available in ${resetCooldown}s`
                    : resetSent
                      ? 'Resend Reset Link'
                      : 'Send Reset Link'}
              </button>
            </form>
            <footer className="login-footer">
              <button
                type="button"
                onClick={() => { setStep('login'); setResetSent(false); }}
                className="btn-premium secondary"
                style={{ width: '100%' }}
              >
                Back to Login
              </button>
            </footer>
          </>
        ) : (
          <>
            <header className="login-header">
              <h2>Portal Access</h2>
              <p>Authorized personnel and registered students only.</p>
            </header>
            <form className="login-form" onSubmit={handleLoginSubmit}>
              {errorMsg && (
                <div style={{ color: '#ff4d4f', background: 'rgba(255,77,79,0.1)', padding: '1rem', borderRadius: '4px', marginBottom: '1.5rem', fontSize: '0.9rem', border: '1px solid rgba(255,77,79,0.2)', textAlign: 'center', lineHeight: '1.4' }}>
                  <strong>⚠️ {errorMsg}</strong>
                </div>
              )}
              <div className="input-group">
                <label>Email</label>
                <input
                  type="email"
                  placeholder="Enter your email"
                  disabled={isLoggingIn}
                  value={loginEmail}
                  onChange={e => setLoginEmail(e.target.value)}
                  required
                />
              </div>
              <div className="input-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                  <label style={{ marginBottom: 0 }}>Passphrase</label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(loginEmail);
                      setResetSent(false);
                      setErrorMsg('');
                      setStep('forgot_password');
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--accent-gold)',
                      fontSize: '0.78rem',
                      cursor: 'pointer',
                      textDecoration: 'underline',
                      padding: 0
                    }}
                  >
                    Forgot Passphrase?
                  </button>
                </div>
                <input
                  type="password"
                  placeholder="••••••••••••"
                  disabled={isLoggingIn}
                  value={loginPassword}
                  onChange={e => setLoginPassword(e.target.value)}
                  required
                />
              </div>
              <br />

              <button
                type="submit"
                className="btn-premium primary login-btn"
                disabled={isLoggingIn}
                style={{ opacity: isLoggingIn ? 0.7 : 1, cursor: isLoggingIn ? 'wait' : 'pointer' }}
              >
                {isLoggingIn ? (
                  <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                    <svg viewBox="0 0 50 50" style={{ width: '1.2rem', height: '1.2rem', animation: 'spin 1s linear infinite' }}>
                      <circle cx="25" cy="25" r="20" fill="none" stroke="currentColor" strokeWidth="4" strokeDasharray="31.4 31.4" strokeLinecap="round"></circle>
                    </svg>
                    Authenticating...
                  </span>
                ) : "Authenticate"}
              </button>
            </form>
            <footer className="login-footer">
              <button onClick={() => navigate('/register')} className="btn-premium secondary" style={{ width: '100%', marginBottom: '1rem' }}>Register New Account</button>
              <button onClick={() => navigate('/staff/register')} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '0.8rem', cursor: 'pointer', textDecoration: 'underline' }}>Staff Registration</button>
            </footer>
          </>
        )}
      </div>
    </main>
  );
};

export default AuthFlow;
