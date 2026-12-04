import React, { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient';
import { useAuth } from '../context/AuthContext';
import { toast } from 'react-hot-toast';
import { deleteUserCompletely } from '../utils/studentActions';

const PAGE_SIZE = 10;

const SuperAdminFlow = () => {
  const { profile } = useAuth();
  const [activeTab, setActiveTab] = useState('candidates');
  
  const [cohorts, setCohorts] = useState([]);
  const [staffCodes, setStaffCodes] = useState([]);
  const [loadingDb, setLoadingDb] = useState(true);

  const [candidates, setCandidates] = useState([]);
  const [candidatePage, setCandidatePage] = useState(0);
  const [candidateCount, setCandidateCount] = useState(0);

  const [assessmentsByExaminer, setAssessmentsByExaminer] = useState({});
  const [expandedExaminers, setExpandedExaminers] = useState({});
  const [questionsByAssessment, setQuestionsByAssessment] = useState({});

  const [proctorData, setProctorData] = useState([]);
  const [proctorLoading, setProctorLoading] = useState(false);

  const [staff, setStaff] = useState([]);
  const [staffPage, setStaffPage] = useState(0);
  const [staffCount, setStaffCount] = useState(0);

  const [newCohortName, setNewCohortName] = useState('');
  const [newStaffCode, setNewStaffCode] = useState('');

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (!loadingDb) {
      if (activeTab === 'candidates') fetchCandidatesPage(candidatePage);
      if (activeTab === 'staff') fetchStaffPage(staffPage);
    }
  }, [activeTab]);

  useEffect(() => {
    if (!loadingDb && activeTab === 'candidates') fetchCandidatesPage(candidatePage);
  }, [candidatePage]);

  useEffect(() => {
    if (!loadingDb && activeTab === 'staff') fetchStaffPage(staffPage);
  }, [staffPage]);

  const fetchCandidatesPage = async (page) => {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('role', 'candidate')
      .order('created_at', { ascending: false })
      .range(from, to);
    if (data) setCandidates(data);
  };

  const fetchStaffPage = async (page) => {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .in('role', ['examiner', 'superadmin'])
      .order('created_at', { ascending: false })
      .range(from, to);
    if (data) setStaff(data);
  };

  const fetchData = async () => {
    setLoadingDb(true);

    const [{ count: candCount }, { count: stCount }] = await Promise.all([
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'candidate'),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).in('role', ['examiner', 'superadmin'])
    ]);
    if (candCount !== null) setCandidateCount(candCount);
    if (stCount !== null) setStaffCount(stCount);

    const [{ data: cohortsData }, { data: codesData }] = await Promise.all([
      supabase.from('academic_years').select('*').order('created_at', { ascending: false }),
      supabase.from('valid_staff_codes').select('*').order('created_at', { ascending: false })
    ]);

    if (cohortsData) setCohorts(cohortsData);
    if (codesData) setStaffCodes(codesData);

    await fetchCandidatesPage(0);
    await fetchStaffPage(0);
    setLoadingDb(false);
  };

  const handleCreateCohort = async (e) => {
    e.preventDefault();
    if (!newCohortName.trim()) return;
    const trimmedName = newCohortName.trim();
    const { data, error } = await supabase.from('academic_years').insert({
      name: trimmedName,
      is_active: true
    }).select().single();

    if (!error && data) {
      // Keep previous cycles active so existing students can continue taking & rewriting papers!
      setCohorts([data, ...cohorts]);
      setNewCohortName('');
      toast.success(`Academic Cycle "${trimmedName}" created! All new registrants will automatically join this cycle. Previous cycles remain fully active for rewrites and ongoing exams.`);
    } else if (error) {
      toast.error('Error: ' + error.message);
    }
  };

  const updateUser = async (userId, updates) => {
    const existing = candidates.find(u => u.id === userId) || staff.find(u => u.id === userId);
    setCandidates(prev => prev.map(u => u.id === userId ? { ...u, ...updates } : u));
    setStaff(prev => prev.map(u => u.id === userId ? { ...u, ...updates } : u));
    await supabase.from('profiles').update(updates).eq('id', userId);
    if (updates.is_active !== undefined && existing?.cohort_id) {
      await supabase
        .from('student_enrollments')
        .update({ is_active: updates.is_active })
        .eq('student_id', userId)
        .eq('cohort_id', existing.cohort_id)
        .then(() => {});
    }
  };

  const toggleUserStatus = async (userId, currentStatus) => {
    await updateUser(userId, { is_active: !currentStatus });
    toast.success(`User ${!currentStatus ? 'activated' : 'deactivated'} successfully.`);
  };

  const handleToggleCohortState = async (cohortId, currentState) => {
    const nextState = !currentState;
    await supabase.from('academic_years').update({ is_active: nextState }).eq('id', cohortId);
    setCohorts(cohorts.map(c => c.id === cohortId ? { ...c, is_active: nextState } : c));
    toast.success(`Cycle ${nextState ? 'activated' : 'deactivated'} successfully.`);
  };

  const deleteUser = async (userId) => {
    if (userId === profile.id) {
      toast.error('You cannot delete your own account.');
      return;
    }
    if (!window.confirm('Are you sure you want to completely delete this user? This will permanently wipe their login account, profile, scripts, proctoring records, and uploaded files. This action cannot be undone.')) return;

    const targetUser = candidates.find(u => u.id === userId) || staff.find(u => u.id === userId);
    setCandidates(prev => prev.filter(u => u.id !== userId));
    setStaff(prev => prev.filter(u => u.id !== userId));

    const { error, wipedAuth } = await deleteUserCompletely(userId, targetUser?.avatar_url);
    if (error) {
      toast.error(error.message);
      fetchData();
    } else if (!wipedAuth) {
      toast('Profile removed, but auth login cleanup requires the delete SQL function in Supabase.', { icon: '⚠️' });
    } else {
      toast.success('User record completely deleted from database.');
    }
  };

  const handleCreateStaffCode = async (e) => {
    e.preventDefault();
    if (!newStaffCode.trim()) return;
    const { data, error } = await supabase.from('valid_staff_codes').insert({
      code: newStaffCode.trim().toUpperCase(),
      is_used: false
    }).select().single();

    if (!error && data) {
      setStaffCodes([data, ...staffCodes]);
      setNewStaffCode('');
      toast.success('Staff Verification Code Generated!');
    } else if (error) {
      toast.error('Error: ' + error.message);
    }
  };

  const deleteStaffCode = async (code) => {
    setStaffCodes(staffCodes.filter(c => c.code !== code));
    await supabase.from('valid_staff_codes').delete().eq('code', code);
    toast.success('Code removed.');
  };

  const fetchAllAssessments = async () => {
    const { data: assessData } = await supabase
      .from('assessments')
      .select('*, profiles(full_name, email, staff_code)')
      .order('created_at', { ascending: false });
    if (!assessData) return;

    const assessmentIds = assessData.map(a => a.id);
    const { data: qData } = await supabase
      .from('questions')
      .select('*')
      .in('assessment_id', assessmentIds)
      .order('sequence_number', { ascending: true });

    const qMap = {};
    if (qData) {
      qData.forEach(q => {
        if (!qMap[q.assessment_id]) qMap[q.assessment_id] = [];
        qMap[q.assessment_id].push(q);
      });
    }
    setQuestionsByAssessment(qMap);

    const grouped = {};
    assessData.forEach(a => {
      const creatorId = a.created_by;
      const creator = a.profiles;
      const key = creatorId || 'unknown';
      if (!grouped[key]) {
        grouped[key] = {
          examiner: creator || { full_name: 'Unknown', email: '', staff_code: '' },
          assessments: []
        };
      }
      grouped[key].assessments.push(a);
    });
    setAssessmentsByExaminer(grouped);

    const expanded = {};
    Object.keys(grouped).forEach(k => { expanded[k] = false; });
    setExpandedExaminers(expanded);
  };

  useEffect(() => {
    if (!loadingDb && activeTab === 'assessments') fetchAllAssessments();
  }, [activeTab, loadingDb]);

  const fetchProctorLogs = async () => {
    setProctorLoading(true);
    const { data } = await supabase
      .from('infraction_logs')
      .select('*, profiles(full_name, matriculation_number), assessments(course_code, course_name)')
      .order('logged_at', { ascending: false });
    if (data) setProctorData(data);
    setProctorLoading(false);
  };

  useEffect(() => {
    if (!loadingDb && activeTab === 'proctoring') fetchProctorLogs();
  }, [activeTab, loadingDb]);

  const Pagination = ({ page, setPage, count }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
      <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
        Showing {Math.min(PAGE_SIZE, count - page * PAGE_SIZE)} of {count} records
      </span>
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
        <button
          className="btn-premium"
          disabled={page === 0}
          onClick={() => setPage(p => p - 1)}
          style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem', opacity: page === 0 ? 0.5 : 1 }}
        >Previous</button>
        <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Page {page + 1} of {Math.max(1, Math.ceil(count / PAGE_SIZE))}</span>
        <button
          className="btn-premium"
          disabled={(page + 1) * PAGE_SIZE >= count}
          onClick={() => setPage(p => p + 1)}
          style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem', opacity: (page + 1) * PAGE_SIZE >= count ? 0.5 : 1 }}
        >Next</button>
      </div>
    </div>
  );

  const UserTable = ({ users, roleFilter }) => (
    <div>
      <Pagination
        page={roleFilter === 'candidate' ? candidatePage : staffPage}
        setPage={roleFilter === 'candidate' ? setCandidatePage : setStaffPage}
        count={roleFilter === 'candidate' ? candidateCount : staffCount}
      />
      <div className="admin-table-container" style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', color: 'var(--text-body)' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
              <th style={{ padding: '1rem', color: 'var(--accent-gold)' }}>Name / Email</th>
              <th style={{ padding: '1rem', color: 'var(--accent-gold)' }}>Matric / Staff Code</th>
              <th style={{ padding: '1rem', color: 'var(--accent-gold)' }}>Role</th>
              {roleFilter === 'candidate' && (
                <>
                  <th style={{ padding: '1rem', color: 'var(--accent-gold)' }}>Cohort</th>
                  <th style={{ padding: '1rem', color: 'var(--accent-gold)' }}>Semester</th>
                  <th style={{ padding: '1rem', color: 'var(--accent-gold)' }}>Academic Track</th>
                </>
              )}
              <th style={{ padding: '1rem', color: 'var(--accent-gold)' }}>Status</th>
              <th style={{ padding: '1rem', color: 'var(--accent-gold)', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <td style={{ padding: '1rem' }}>
                  <span style={{ display: 'block', color: 'var(--text-ivory)' }}>{u.full_name}</span>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{u.email}</span>
                </td>
                <td style={{ padding: '1rem' }}>
                  {u.role === 'candidate' ? (u.matriculation_number || 'N/A') : (u.staff_code || 'N/A')}
                </td>
                <td style={{ padding: '1rem' }}>
                  <select
                    value={u.role}
                    onChange={(e) => updateUser(u.id, { role: e.target.value })}
                    style={{ background: 'var(--bg-surface-solid)', border: '1px solid var(--border-subtle)', color: 'var(--text-ivory)', padding: '0.4rem', borderRadius: '4px', outline: 'none' }}
                  >
                    <option value="candidate">Candidate</option>
                    <option value="examiner">Examiner</option>
                    <option value="superadmin">Superadmin</option>
                  </select>
                </td>
                {roleFilter === 'candidate' && (
                  <>
                    <td style={{ padding: '1rem' }}>
                      <select
                        value={u.cohort_id || 'unassigned'}
                        onChange={(e) => updateUser(u.id, { cohort_id: e.target.value === 'unassigned' ? null : e.target.value })}
                        style={{ background: 'var(--bg-surface-solid)', border: '1px solid var(--border-subtle)', color: 'var(--text-ivory)', padding: '0.4rem', borderRadius: '4px', outline: 'none' }}
                      >
                        <option value="unassigned">- Unassigned -</option>
                        {cohorts.map(c => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </td>
                    <td style={{ padding: '1rem' }}>
                      <select
                        value={u.semester || 'First'}
                        onChange={(e) => updateUser(u.id, { semester: e.target.value })}
                        style={{ background: 'var(--bg-surface-solid)', border: '1px solid var(--border-subtle)', color: 'var(--text-ivory)', padding: '0.4rem', borderRadius: '4px', outline: 'none' }}
                      >
                        <option value="First">First</option>
                        <option value="Second">Second</option>
                      </select>
                    </td>
                    <td style={{ padding: '1rem' }}>
                      <select
                        value={u.program_type || 'multi-semester'}
                        onChange={(e) => updateUser(u.id, { program_type: e.target.value })}
                        style={{ background: 'var(--bg-surface-solid)', border: '1px solid var(--border-subtle)', color: 'var(--text-ivory)', padding: '0.4rem', borderRadius: '4px', outline: 'none' }}
                      >
                        <option value="multi-semester">Standard (Multi-Semester)</option>
                        <option value="stretch">Intensive (Stretch)</option>
                      </select>
                    </td>
                  </>
                )}
                <td style={{ padding: '1rem' }}>
                  <button
                    onClick={() => toggleUserStatus(u.id, u.is_active)}
                    style={{
                      background: 'transparent',
                      border: `1px solid ${u.is_active ? '#00cc66' : '#ffaa33'}`,
                      color: u.is_active ? '#00cc66' : '#ffaa33',
                      padding: '0.3rem 0.6rem',
                      borderRadius: '4px',
                      fontSize: '0.75rem',
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      width: '80px'
                    }}
                  >
                    {u.is_active ? 'ACTIVE' : 'INACTIVE'}
                  </button>
                </td>
                <td style={{ padding: '1rem', textAlign: 'right' }}>
                  <button
                    onClick={() => deleteUser(u.id)}
                    style={{ background: 'transparent', border: '1px solid rgba(255,77,79,0.3)', color: '#ff4d4f', padding: '0.3rem 0.6rem', borderRadius: '4px', fontSize: '0.75rem', cursor: 'pointer' }}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr><td colSpan={roleFilter === 'candidate' ? 8 : 4} style={{ textAlign: 'center', padding: '1rem' }}>No users found.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <main className="login-wrapper" style={{ alignItems: 'flex-start', paddingTop: '4rem' }}>
      <div className="glass-panel responsive-panel" style={{ maxWidth: '1000px', width: '100%' }}>

        <header className="responsive-header" style={{ marginBottom: '2rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1rem' }}>
          <div>
            <h2 style={{ color: 'var(--text-ivory)', fontFamily: 'var(--font-heading)' }}>Super Admin Console</h2>
            <p style={{ color: 'var(--text-muted)' }}>Manage identities, roles, and academic cycles.</p>
          </div>
          <div className="responsive-tabs" style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            {[
              { key: 'candidates', label: 'Students' },
              { key: 'staff', label: 'Staff (Lecturers/Admin)' },
              { key: 'assessments', label: 'Assessments' },
              { key: 'proctoring', label: 'Proctoring' },
              { key: 'cohorts', label: 'Academic Cycles' },
              { key: 'staff_codes', label: 'Staff Codes' }
            ].map(tab => (
              <button
                key={tab.key}
                className={`btn-premium ${activeTab === tab.key ? 'primary' : 'secondary'}`}
                onClick={() => setActiveTab(tab.key)}
                style={{ padding: '0.6rem 1rem', flex: '1 1 auto', minWidth: '120px' }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </header>

        {loadingDb ? (
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>Loading records...</div>
        ) : (
          <>
            {activeTab === 'candidates' && <UserTable users={candidates} roleFilter="candidate" />}

            {activeTab === 'staff' && <UserTable users={staff} roleFilter="staff" />}

            {activeTab === 'assessments' && (
              <div>
                <h3 style={{ color: 'var(--text-ivory)', marginBottom: '1rem' }}>All Assessments by Examiner</h3>
                {Object.keys(assessmentsByExaminer).length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>No assessments found.</div>
                ) : (
                  Object.entries(assessmentsByExaminer).map(([key, group]) => (
                    <div key={key} style={{ marginBottom: '2rem', background: 'var(--bg-surface-solid)', borderRadius: '4px', overflow: 'hidden' }}>
                      <div
                        onClick={() => setExpandedExaminers(prev => ({ ...prev, [key]: !prev[key] }))}
                        style={{
                          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                          padding: '1rem 1.5rem', cursor: 'pointer', borderBottom: '1px solid var(--border-subtle)',
                          background: 'var(--bg-surface-hover)'
                        }}
                      >
                        <div>
                          <span style={{ color: 'var(--accent-gold)', fontWeight: 'bold', fontSize: '1.05rem' }}>{group.examiner.full_name}</span>
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginLeft: '1rem' }}>{group.examiner.email}</span>
                          {group.examiner.staff_code && (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginLeft: '0.5rem' }}>({group.examiner.staff_code})</span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                          <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{group.assessments.length} assessment{group.assessments.length !== 1 ? 's' : ''}</span>
                          <span style={{ color: 'var(--text-ivory)', fontSize: '0.85rem' }}>{expandedExaminers[key] ? '▲' : '▼'}</span>
                        </div>
                      </div>
                      {expandedExaminers[key] && (
                        <div style={{ padding: '1rem 1.5rem' }}>
                          {group.assessments.map(a => {
                            const qs = questionsByAssessment[a.id] || [];
                            const totalPts = qs.reduce((sum, q) => sum + q.points, 0);
                            return (
                              <div key={a.id} style={{ marginBottom: '1.5rem', borderLeft: '3px solid var(--accent-gold)', paddingLeft: '1rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
                                  <div>
                                    <span style={{ color: 'var(--text-ivory)', fontWeight: 'bold' }}>{a.course_name} ({a.course_code})</span>
                                    <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginLeft: '0.75rem' }}>{a.semester} Semester</span>
                                  </div>
                                  <div style={{ display: 'flex', gap: '1rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                                    <span>Type: <strong style={{ color: 'var(--accent-gold)' }}>{a.question_type === 'mcq' ? 'MCQ' : 'Theory'}</strong></span>
                                    <span>Duration: {a.duration_minutes}m</span>
                                    <span>Status: <strong style={{ color: a.is_open ? '#00ff88' : '#ff4d4f' }}>{a.is_open ? 'Open' : 'Closed'}</strong></span>
                                    <span>Total: {totalPts} pts</span>
                                  </div>
                                </div>
                                {qs.length > 0 ? (
                                  <div style={{ fontSize: '0.85rem', color: 'var(--text-body)' }}>
                                    {qs.map((q, i) => (
                                      <div key={q.id} style={{ padding: '0.4rem 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                                        <span style={{ color: 'var(--accent-gold)' }}>Q{i+1}.</span>
                                        <span style={{ marginLeft: '0.5rem' }}>{q.question_text}</span>
                                        <span style={{ color: 'var(--text-muted)', marginLeft: '0.75rem' }}>
                                          ({q.q_type.toUpperCase()}, {q.points} pts)
                                        </span>
                                        {q.q_type === 'mcq' && (
                                          <span style={{ color: '#00ff88', marginLeft: '0.75rem', fontSize: '0.8rem' }}>
                                            Ans: {q.correct_answer}
                                          </span>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>No questions added yet.</div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'proctoring' && (
              <div>
                <h3 style={{ color: 'var(--text-ivory)', marginBottom: '1rem' }}>Proctoring Logs</h3>
                {proctorLoading ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>Loading logs...</div>
                ) : proctorData.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>No infractions recorded.</div>
                ) : (
                  <div className="admin-table-container" style={{ maxHeight: '600px', overflowY: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', color: 'var(--text-body)' }}>
                      <thead style={{ position: 'sticky', top: 0, background: 'var(--bg-surface-solid)' }}>
                        <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                          <th style={{ padding: '0.75rem', color: 'var(--accent-gold)' }}>Time</th>
                          <th style={{ padding: '0.75rem', color: 'var(--accent-gold)' }}>Candidate</th>
                          <th style={{ padding: '0.75rem', color: 'var(--accent-gold)' }}>Assessment</th>
                          <th style={{ padding: '0.75rem', color: 'var(--accent-gold)' }}>Type</th>
                          <th style={{ padding: '0.75rem', color: 'var(--accent-gold)' }}>Severity</th>
                          <th style={{ padding: '0.75rem', color: 'var(--accent-gold)' }}>Details</th>
                        </tr>
                      </thead>
                      <tbody>
                        {proctorData.map(inf => {
                          const SEVERITY_COLOR = { high: '#ff4d4f', medium: '#ffaa33', low: '#8aa9c9', info: '#8a8a8a' };
                          const severity = inf.severity || 'low'; // rows logged before the migration have no severity yet
                          const color = SEVERITY_COLOR[severity] || SEVERITY_COLOR.low;
                          return (
                          <tr key={inf.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                            <td style={{ padding: '0.75rem', fontSize: '0.85rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                              {new Date(inf.logged_at).toLocaleString()}
                            </td>
                            <td style={{ padding: '0.75rem' }}>
                              <span style={{ color: 'var(--text-ivory)' }}>{inf.profiles?.full_name || 'Unknown'}</span>
                              {inf.profiles?.matriculation_number && (
                                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginLeft: '0.5rem' }}>
                                  ({inf.profiles.matriculation_number})
                                </span>
                              )}
                            </td>
                            <td style={{ padding: '0.75rem', fontSize: '0.85rem' }}>
                              {inf.assessments?.course_code} - {inf.assessments?.course_name}
                            </td>
                            <td style={{ padding: '0.75rem' }}>
                              <span style={{
                                padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.8rem', fontWeight: 'bold',
                                background: `${color}26`,
                                color
                              }}>
                                {inf.infraction_type}
                              </span>
                            </td>
                            <td style={{ padding: '0.75rem' }}>
                              <span style={{ color, fontWeight: 'bold', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                                {severity}{inf.duration_seconds != null ? ` · ${inf.duration_seconds}s` : ''}
                              </span>
                            </td>
                            <td style={{ padding: '0.75rem', fontSize: '0.85rem', color: 'var(--text-ivory)' }}>
                              {inf.details}
                              {inf.evidence_path && (
                                <span style={{ marginLeft: '0.5rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>📷 evidence attached</span>
                              )}
                            </td>
                          </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'cohorts' && (
              <div>
                <div style={{
                  padding: '1rem',
                  marginBottom: '1.5rem',
                  background: 'rgba(212, 175, 55, 0.08)',
                  border: '1px solid rgba(212, 175, 55, 0.3)',
                  borderRadius: '6px',
                  fontSize: '0.88rem',
                  color: 'var(--text-ivory)',
                  lineHeight: '1.6'
                }}>
                  <strong style={{ color: 'var(--accent-gold)' }}>⚡ Continuous Multi-Year Operation:</strong> You <strong>do not need to deactivate previous years</strong>. Previous cycles remain fully active so past candidates can rewrite papers, take carryover exams, and access their scripts. When you create a new academic cycle, the system automatically designates it as the intake cycle for all new applicants from that point forward.
                </div>

                <form onSubmit={handleCreateCohort} style={{ display: 'flex', gap: '1rem', marginBottom: '2rem' }}>
                  <input
                    type="text"
                    placeholder="e.g. 2026/2027"
                    value={newCohortName}
                    onChange={(e) => setNewCohortName(e.target.value)}
                    style={{ flex: 1, padding: '0.75rem', background: 'var(--bg-surface-solid)', border: '1px solid var(--border-focus)', color: 'var(--text-ivory)', borderRadius: '4px', outline: 'none' }}
                  />
                  <button type="submit" className="btn-premium primary">Create Cycle</button>
                </form>

                <div className="admin-table-container">
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', color: 'var(--text-body)' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <th style={{ padding: '1rem', color: 'var(--accent-gold)' }}>Academic Cycle Name</th>
                        <th style={{ padding: '1rem', color: 'var(--accent-gold)' }}>Operational Role</th>
                        <th style={{ padding: '1rem', color: 'var(--accent-gold)', textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cohorts.map(c => {
                        const isLatestActiveIntake = cohorts.find(ch => ch.is_active)?.id === c.id;
                        return (
                          <tr key={c.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                            <td style={{ padding: '1rem', color: 'var(--text-ivory)', fontWeight: c.is_active ? 'bold' : 'normal' }}>
                              {c.name}
                              {isLatestActiveIntake && (
                                <span style={{ marginLeft: '0.6rem', fontSize: '0.72rem', color: '#00ff88', background: 'rgba(0, 255, 136, 0.15)', border: '1px solid rgba(0, 255, 136, 0.3)', padding: '2px 8px', borderRadius: '4px', fontWeight: 'bold' }}>
                                  ★ Current Intake (New Registrations)
                                </span>
                              )}
                              {!isLatestActiveIntake && c.is_active && (
                                <span style={{ marginLeft: '0.6rem', fontSize: '0.72rem', color: '#60a5fa', background: 'rgba(96, 165, 250, 0.15)', border: '1px solid rgba(96, 165, 250, 0.3)', padding: '2px 8px', borderRadius: '4px' }}>
                                  Active (Rewrites &amp; Ongoing Exams)
                                </span>
                              )}
                            </td>
                            <td style={{ padding: '1rem' }}>
                              <span style={{
                                padding: '0.2rem 0.5rem',
                                borderRadius: '12px',
                                fontSize: '0.8rem',
                                background: c.is_active ? 'rgba(0, 255, 136, 0.1)' : 'rgba(255, 77, 79, 0.1)',
                                color: c.is_active ? '#00ff88' : '#ff4d4f'
                              }}>
                                {c.is_active ? 'Active' : 'Inactive'}
                              </span>
                            </td>
                            <td style={{ padding: '1rem', textAlign: 'right' }}>
                              <button
                                onClick={() => handleToggleCohortState(c.id, c.is_active)}
                                className="btn-premium"
                                style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', opacity: 0.8 }}
                              >
                                {c.is_active ? 'Deactivate' : 'Activate'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {cohorts.length === 0 && (
                        <tr><td colSpan="3" style={{ textAlign: 'center', padding: '1rem' }}>No academic cycles found.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'staff_codes' && (
              <div>
                <form onSubmit={handleCreateStaffCode} style={{ display: 'flex', gap: '1rem', marginBottom: '2rem' }}>
                  <input
                    type="text"
                    placeholder="Enter Unique Staff Code (e.g. ZA-ADMIN-2026)"
                    value={newStaffCode}
                    onChange={(e) => setNewStaffCode(e.target.value)}
                    style={{ flex: 1, padding: '0.75rem', background: 'var(--bg-surface-solid)', border: '1px solid var(--border-focus)', color: 'var(--text-ivory)', borderRadius: '4px', outline: 'none' }}
                  />
                  <button type="submit" className="btn-premium primary">Authorize Code</button>
                </form>

                <div className="admin-table-container">
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', color: 'var(--text-body)' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <th style={{ padding: '1rem', color: 'var(--accent-gold)' }}>Authorized Code</th>
                        <th style={{ padding: '1rem', color: 'var(--accent-gold)' }}>Status</th>
                        <th style={{ padding: '1rem', color: 'var(--accent-gold)' }}>Created At</th>
                        <th style={{ padding: '1rem', color: 'var(--accent-gold)', textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {staffCodes.map(c => (
                        <tr key={c.code} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                          <td style={{ padding: '1rem', color: 'var(--text-ivory)', fontFamily: 'monospace', letterSpacing: '1px' }}>{c.code}</td>
                          <td style={{ padding: '1rem' }}>
                            <span style={{
                              padding: '0.2rem 0.5rem',
                              borderRadius: '12px',
                              fontSize: '0.8rem',
                              background: c.is_used ? 'rgba(255, 77, 79, 0.1)' : 'rgba(0, 255, 136, 0.1)',
                              color: c.is_used ? '#ff4d4f' : '#00ff88'
                            }}>
                              {c.is_used ? 'Used / Redeemed' : 'Valid / Pending'}
                            </span>
                          </td>
                          <td style={{ padding: '1rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                            {new Date(c.created_at).toLocaleDateString()}
                          </td>
                          <td style={{ padding: '1rem', textAlign: 'right' }}>
                            <button
                              onClick={() => deleteStaffCode(c.code)}
                              className="btn-premium"
                              style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', color: '#ff4d4f', borderColor: 'rgba(255,77,79,0.3)' }}
                            >
                              Revoke
                            </button>
                          </td>
                        </tr>
                      ))}
                      {staffCodes.length === 0 && (
                        <tr><td colSpan="4" style={{ textAlign: 'center', padding: '1rem' }}>No staff codes generated yet.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
};

export default SuperAdminFlow;
