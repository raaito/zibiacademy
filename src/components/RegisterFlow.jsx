import React, { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { useAuth } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import { toast } from 'react-hot-toast';

const RegisterFlow = () => {
  const [step, setStep] = useState('register_select'); // register_select, register, password, program
  const [registrationType, setRegistrationType] = useState('general'); // general, supernatural, theology
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  // Register states
  const [regFullName, setRegFullName] = useState('');
  const [regMatriculation, setRegMatriculation] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regProgram, setRegProgram] = useState('multi-semester');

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
  const [ssnEdition, setSsnEdition] = useState('');
  const [ssnProgramDetail, setSsnProgramDetail] = useState('');
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [avatarFile, setAvatarFile] = useState(null);

  const [matricLoading, setMatricLoading] = useState(false);
  const [matricHint, setMatricHint] = useState('');
  const [existingAccountDetected, setExistingAccountDetected] = useState(false);
  const [resetSending, setResetSending] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [resetCooldown, setResetCooldown] = useState(0);

  const { user, profile } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (resetCooldown > 0) {
      const t = setInterval(() => setResetCooldown(c => Math.max(0, c - 1)), 1000);
      return () => clearInterval(t);
    }
  }, [resetCooldown]);

  const handleReturningResetEmail = async () => {
    if (resetCooldown > 0) {
      toast.error(`Please wait ${resetCooldown}s before requesting another link.`);
      return;
    }
    const cleanEmail = regEmail.trim().toLowerCase();
    if (!cleanEmail) return;

    setResetSending(true);
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${window.location.origin}/reset-password`
    });
    if (error && (error.status === 429 || /rate limit|too many/i.test(error.message || ''))) {
      toast.error('Too many reset requests. Please wait a moment and try again.');
      setResetSending(false);
      return;
    }
    setResetSent(true);
    setResetCooldown(60);
    setResetSending(false);
    toast.success('Reset link sent! Check your email to set a new passphrase, then return here.');
  };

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
      'School of Supernatural - Full-Time Program': 'SSF',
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

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    if (!existingAccountDetected && regPassword !== regConfirmPassword) {
      return toast.error("Passwords do not match");
    }
    setIsLoggingIn(true);

    const resolvedProgrammeApplied = registrationType === 'supernatural'
      ? [ssnEdition, ssnProgramDetail].filter(Boolean).join(' — ')
      : programmeApplied;
    const resolvedProgramType = (courseOfSelection.includes('PGD') || courseOfSelection.includes('Diploma') || courseOfSelection.includes('Certificate'))
      ? 'multi-semester'
      : 'stretch';

    const getDefaultCohortId = async () => {
      try {
        const { data: activeCohorts } = await supabase
          .from('academic_years')
          .select('id')
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(1);
        if (activeCohorts && activeCohorts.length > 0) {
          return activeCohorts[0].id;
        }
      } catch (err) {
        console.warn('Could not determine active cohort for registrant:', err);
      }
      return null;
    };

    const uploadAvatarForUser = async (uid) => {
      if (!avatarFile) return null;
      const fileExt = avatarFile.name.split('.').pop();
      const fileName = `${uid}-${Math.random()}.${fileExt}`;
      const { error: uploadError } = await supabase.storage.from('avatars').upload(fileName, avatarFile);
      if (!uploadError) {
        const { data: publicUrlData } = supabase.storage.from('avatars').getPublicUrl(fileName);
        return publicUrlData.publicUrl;
      }
      return null;
    };

    const handleReturningEnrollment = async () => {
      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email: regEmail,
        password: regPassword,
      });

      if (signInError || !signInData?.user) {
        setExistingAccountDetected(true);
        if (signInError && /invalid login credentials/i.test(signInError.message)) {
          toast.error('This email is already registered. Please enter your existing account passphrase to enroll in this new program.');
        } else {
          toast.error(signInError?.message || 'Unable to verify existing account.');
        }
        setIsLoggingIn(false);
        return;
      }

      const [uploadedAvatarUrl, defaultCohortId] = await Promise.all([
        uploadAvatarForUser(signInData.user.id),
        getDefaultCohortId()
      ]);

      const { error: enrollError } = await supabase.rpc('enroll_returning_student', {
        p_full_name: regFullName,
        p_matriculation_number: regMatriculation,
        p_cohort_id: defaultCohortId,
        p_program_type: resolvedProgramType,
        p_programme_applied: resolvedProgrammeApplied,
        p_course_of_selection: courseOfSelection,
        p_registration_type: registrationType,
        p_telephone: telephone,
        p_address: address,
        p_date_of_birth: dateOfBirth,
        p_occupation: occupation,
        p_highest_qualification: highestQualification,
        p_church_attended: churchAttended,
        p_reason_for_application: reasonForApplication,
        p_two_referees: twoReferees,
        p_water_baptism_desc: waterBaptismDesc,
        p_holy_ghost_baptism: holyGhostBaptism,
        p_research_interest: researchInterest,
        p_sponsorship_details: sponsorshipDetails,
        p_avatar_url: uploadedAvatarUrl
      });

      await supabase.auth.signOut();

      if (enrollError) {
        const isMissingRpc =
          enrollError.code === 'PGRST202' ||
          enrollError.code === '42883' ||
          /could not find the function/i.test(enrollError.message || '');
        if (isMissingRpc) {
          toast.error('Returning-student enrollment requires the database update SQL to be run by the administrator.');
        } else {
          toast.error(enrollError.message);
        }
        setIsLoggingIn(false);
        return;
      }

      toast.success('New program enrollment submitted! Your previous records remain preserved.');
      setExistingAccountDetected(false);
      setStep('password_finish');
      setIsLoggingIn(false);
    };

    if (existingAccountDetected) {
      await handleReturningEnrollment();
      return;
    }

    const { data, error } = await supabase.auth.signUp({
      email: regEmail,
      password: regPassword,
    });

    const isExistingUser =
      (error && /already registered|already exists|user_already_exists/i.test(error.message || '')) ||
      (!error && data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0);

    if (isExistingUser) {
      await handleReturningEnrollment();
      return;
    }

    if (error) {
      toast.error(error.message);
      setIsLoggingIn(false);
    } else if (data?.user) {
      const [uploadedAvatarUrl, defaultCohortId] = await Promise.all([
        uploadAvatarForUser(data.user.id),
        getDefaultCohortId()
      ]);

      const { error: profileError } = await supabase.from('profiles').insert({
        id: data.user.id,
        email: regEmail,
        full_name: regFullName,
        matriculation_number: regMatriculation,
        role: 'candidate',
        is_active: false,
        cohort_id: defaultCohortId,
        program_type: resolvedProgramType,
        programme_applied: resolvedProgrammeApplied,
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
        // Best-effort insert into student_enrollments history table if installed
        await supabase.from('student_enrollments').insert({
          student_id: data.user.id,
          cohort_id: defaultCohortId,
          matriculation_number: regMatriculation,
          program_type: resolvedProgramType,
          programme_applied: resolvedProgrammeApplied,
          course_of_selection: courseOfSelection,
          registration_type: registrationType,
          semester: 'First',
          is_active: false
        }).then(() => {});

        await supabase.auth.signOut(); // Ensure they are not auto-logged in
        toast.success("Application submitted successfully!");
        setStep('password_finish');
        setIsLoggingIn(false);
      }
    }
  };

  const handleProgramSubmit = (e) => {
    e.preventDefault();
    // This is now redundant but kept as a placeholder if needed
  };

  return (
    <main className="login-wrapper">
      <div className="glass-panel login-card" style={{ maxWidth: step === 'register' ? '800px' : undefined, transition: 'max-width 0.3s ease' }}>

        {step === 'register_select' && (
          <>
            <header className="login-header">
              <h2>Select Application Form</h2>
              <p>Please choose the appropriate registration form for your program.</p>
            </header>
            <div className="login-form">
              <button
                type="button"
                className="btn-premium primary"
                style={{ marginBottom: '1rem', width: '100%', padding: '1rem', fontSize: '1rem' }}
                onClick={() => { setRegistrationType('general'); setStep('register'); setCourseOfSelection(''); setProgrammeApplied(''); setSsnEdition(''); setSsnProgramDetail(''); }}
              >
                ZIBI Application Form 2027
              </button>
              <button
                type="button"
                className="btn-premium primary"
                style={{ marginBottom: '1rem', width: '100%', padding: '1rem', fontSize: '1rem' }}
                onClick={() => { setRegistrationType('supernatural'); setStep('register'); setCourseOfSelection(''); setProgrammeApplied(''); setSsnEdition(''); setSsnProgramDetail(''); }}
              >
                SSN BASIC & ADVANCED (2027 Session)
              </button>
              {/* <button
                type="button"
                className="btn-premium primary"
                style={{ marginBottom: '1rem', width: '100%', padding: '1rem', fontSize: '1rem' }}
                onClick={() => { setRegistrationType('theology'); setStep('register'); }}
              >
                ZIBI - Theology Course - 2027
              </button> */}
              <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', textAlign: 'center', marginTop: '0.5rem', lineHeight: 1.5 }}>
                Returning student? You can apply for a new program using your existing email and account passphrase.
              </p>
            </div>
            <footer className="login-footer">
              <button onClick={() => navigate('/')} className="btn-premium secondary" style={{ width: '100%' }}>Return to Login</button>
            </footer>
          </>
        )}

        {step === 'register' && (
          <>
            <header className="login-header">
              <h2>
                {registrationType === 'general' && 'ZIBI Application Form 2027'}
                {registrationType === 'supernatural' && 'REGISTRATION FOR SSN BASIC & ADVANCED (2027 SESSION)'}
                {/* {registrationType === 'theology' && 'ZIBI - THEOLOGY COURSE - 2027'}  */}
              </h2>
              <p>Please complete your application for admission.</p>
            </header>
            <form className="login-form" onSubmit={(e) => { e.preventDefault(); setStep('password'); }}>

              <h3 style={{ color: 'var(--accent-gold)', marginBottom: '1rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>Personal Information</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '1rem', alignItems: 'flex-start' }}>
                <div className="input-group" style={{ marginBottom: 0 }}>
                  <label>Full Legal Name *</label>
                  <input type="text" placeholder="John Doe" required value={regFullName} onChange={e => setRegFullName(e.target.value)} />
                </div>
                <div className="input-group" style={{ marginBottom: 0 }}>
                  <label>Email *</label>
                  <input type="email" placeholder="j.doe@example.com" required value={regEmail} onChange={e => { setRegEmail(e.target.value); setExistingAccountDetected(false); }} />
                </div>
                <div className="input-group" style={{ marginBottom: 0 }}>
                  <label>Telephone *</label>
                  <input type="tel" required value={telephone} onChange={e => setTelephone(e.target.value)} />
                </div>
                <div className="input-group" style={{ marginBottom: 0 }}>
                  <label>Date of Birth *</label>
                  <DatePicker
                    selected={dateOfBirth ? new Date(dateOfBirth) : null}
                    onChange={(date) => setDateOfBirth(date ? date.toISOString().split('T')[0] : '')}
                    dateFormat="dd MMMM yyyy"
                    showMonthDropdown
                    showYearDropdown
                    dropdownMode="select"
                    maxDate={new Date()}
                    placeholderText="Select date of birth"
                    required
                    wrapperClassName="datepicker-wrapper"
                    className="datepicker-input"
                  />
                </div>
                <div className="input-group" style={{ marginBottom: 0, gridColumn: '1 / -1' }}>
                  <label>Address *</label>
                  <textarea required rows="2" value={address} onChange={e => setAddress(e.target.value)}></textarea>
                </div>
                <div className="input-group" style={{ marginBottom: 0, gridColumn: '1 / -1' }}>
                  <label>Upload Image (Passport) *</label>
                  <input type="file" accept="image/png,image/jpeg,image/webp" required onChange={e => {
                    const file = e.target.files[0];
                    if (file) {
                      const validTypes = ['image/png', 'image/jpeg', 'image/webp'];
                      if (!validTypes.includes(file.type)) {
                        toast.error('Only PNG, JPEG, and WebP images are allowed.');
                        e.target.value = '';
                        return;
                      }
                      if (file.size > 2 * 1024 * 1024) {
                        toast.error('Image must be less than 2MB.');
                        e.target.value = '';
                        return;
                      }
                      setAvatarFile(file);
                    }
                  }} />
                </div>
              </div>

              <h3 style={{ color: 'var(--accent-gold)', margin: '2rem 0 1rem 0', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>Academic & Background</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '1rem', alignItems: 'flex-start' }}>
                <div className="input-group" style={{ marginBottom: 0 }}>
                  <label>Highest Qualification *</label>
                  <select required value={highestQualification} onChange={e => setHighestQualification(e.target.value)}>
                    <option value="">- Select Qualification -</option>
                    <optgroup label="Secondary">
                      <option value="WAEC / SSCE">WAEC / SSCE</option>
                      <option value="NECO">NECO</option>
                      <option value="GCE O-Level">GCE O-Level</option>
                      <option value="GCE A-Level">GCE A-Level</option>
                    </optgroup>
                    <optgroup label="Vocational / Technical">
                      <option value="OND (Ordinary National Diploma)">OND (Ordinary National Diploma)</option>
                      <option value="HND (Higher National Diploma)">HND (Higher National Diploma)</option>
                      <option value="NCE (National Certificate of Education)">NCE (National Certificate of Education)</option>
                    </optgroup>
                    <optgroup label="Undergraduate">
                      <option value="B.Sc. (Bachelor of Science)">B.Sc. (Bachelor of Science)</option>
                      <option value="B.A. (Bachelor of Arts)">B.A. (Bachelor of Arts)</option>
                      <option value="B.Ed. (Bachelor of Education)">B.Ed. (Bachelor of Education)</option>
                      <option value="B.Tech. (Bachelor of Technology)">B.Tech. (Bachelor of Technology)</option>
                      <option value="LLB (Bachelor of Law)">LLB (Bachelor of Law)</option>
                      <option value="MBBS / MBChB (Medicine)">MBBS / MBChB (Medicine)</option>
                    </optgroup>
                    <optgroup label="Postgraduate">
                      <option value="PGD (Postgraduate Diploma)">PGD (Postgraduate Diploma)</option>
                      <option value="M.Sc. (Master of Science)">M.Sc. (Master of Science)</option>
                      <option value="M.A. (Master of Arts)">M.A. (Master of Arts)</option>
                      <option value="MBA (Master of Business Administration)">MBA (Master of Business Administration)</option>
                      <option value="M.Ed. (Master of Education)">M.Ed. (Master of Education)</option>
                      <option value="Ph.D. (Doctor of Philosophy)">Ph.D. (Doctor of Philosophy)</option>
                    </optgroup>
                    <optgroup label="Theology / Ministry">
                      <option value="Certificate in Theology">Certificate in Theology</option>
                      <option value="Diploma in Theology">Diploma in Theology</option>
                      <option value="B.Th. (Bachelor of Theology)">B.Th. (Bachelor of Theology)</option>
                      <option value="M.Th. (Master of Theology)">M.Th. (Master of Theology)</option>
                      <option value="D.Min. (Doctor of Ministry)">D.Min. (Doctor of Ministry)</option>
                    </optgroup>
                    <option value="Other">Other (please describe in referees section)</option>
                  </select>
                </div>
                <div className="input-group" style={{ marginBottom: 0 }}>
                  <label>Occupation *</label>
                  <input type="text" required value={occupation} onChange={e => setOccupation(e.target.value)} />
                </div>
                <div className="input-group" style={{ marginBottom: 0 }}>
                  <label>Church Attended *</label>
                  <input type="text" required value={churchAttended} onChange={e => setChurchAttended(e.target.value)} />
                </div>
                <div className="input-group" style={{ marginBottom: 0, gridColumn: '1 / -1' }}>
                  <label>Two Referees (Names & Contacts) *</label>
                  <textarea required rows="2" value={twoReferees} onChange={e => setTwoReferees(e.target.value)}></textarea>
                </div>
              </div>

              <h3 style={{ color: 'var(--accent-gold)', margin: '2rem 0 1rem 0', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>Spiritual & Program Details</h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '1rem', alignItems: 'flex-start' }}>
                {registrationType !== 'supernatural' && (
                  <div className="input-group" style={{ marginBottom: 0 }}>
                    <label>What Programme are you applying for? *</label>
                    <select required value={programmeApplied} onChange={e => setProgrammeApplied(e.target.value)}>
                      <option value="">- Select Programme -</option>
                      <option value="ZIBI STEP">ZIBI STEP</option>
                      <option value="ZIBI REGULAR">ZIBI REGULAR</option>
                      {/* <option value="Other">Other</option> */}
                    </select>
                  </div>
                )}
                <div className="input-group" style={{ marginBottom: 0 }}>
                  <label>Course of Selection * {programmeApplied === 'ZIBI STEP' && <span style={{ color: '#00cc66', fontSize: '0.75rem', fontWeight: 'normal' }}>(Auto-assigned for STEP)</span>}</label>
                  <select
                    required
                    value={courseOfSelection}
                    onChange={e => {
                      setCourseOfSelection(e.target.value);
                      setSsnEdition('');
                      setSsnProgramDetail('');
                    }}
                    disabled={programmeApplied === 'ZIBI STEP'}
                  >
                    <option value="">- Select Course -</option>
                    {registrationType === 'general' && (
                      <>
                        <option value="ZIBI - Leadership Refresher Course" disabled={programmeApplied === 'ZIBI REGULAR'}>ZIBI - Leadership Refresher Course {programmeApplied === 'ZIBI REGULAR' && '(STEP only)'}</option>
                        <option value="ZIBI - PGD in Theology">ZIBI - PGD in Theology</option>
                        <option value="ZIBI - Diploma in Theology">ZIBI - Diploma in Theology</option>
                        <option value="ZIBI - Certificate in Theology">ZIBI - Certificate in Theology</option>
                      </>
                    )}
                    {registrationType === 'supernatural' && (
                      <>
                        <option value="School of Supernatural - Full-Time Program">School of Supernatural - Full-Time Program</option>
                        <option value="School of Supernatural - Basic Studies">School of Supernatural - Basic Studies</option>
                        <option value="School of Supernatural - Advanced Studies">School of Supernatural - Advanced Studies</option>
                      </>
                    )}
                  </select>
                </div>

                {registrationType === 'supernatural' && (
                  <>
                    <div className="input-group" style={{ marginBottom: 0 }}>
                      <label>Edition / Study Mode *</label>
                      <select
                        required
                        value={ssnEdition}
                        disabled={!courseOfSelection}
                        onChange={e => {
                          const nextEdition = e.target.value;
                          setSsnEdition(nextEdition);
                          if (courseOfSelection === 'School of Supernatural - Full-Time Program' && nextEdition === 'Online + Physical') {
                            setSsnProgramDetail('January - One Month Online Certificate program');
                          } else if (courseOfSelection === 'School of Supernatural - Basic Studies' && nextEdition === 'Online Edition') {
                            setSsnProgramDetail('February - One Month Online Certificate program');
                          } else if (courseOfSelection === 'School of Supernatural - Advanced Studies' && nextEdition === 'Online') {
                            setSsnProgramDetail('January - One Month Online Certificate program');
                          } else if (courseOfSelection === 'School of Supernatural - Advanced Studies' && nextEdition === 'Physical') {
                            setSsnProgramDetail('January - One Month Physical program');
                          } else {
                            setSsnProgramDetail('');
                          }
                        }}
                      >
                        <option value="">{courseOfSelection ? '- Select Edition -' : '- Select Course First -'}</option>
                        {courseOfSelection === 'School of Supernatural - Full-Time Program' && (
                          <option value="Online + Physical">Online + Physical</option>
                        )}
                        {courseOfSelection === 'School of Supernatural - Basic Studies' && (
                          <option value="Online Edition">Online Edition</option>
                        )}
                        {courseOfSelection === 'School of Supernatural - Advanced Studies' && (
                          <>
                            <option value="Online">Online</option>
                            <option value="Physical">Physical</option>
                          </>
                        )}
                      </select>
                    </div>

                    <div className="input-group" style={{ marginBottom: 0, gridColumn: '1 / -1' }}>
                      <label>Program Session *</label>
                      <select
                        required
                        value={ssnProgramDetail}
                        disabled={!ssnEdition}
                        onChange={e => setSsnProgramDetail(e.target.value)}
                      >
                        <option value="">{ssnEdition ? '- Select Program Session -' : '- Select Edition Above First -'}</option>
                        {courseOfSelection === 'School of Supernatural - Full-Time Program' && ssnEdition === 'Online + Physical' && (
                          <option value="January - One Month Online Certificate program">January - One Month Online Certificate program</option>
                        )}
                        {courseOfSelection === 'School of Supernatural - Basic Studies' && ssnEdition === 'Online Edition' && (
                          <option value="February - One Month Online Certificate program">February - One Month Online Certificate program</option>
                        )}
                        {courseOfSelection === 'School of Supernatural - Advanced Studies' && ssnEdition === 'Online' && (
                          <option value="January - One Month Online Certificate program">January - One Month Online Certificate program</option>
                        )}
                        {courseOfSelection === 'School of Supernatural - Advanced Studies' && ssnEdition === 'Physical' && (
                          <option value="January - One Month Physical program">January - One Month Physical program</option>
                        )}
                      </select>
                    </div>
                  </>
                )}

                <div className="input-group" style={{ marginBottom: 0, gridColumn: '1 / -1' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    Matriculation Number
                    {matricLoading && <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontStyle: 'italic', textTransform: 'none' }}>generating…</span>}
                    {!matricLoading && regMatriculation && <span style={{ fontSize: '0.7rem', color: '#00cc66', textTransform: 'none' }}>✓ auto-assigned</span>}
                    {!regMatriculation && !matricLoading && <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'none', fontStyle: 'italic' }}>click to generate</span>}
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={matricLoading ? 'Generating…' : (regMatriculation || '')}
                    placeholder="Click here to auto-generate"
                    onClick={handleMatricClick}
                    style={{
                      cursor: regMatriculation ? 'default' : 'pointer',
                      letterSpacing: regMatriculation ? '0.1em' : 'normal',
                      color: regMatriculation ? 'var(--accent-gold)' : 'var(--text-muted)',
                      fontWeight: regMatriculation ? 600 : 400,
                      background: regMatriculation ? 'rgba(197,160,89,0.06)' : 'var(--bg-surface-solid)',
                      border: regMatriculation ? '1px solid var(--border-focus)' : '1px dashed var(--border-subtle)',
                      transition: 'all 0.3s ease',
                    }}
                  />
                  {matricHint && (
                    <span style={{ fontSize: '0.78rem', color: '#ffaa33', marginTop: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      ⚠ {matricHint}
                    </span>
                  )}
                </div>
                <div className="input-group" style={{ marginBottom: 0, gridColumn: '1 / -1' }}>
                  <label>Have you received HolyGhost baptism? *</label>
                  <div style={{ display: 'flex', gap: '1.5rem', marginTop: '0.5rem', padding: '0.8rem', background: 'var(--bg-obsidian)', borderRadius: '4px', border: '1px solid var(--border-subtle)' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', margin: 0, color: 'var(--text-ivory)' }}><input type="radio" name="hg_baptism" value="Yes" onChange={e => setHolyGhostBaptism(e.target.value)} required /> Yes</label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', margin: 0, color: 'var(--text-ivory)' }}><input type="radio" name="hg_baptism" value="No" onChange={e => setHolyGhostBaptism(e.target.value)} required /> No</label>
                  </div>
                </div>
                <div className="input-group" style={{ marginBottom: 0, gridColumn: '1 / -1' }}>
                  <label>Have you been baptized in water? Describe How *</label>
                  <textarea required rows="2" value={waterBaptismDesc} onChange={e => setWaterBaptismDesc(e.target.value)}></textarea>
                </div>
                <div className="input-group" style={{ marginBottom: 0 }}>
                  <label>Research Interest (What biblical topic would you like to research into) *</label>
                  <input type="text" required value={researchInterest} onChange={e => setResearchInterest(e.target.value)} />
                </div>
                <div className="input-group" style={{ marginBottom: 0 }}>
                  <label>Sponsorship Details (church sponsorship or other scholarship) *</label>
                  <input type="text" required value={sponsorshipDetails} onChange={e => setSponsorshipDetails(e.target.value)} />
                </div>
                <div className="input-group" style={{ marginBottom: 0, gridColumn: '1 / -1' }}>
                  <label>Reason for Application *</label>
                  <textarea required rows="2" value={reasonForApplication} onChange={e => setReasonForApplication(e.target.value)}></textarea>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: '2rem 0 1.5rem 0', color: 'var(--text-ivory)' }}>
                <input type="checkbox" id="terms" required checked={agreedToTerms} onChange={e => setAgreedToTerms(e.target.checked)} style={{ width: 'auto' }} />
                <label htmlFor="terms" style={{ margin: 0, cursor: 'pointer' }}>I agree to terms and conditions *</label>
              </div>

              <button type="submit" className="btn-premium primary login-btn">
                Proceed to Setup Account
              </button>
            </form>
            <footer className="login-footer">
              <a href="#" onClick={(e) => { e.preventDefault(); setStep('register_select'); }}>Back to Form Selection</a>
            </footer>
          </>
        )}

        {step === 'password' && (
          <>
            <header className="login-header">
              <h2>{existingAccountDetected ? 'Verify Existing Account' : 'Establish Passphrase'}</h2>
              <p>
                {existingAccountDetected
                  ? 'An account already exists for this email. Enter your existing passphrase to enroll in this new program.'
                  : 'Create a secure passphrase to pair with your matriculation.'}
              </p>
            </header>
            {existingAccountDetected && (
              <div style={{
                padding: '0.9rem 1rem',
                marginBottom: '1.25rem',
                background: 'rgba(197, 160, 89, 0.1)',
                border: '1px solid var(--accent-gold)',
                borderRadius: '6px',
                color: 'var(--text-ivory)',
                fontSize: '0.85rem',
                lineHeight: 1.5
              }}>
                Returning student detected for <strong>{regEmail}</strong>. Your previous academic history and exam scripts will remain intact.
              </div>
            )}
            <form className="login-form" onSubmit={handleRegisterSubmit}>
              <div className="input-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                  <label style={{ marginBottom: 0 }}>{existingAccountDetected ? 'Existing Account Passphrase' : 'New Passphrase'}</label>
                  {existingAccountDetected && (
                    <button
                      type="button"
                      disabled={resetSending || resetCooldown > 0}
                      onClick={handleReturningResetEmail}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'var(--accent-gold)',
                        fontSize: '0.78rem',
                        cursor: resetSending || resetCooldown > 0 ? 'default' : 'pointer',
                        textDecoration: 'underline',
                        padding: 0,
                        opacity: resetSending || resetCooldown > 0 ? 0.7 : 1
                      }}
                    >
                      {resetSending
                        ? 'Sending…'
                        : resetCooldown > 0
                          ? `Reset sent (${resetCooldown}s)`
                          : 'Forgot Passphrase? Send Reset Link'}
                    </button>
                  )}
                </div>
                <input type="password" placeholder="••••••••••••" required value={regPassword} onChange={e => setRegPassword(e.target.value)} disabled={isLoggingIn} />
              </div>
              {existingAccountDetected && resetSent && (
                <div style={{
                  padding: '0.75rem 0.9rem',
                  marginBottom: '1rem',
                  background: 'rgba(0, 204, 102, 0.08)',
                  border: '1px solid rgba(0, 204, 102, 0.35)',
                  borderRadius: '6px',
                  color: 'var(--text-ivory)',
                  fontSize: '0.82rem',
                  lineHeight: 1.5
                }}>
                  A password reset email has been sent to <strong>{regEmail}</strong>. Open the link to choose a new passphrase, then enter it above to finish enrolling.
                </div>
              )}
              {!existingAccountDetected && (
                <div className="input-group">
                  <label>Confirm Passphrase</label>
                  <input type="password" placeholder="••••••••••••" required value={regConfirmPassword} onChange={e => setRegConfirmPassword(e.target.value)} disabled={isLoggingIn} />
                </div>
              )}
              <br />
              <button type="submit" className="btn-premium primary login-btn" disabled={isLoggingIn} style={{ opacity: isLoggingIn ? 0.7 : 1, cursor: isLoggingIn ? 'wait' : 'pointer' }}>
                {isLoggingIn ? "Finalizing..." : (existingAccountDetected ? "Enroll in New Program" : "Finalize Registration")}
              </button>
            </form>
            <footer className="login-footer">
              <a href="#" onClick={(e) => { e.preventDefault(); setStep('register'); }}>Back to Details</a>
            </footer>
          </>
        )}

        {step === 'password_finish' && (
          <>
            <header className="login-header">
              <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🎉</div>
              <h2>Registration Complete</h2>
              <p>Your application has been received and is currently <strong>pending activation</strong>.</p>
            </header>
            <div className="glass-panel" style={{ padding: '1.5rem', background: 'rgba(0,204,102,0.05)', border: '1px solid #00cc66', marginBottom: '2rem', textAlign: 'center' }}>
              <p style={{ color: 'var(--text-ivory)', marginBottom: '0.5rem' }}>Please contact the <strong>School Registrar</strong> to activate your account for portal access.</p>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Once activated, you can log in using your email and the passphrase you just created.</p>
            </div>
            <footer className="login-footer">
              <button onClick={() => navigate('/')} className="btn-premium primary" style={{ width: '100%' }}>Return to Login</button>
            </footer>
          </>
        )}
      </div>
    </main>
  );
};

export default RegisterFlow;
