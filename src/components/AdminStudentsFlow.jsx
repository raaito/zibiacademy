import React, { useState, useEffect } from 'react';
import { Routes, Route, Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { toast } from 'react-hot-toast';
import { deleteUserCompletely } from '../utils/studentActions';

const StudentDirectory = () => {
  const [cohorts, setCohorts] = useState([]);
  const [cohortCounts, setCohortCounts] = useState({});
  const [unassignedCount, setUnassignedCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportConfig, setExportConfig] = useState({
    personal: true,
    academic: true,
    background: false,
    scores: false
  });

  const fetchData = async () => {
    setLoading(true);
    const [{ count: total }, { data: cohortsData }, { count: unassigned }, { error: enrollProbeError }] = await Promise.all([
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'candidate'),
      supabase.from('academic_years').select('*').order('created_at', { ascending: false }),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'candidate').is('cohort_id', null),
      supabase.from('student_enrollments').select('id', { count: 'exact', head: true }).limit(1)
    ]);

    const hasEnrollmentsTable = !enrollProbeError;
    if (total !== null) setTotalCount(total);
    if (unassigned !== null) setUnassignedCount(unassigned);

    if (cohortsData) {
      setCohorts(cohortsData);
      const countsEntries = await Promise.all(
        cohortsData.map(async (c) => {
          if (hasEnrollmentsTable) {
            const { count } = await supabase
              .from('student_enrollments')
              .select('id', { count: 'exact', head: true })
              .eq('cohort_id', c.id);
            return [c.id, count ?? 0];
          }
          const { count } = await supabase
            .from('profiles')
            .select('id', { count: 'exact', head: true })
            .eq('role', 'candidate')
            .eq('cohort_id', c.id);
          return [c.id, count ?? 0];
        })
      );
      setCohortCounts(Object.fromEntries(countsEntries));
    }

    setLoading(false);
  };

  useEffect(() => {
    fetchData();
  }, []);

  const getCohortName = (cohortId) => {
    const c = cohorts.find(x => x.id === cohortId);
    return c ? c.name : 'Unassigned';
  };

  const executeExportCSV = async () => {
    const toastId = toast.loading("Loading all student data for export...");

    const { data: allStudentsData } = await supabase
      .from('profiles')
      .select('*')
      .eq('role', 'candidate')
      .order('full_name', { ascending: true });

    if (!allStudentsData || allStudentsData.length === 0) {
      toast.error("No students to export.", { id: toastId });
      return;
    }

    toast.loading("Generating custom report...", { id: toastId });
    setShowExportModal(false);

    try {
      let studentScoresMap = {};
      let allCourseNames = new Set();

      if (exportConfig.scores) {
        const [ { data: scripts }, { data: assessments } ] = await Promise.all([
          supabase.from('candidate_scripts').select('*'),
          supabase.from('assessments').select('id, course_name')
        ]);

        if (scripts && assessments) {
          const courseMap = assessments.reduce((acc, a) => { acc[a.id] = a.course_name; return acc; }, {});
          
          scripts.forEach(script => {
            const courseName = courseMap[script.assessment_id] || 'Unknown Course';
            allCourseNames.add(courseName);
            
            if (!studentScoresMap[script.candidate_id]) studentScoresMap[script.candidate_id] = {};
            const totalScore = script.is_graded ? (script.auto_mcq_score + script.manual_theory_score) : 'Pending';
            studentScoresMap[script.candidate_id][courseName] = totalScore;
          });
        }
      }

      let headers = [];
      if (exportConfig.personal) headers.push('Full Name', 'Email', 'Telephone', 'Address');
      if (exportConfig.academic) headers.push('Matriculation', 'Program Type', 'Semester', 'Cohort', 'Registration Form', 'Programme Applied', 'Course of Selection');
      if (exportConfig.background) headers.push('Occupation', 'Church Attended', 'Highest Qualification');
      
      const courseHeaders = Array.from(allCourseNames).map(name => `${name} (Score)`);
      if (exportConfig.scores) headers = headers.concat(courseHeaders);

      const rows = allStudentsData.map(c => {
        let row = [];
        if (exportConfig.personal) row.push(`"${c.full_name || ''}"`, `"${c.email || ''}"`, `"${c.telephone || ''}"`, `"${c.address || ''}"`);
        if (exportConfig.academic) row.push(`"${c.matriculation_number || ''}"`, `"${c.program_type || ''}"`, `"${c.semester || ''}"`, `"${getCohortName(c.cohort_id)}"`, `"${c.registration_type || 'general'}"`, `"${c.programme_applied || ''}"`, `"${c.course_of_selection || ''}"`);
        if (exportConfig.background) row.push(`"${c.occupation || ''}"`, `"${c.church_attended || ''}"`, `"${c.highest_qualification || ''}"`);
        
        if (exportConfig.scores) {
          const userScores = studentScoresMap[c.id] || {};
          courseHeaders.forEach(ch => {
            const courseName = ch.replace(' (Score)', '');
            row.push(`"${userScores[courseName] !== undefined ? userScores[courseName] : 'N/A'}"`);
          });
        }
        return row;
      });

      const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", `zibi_students_export_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      toast.success("Student directory exported successfully!", { id: toastId });
    } catch (err) {
      toast.error("Failed to generate export: " + err.message, { id: toastId });
    }
  };

  return (
    <div style={{ animation: 'fadeIn 0.5s ease-out' }}>
      <header style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: '2rem', marginBottom: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ color: 'var(--text-ivory)', fontFamily: 'var(--font-heading)' }}>Student Directory</h2>
          <p style={{ color: 'var(--text-muted)' }}>Overview of all registered students across academic cycles.</p>
        </div>
        <button className="btn-premium primary" onClick={() => setShowExportModal(true)}>
          Export Custom Report
        </button>
      </header>

      {showExportModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.7)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(5px)' }}>
          <div className="glass-panel" style={{ padding: '2rem', width: '100%', maxWidth: '500px', animation: 'fadeIn 0.3s' }}>
            <h3 style={{ color: 'var(--accent-gold)', marginBottom: '1rem', fontFamily: 'var(--font-heading)' }}>Export Data Selection</h3>
            <p style={{ color: 'var(--text-muted)', marginBottom: '2rem', fontSize: '0.9rem' }}>Select the data points you wish to include in the generated CSV report.</p>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '2rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '1rem', cursor: 'pointer', color: 'var(--text-ivory)' }}>
                <input type="checkbox" checked={exportConfig.personal} onChange={(e) => setExportConfig({...exportConfig, personal: e.target.checked})} style={{ width: 'auto' }} />
                <span>Basic Contact Info (Name, Email, Phone, Address)</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '1rem', cursor: 'pointer', color: 'var(--text-ivory)' }}>
                <input type="checkbox" checked={exportConfig.academic} onChange={(e) => setExportConfig({...exportConfig, academic: e.target.checked})} style={{ width: 'auto' }} />
                <span>Academic Status (Matriculation, Cohort, Semester)</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '1rem', cursor: 'pointer', color: 'var(--text-ivory)' }}>
                <input type="checkbox" checked={exportConfig.background} onChange={(e) => setExportConfig({...exportConfig, background: e.target.checked})} style={{ width: 'auto' }} />
                <span>Background Info (Occupation, Church, Highest Qual.)</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '1rem', cursor: 'pointer', color: 'var(--accent-gold)', padding: '1rem', background: 'var(--bg-obsidian)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                <input type="checkbox" checked={exportConfig.scores} onChange={(e) => setExportConfig({...exportConfig, scores: e.target.checked})} style={{ width: 'auto' }} />
                <span style={{ flex: 1 }}>
                  <strong style={{ display: 'block' }}>Include Course Scores</strong>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Warning: Export may take longer to generate as it fetches all scripts.</span>
                </span>
              </label>
            </div>

            <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
              <button className="btn-premium" onClick={() => setShowExportModal(false)} style={{ flex: 1 }}>Cancel</button>
              <button className="btn-premium primary" onClick={executeExportCSV} style={{ flex: 1 }}>Generate File</button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2rem' }}>Loading academic years...</div>
      ) : (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              Select an academic year below to view its registered students ({totalCount} total {totalCount === 1 ? 'student' : 'students'}).
            </span>
          </div>

          {cohorts.length === 0 && unassignedCount === 0 ? (
            <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2rem', background: 'var(--bg-surface-solid)', borderRadius: '6px' }}>
              No academic years or students found.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1.25rem' }}>
              {cohorts.map((cohort) => {
                const count = cohortCounts[cohort.id] ?? 0;
                const isLatestActive = cohorts.find(ch => ch.is_active)?.id === cohort.id;
                return (
                  <Link to={`/students/year/${cohort.id}`} key={cohort.id} style={{ textDecoration: 'none' }}>
                    <div
                      className="glass-panel"
                      style={{
                        padding: '1.75rem',
                        cursor: 'pointer',
                        transition: 'transform 0.2s, border-color 0.2s',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        minHeight: '155px'
                      }}
                      onMouseOver={(e) => {
                        e.currentTarget.style.borderColor = 'var(--accent-gold)';
                        e.currentTarget.style.transform = 'translateY(-2px)';
                      }}
                      onMouseOut={(e) => {
                        e.currentTarget.style.borderColor = 'var(--border-subtle)';
                        e.currentTarget.style.transform = 'translateY(0)';
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                          <h3 style={{ color: 'var(--accent-gold)', fontFamily: 'var(--font-heading)', margin: 0, fontSize: '1.35rem' }}>
                            {cohort.name}
                          </h3>
                          <span style={{
                            padding: '2px 8px',
                            borderRadius: '12px',
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            background: cohort.is_active ? 'rgba(0, 204, 102, 0.12)' : 'rgba(255, 77, 79, 0.12)',
                            color: cohort.is_active ? '#00cc66' : '#ff4d4f',
                            border: `1px solid ${cohort.is_active ? 'rgba(0, 204, 102, 0.35)' : 'rgba(255, 77, 79, 0.35)'}`
                          }}>
                            {isLatestActive ? 'Current Intake' : cohort.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                        <p style={{ color: 'var(--text-ivory)', fontSize: '1.1rem', fontWeight: 600, margin: '0.5rem 0 0 0' }}>
                          {count} {count === 1 ? 'Student' : 'Students'}
                        </p>
                      </div>
                      <div style={{ marginTop: '1.25rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                        <span>Academic Cycle</span>
                        <span style={{ color: 'var(--accent-gold)', fontWeight: 600 }}>View Students →</span>
                      </div>
                    </div>
                  </Link>
                );
              })}

              {unassignedCount > 0 && (
                <Link to="/students/year/unassigned" style={{ textDecoration: 'none' }}>
                  <div
                    className="glass-panel"
                    style={{
                      padding: '1.75rem',
                      cursor: 'pointer',
                      transition: 'transform 0.2s, border-color 0.2s',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      minHeight: '155px'
                    }}
                    onMouseOver={(e) => {
                      e.currentTarget.style.borderColor = 'var(--accent-gold)';
                      e.currentTarget.style.transform = 'translateY(-2px)';
                    }}
                    onMouseOut={(e) => {
                      e.currentTarget.style.borderColor = 'var(--border-subtle)';
                      e.currentTarget.style.transform = 'translateY(0)';
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                        <h3 style={{ color: 'var(--text-ivory)', fontFamily: 'var(--font-heading)', margin: 0, fontSize: '1.35rem' }}>
                          Unassigned
                        </h3>
                        <span style={{
                          padding: '2px 8px',
                          borderRadius: '12px',
                          fontSize: '0.72rem',
                          fontWeight: 600,
                          background: 'rgba(255, 170, 51, 0.12)',
                          color: '#ffaa33',
                          border: '1px solid rgba(255, 170, 51, 0.35)'
                        }}>
                          No Cycle
                        </span>
                      </div>
                      <p style={{ color: 'var(--text-ivory)', fontSize: '1.1rem', fontWeight: 600, margin: '0.5rem 0 0 0' }}>
                        {unassignedCount} {unassignedCount === 1 ? 'Student' : 'Students'}
                      </p>
                    </div>
                    <div style={{ marginTop: '1.25rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                      <span>Unassigned Cohort</span>
                      <span style={{ color: 'var(--accent-gold)', fontWeight: 600 }}>View Students →</span>
                    </div>
                  </div>
                </Link>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const CohortStudentsList = () => {
  const { cohortId } = useParams();
  const navigate = useNavigate();
  const [students, setStudents] = useState([]);
  const [cohortName, setCohortName] = useState('');
  const [loading, setLoading] = useState(true);
  const [studentPage, setStudentPage] = useState(0);
  const [studentCount, setStudentCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const PAGE_SIZE = 100;

  const fetchCohortStudents = async (page, search = '') => {
    setLoading(true);
    const isUnassigned = cohortId === 'unassigned';

    if (isUnassigned) {
      setCohortName('Unassigned');
    } else {
      const { data: cohortData } = await supabase
        .from('academic_years')
        .select('name')
        .eq('id', cohortId)
        .single();
      setCohortName(cohortData?.name || 'Academic Cycle');
    }

    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const trimmed = search.trim();

    if (!isUnassigned) {
      const { data: enrollRows, error: enrollErr } = await supabase
        .from('student_enrollments')
        .select('*, profiles!inner(*)')
        .eq('cohort_id', cohortId)
        .range(0, 999);

      if (!enrollErr && enrollRows) {
        const merged = enrollRows
          .filter(e => e.profiles && e.profiles.role === 'candidate')
          .map(e => ({
            ...e.profiles,
            matriculation_number: e.matriculation_number || e.profiles.matriculation_number,
            course_of_selection: e.course_of_selection || e.profiles.course_of_selection,
            programme_applied: e.programme_applied || e.profiles.programme_applied,
            registration_type: e.registration_type || e.profiles.registration_type,
            program_type: e.program_type || e.profiles.program_type,
            semester: e.semester || e.profiles.semester,
            is_active: e.profiles.cohort_id === cohortId ? e.profiles.is_active : e.is_active,
            enrollment_id: e.id
          }))
          .filter(s => {
            if (!trimmed) return true;
            const q = trimmed.toLowerCase();
            return (
              (s.full_name || '').toLowerCase().includes(q) ||
              (s.email || '').toLowerCase().includes(q) ||
              (s.matriculation_number || '').toLowerCase().includes(q)
            );
          })
          .sort((a, b) => (a.full_name || '').localeCompare(b.full_name || ''));

        setStudentCount(merged.length);
        setStudents(merged.slice(from, to + 1));
        setLoading(false);
        return;
      }
    }

    let countQuery = supabase
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'candidate');
    let listQuery = supabase
      .from('profiles')
      .select('*')
      .eq('role', 'candidate')
      .order('full_name', { ascending: true })
      .range(from, to);

    if (isUnassigned) {
      countQuery = countQuery.is('cohort_id', null);
      listQuery = listQuery.is('cohort_id', null);
    } else {
      countQuery = countQuery.eq('cohort_id', cohortId);
      listQuery = listQuery.eq('cohort_id', cohortId);
    }

    if (trimmed) {
      const pattern = `%${trimmed}%`;
      const orFilter = `full_name.ilike.${pattern},email.ilike.${pattern},matriculation_number.ilike.${pattern}`;
      countQuery = countQuery.or(orFilter);
      listQuery = listQuery.or(orFilter);
    }

    const [{ count }, { data }] = await Promise.all([countQuery, listQuery]);
    if (count !== null) setStudentCount(count);
    if (data) setStudents(data);
    setLoading(false);
  };

  useEffect(() => {
    fetchCohortStudents(studentPage, searchQuery);
  }, [cohortId, studentPage]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (studentPage !== 0) {
      setStudentPage(0);
    } else {
      fetchCohortStudents(0, searchQuery);
    }
  };

  return (
    <div style={{ animation: 'fadeIn 0.5s ease-out' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <button onClick={() => navigate('/students')} className="btn-premium secondary" style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem' }}>
          ← Back to Academic Years
        </button>
      </div>

      <header style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1.5rem', marginBottom: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ color: 'var(--accent-gold)', fontFamily: 'var(--font-heading)', marginBottom: '0.25rem' }}>{cohortName || 'Loading...'}</h2>
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>
            {studentCount} registered {studentCount === 1 ? 'student' : 'students'} in this academic cycle
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="Search name, matric, or email..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              padding: '0.5rem 0.75rem',
              background: 'var(--bg-surface-solid)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-ivory)',
              borderRadius: '4px',
              outline: 'none',
              minWidth: '220px'
            }}
          />
          <button type="submit" className="btn-premium primary" style={{ padding: '0.5rem 0.9rem', fontSize: '0.85rem' }}>
            Search
          </button>
          {searchQuery && (
            <button
              type="button"
              className="btn-premium"
              style={{ padding: '0.5rem 0.75rem', fontSize: '0.85rem' }}
              onClick={() => {
                setSearchQuery('');
                setStudentPage(0);
                fetchCohortStudents(0, '');
              }}
            >
              Clear
            </button>
          )}
        </form>
      </header>

      {loading ? (
        <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2rem' }}>Loading students...</div>
      ) : (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              Showing {students.length} of {studentCount} students
            </span>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <button
                className="btn-premium"
                disabled={studentPage === 0}
                onClick={() => setStudentPage(p => p - 1)}
                style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem', opacity: studentPage === 0 ? 0.5 : 1 }}
              >Previous</button>
              <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Page {studentPage + 1} of {Math.max(1, Math.ceil(studentCount / PAGE_SIZE))}</span>
              <button
                className="btn-premium"
                disabled={(studentPage + 1) * PAGE_SIZE >= studentCount}
                onClick={() => setStudentPage(p => p + 1)}
                style={{ padding: '0.3rem 0.6rem', fontSize: '0.8rem', opacity: (studentPage + 1) * PAGE_SIZE >= studentCount ? 0.5 : 1 }}
              >Next</button>
            </div>
          </div>

          {students.length === 0 ? (
            <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2rem', background: 'var(--bg-surface-solid)', borderRadius: '6px' }}>
              No students found in this academic year.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
              {students.map(s => (
                <Link to={`/students/${s.id}`} key={s.enrollment_id || s.id} style={{ textDecoration: 'none' }}>
                  <div className="glass-panel" style={{ padding: '1.5rem', cursor: 'pointer', transition: 'transform 0.2s, border-color 0.2s', border: '1px solid var(--border-subtle)' }}
                       onMouseOver={(e) => e.currentTarget.style.borderColor = 'var(--accent-gold)'}
                       onMouseOut={(e) => e.currentTarget.style.borderColor = 'var(--border-subtle)'}>
                    <h4 style={{ color: 'var(--text-ivory)', marginBottom: '0.5rem' }}>{s.full_name}</h4>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                      <span>Matriculation: <strong style={{ color: '#aaa' }}>{s.matriculation_number || 'N/A'}</strong></span>
                      {s.registration_type === 'supernatural' ? (
                        <>
                          {s.course_of_selection && (
                            <span>Course: <strong style={{ color: 'var(--accent-gold)' }}>{s.course_of_selection}</strong></span>
                          )}
                          {s.programme_applied && (
                            <span>
                              Mode: <strong style={{ color: /online\s*\+\s*physical/i.test(s.programme_applied) ? '#a78bfa' : /\bphysical\b/i.test(s.programme_applied) ? '#fbbf24' : '#38bdf8' }}>
                                {s.programme_applied}
                              </strong>
                            </span>
                          )}
                        </>
                      ) : (
                        <span>Semester: <strong style={{ color: '#aaa' }}>{s.semester || 'First'}</strong></span>
                      )}
                      <span>Email: {s.email}</span>
                      <span style={{ marginTop: '0.5rem' }}>
                        Status: <span style={{
                          color: s.is_active ? '#00cc66' : '#ffaa33',
                          fontWeight: 'bold',
                          fontSize: '0.75rem',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: s.is_active ? 'rgba(0,204,102,0.1)' : 'rgba(255,170,51,0.1)',
                          border: `1px solid ${s.is_active ? '#00cc66' : '#ffaa33'}`
                        }}>
                          {s.is_active ? 'ACTIVE' : 'INACTIVE'}
                        </span>
                      </span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const StudentDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [student, setStudent] = useState(null);
  const [assessments, setAssessments] = useState([]);
  const [scripts, setScripts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cohortName, setCohortName] = useState('');
  const [assessmentTotals, setAssessmentTotals] = useState({});
  const [enrollments, setEnrollments] = useState([]);
  const [cohortNameMap, setCohortNameMap] = useState({});

  useEffect(() => {
    fetchStudentData();
  }, [id]);

  const fetchStudentData = async () => {
    setLoading(true);

    const { data: profileData } = await supabase.from('profiles').select('*, academic_years(name)').eq('id', id).single();
    if (!profileData) {
      setLoading(false);
      return;
    }
    setStudent(profileData);
    setCohortName(profileData.academic_years?.name || 'Unassigned');

    let enrollmentHistory = [];
    const { data: enrollData, error: enrollErr } = await supabase
      .from('student_enrollments')
      .select('*, academic_years(name)')
      .eq('student_id', id)
      .order('created_at', { ascending: false });
    if (!enrollErr && enrollData) {
      enrollmentHistory = enrollData;
      setEnrollments(enrollData);
    } else {
      setEnrollments([]);
    }

    const namesMap = {};
    if (profileData.cohort_id && profileData.academic_years?.name) {
      namesMap[profileData.cohort_id] = profileData.academic_years.name;
    }
    enrollmentHistory.forEach(e => {
      if (e.cohort_id && e.academic_years?.name) {
        namesMap[e.cohort_id] = e.academic_years.name;
      }
    });
    setCohortNameMap(namesMap);

    const cohortIds = [...new Set([
      profileData.cohort_id,
      ...enrollmentHistory.map(e => e.cohort_id)
    ].filter(Boolean))];

    if (cohortIds.length > 0) {
      const { data: assessmentsData } = await supabase.from('assessments')
        .select('*')
        .in('cohort_id', cohortIds)
        .order('semester', { ascending: true })
        .order('created_at', { ascending: false });

      if (assessmentsData) {
        setAssessments(assessmentsData);
        const ids = assessmentsData.map(a => a.id);
        if (ids.length > 0) {
          const { data: totals } = await supabase
            .from('questions')
            .select('assessment_id, points')
            .in('assessment_id', ids);
          if (totals) {
            const map = {};
            totals.forEach(q => { map[q.assessment_id] = (map[q.assessment_id] || 0) + q.points; });
            setAssessmentTotals(map);
          }
        }
      }

      const { data: scriptsData } = await supabase.from('candidate_scripts')
        .select('*')
        .eq('candidate_id', id);

      if (scriptsData) setScripts(scriptsData);
    }

    setLoading(false);
  };

  const toggleActivation = async () => {
    const newStatus = !student.is_active;
    const { error } = await supabase.from('profiles').update({ is_active: newStatus }).eq('id', id);
    if (error) {
      toast.error(error.message);
    } else {
      if (student.cohort_id) {
        await supabase
          .from('student_enrollments')
          .update({ is_active: newStatus })
          .eq('student_id', id)
          .eq('cohort_id', student.cohort_id)
          .then(() => {});
      }
      setStudent({ ...student, is_active: newStatus });
      setEnrollments(prev => prev.map(e => e.cohort_id === student.cohort_id ? { ...e, is_active: newStatus } : e));
      toast.success(`Account ${newStatus ? 'activated' : 'deactivated'} successfully.`);
    }
  };

  const deleteAccount = async () => {
    if (!window.confirm("Are you sure you want to completely delete this student's account? This will permanently wipe their login credentials, profile, exam scripts, proctoring records, and uploaded files. This action cannot be undone.")) return;

    const { error, wipedAuth } = await deleteUserCompletely(id, student?.avatar_url);
    if (error) {
      toast.error(error.message);
    } else {
      if (wipedAuth) {
        toast.success("Student record completely deleted from database.");
      } else {
        toast("Profile removed, but auth login cleanup requires the delete SQL function in Supabase.", { icon: '⚠️' });
      }
      navigate(`/students/year/${student.cohort_id || 'unassigned'}`);
    }
  };

  if (loading) return <div style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '4rem' }}>Loading student data...</div>;
  if (!student) return <div style={{ color: '#ff4d4f', textAlign: 'center', padding: '4rem' }}>Student not found.</div>;

  return (
    <div style={{ animation: 'fadeIn 0.5s ease-out' }}>
      <div style={{ marginBottom: '2rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <button onClick={() => navigate(`/students/year/${student.cohort_id || 'unassigned'}`)} className="btn-premium secondary" style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem' }}>
          ← Back to {cohortName} List
        </button>
        <button onClick={() => navigate('/students')} className="btn-premium" style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem' }}>
          All Academic Years
        </button>
      </div>

      <header style={{ borderBottom: '1px solid var(--border-subtle)', paddingBottom: '2rem', marginBottom: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ color: 'var(--text-ivory)', fontFamily: 'var(--font-heading)' }}>{student.full_name}</h2>
          <p style={{ color: 'var(--text-muted)' }}>Matriculation: {student.matriculation_number || 'N/A'}</p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <span style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-muted)' }}>Academic Cycle: <strong style={{ color: 'var(--text-ivory)' }}>{cohortName}</strong></span>
          <span style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-muted)' }}>Program Type: <strong style={{ color: 'var(--text-ivory)' }}>{student.program_type === 'stretch' ? 'Continuous (Stretch)' : 'Multi-Semester'}</strong></span>
          {student.program_type !== 'stretch' && (
            <span style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-muted)' }}>Current Semester: <strong style={{ color: 'var(--text-ivory)' }}>{student.semester || 'First'}</strong></span>
          )}
        </div>
      </header>

      <div className="glass-panel" style={{ padding: '1.5rem', marginBottom: '2rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: '1px solid var(--border-subtle)', background: 'rgba(255,255,255,0.02)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Account Status:</span>
          <span style={{ 
            color: student.is_active ? '#00cc66' : '#ffaa33', 
            fontWeight: 'bold',
            padding: '4px 12px',
            borderRadius: '20px',
            fontSize: '0.8rem',
            background: student.is_active ? 'rgba(0,204,102,0.1)' : 'rgba(255,170,51,0.1)',
            border: `1px solid ${student.is_active ? '#00cc66' : '#ffaa33'}`
          }}>
            {student.is_active ? 'ACTIVE' : 'INACTIVE'}
          </span>
        </div>
        <div style={{ display: 'flex', gap: '1rem' }}>
          <button 
            onClick={toggleActivation} 
            className={`btn-premium ${student.is_active ? 'secondary' : 'primary'}`}
            style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
          >
            {student.is_active ? 'Deactivate Account' : 'Activate Account'}
          </button>
          <button 
            onClick={deleteAccount} 
            className="btn-premium"
            style={{ padding: '0.5rem 1rem', fontSize: '0.85rem', color: '#ff4d4f', borderColor: '#ff4d4f' }}
          >
            Delete Account
          </button>
        </div>
      </div>

      <h3 style={{ color: 'var(--accent-gold)', marginBottom: '1rem' }}>Student Profile</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '1.5rem', background: 'var(--bg-surface-solid)', padding: '1.5rem', borderRadius: '4px', marginBottom: '3rem', border: '1px solid var(--border-subtle)' }}>
        {student.avatar_url && (
          <div style={{ gridColumn: '1 / -1', marginBottom: '0.5rem' }}>
            <img src={student.avatar_url} alt="Student Avatar" style={{ width: '120px', height: '120px', objectFit: 'cover', borderRadius: '4px', border: '2px solid var(--accent-gold)' }} />
          </div>
        )}
        <div><strong style={{ color: 'var(--text-muted)' }}>Email:</strong><br/>{student.email}</div>
        <div><strong style={{ color: 'var(--text-muted)' }}>Telephone:</strong><br/>{student.telephone || 'N/A'}</div>
        <div><strong style={{ color: 'var(--text-muted)' }}>Date of Birth:</strong><br/>{student.date_of_birth || 'N/A'}</div>
        <div><strong style={{ color: 'var(--text-muted)' }}>Occupation:</strong><br/>{student.occupation || 'N/A'}</div>
        <div><strong style={{ color: 'var(--text-muted)' }}>Highest Qualification:</strong><br/>{student.highest_qualification || 'N/A'}</div>
        <div><strong style={{ color: 'var(--text-muted)' }}>Church Attended:</strong><br/>{student.church_attended || 'N/A'}</div>
        <div style={{ gridColumn: '1 / -1' }}><strong style={{ color: 'var(--text-muted)' }}>Address:</strong><br/>{student.address || 'N/A'}</div>
        
        <div style={{ gridColumn: '1 / -1', marginTop: '0.5rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '1.5rem' }}></div>
        
        <div style={{ gridColumn: '1 / -1' }}>
          <strong style={{ color: 'var(--text-muted)' }}>Registration Form Used:</strong><br/>
          <span style={{ color: 'var(--accent-gold)' }}>
            {student.registration_type === 'supernatural'
              ? (student.programme_applied ? 'School of Supernatural (2027 Session)' : 'School of Supernatural (Feb 2026 Session)')
              : student.registration_type === 'theology'
                ? 'ZIBI - Theology Course - 2025'
                : 'ZIBI Application Form (General)'}
          </span>
        </div>
        {student.registration_type === 'supernatural' && student.programme_applied && student.programme_applied.includes(' — ') ? (
          <>
            <div>
              <strong style={{ color: 'var(--text-muted)' }}>Edition / Study Mode:</strong><br/>
              <span style={{ color: /online\s*\+\s*physical/i.test(student.programme_applied) ? '#a78bfa' : /\bphysical\b/i.test(student.programme_applied) ? '#fbbf24' : '#38bdf8', fontWeight: 600 }}>
                {student.programme_applied.split(' — ')[0]}
              </span>
            </div>
            <div>
              <strong style={{ color: 'var(--text-muted)' }}>Program Session:</strong><br/>
              {student.programme_applied.split(' — ')[1]}
            </div>
          </>
        ) : (
          <div style={{ gridColumn: '1 / -1' }}><strong style={{ color: 'var(--text-muted)' }}>Programme Applied For:</strong><br/>{student.programme_applied || 'N/A'}</div>
        )}
        <div style={{ gridColumn: '1 / -1' }}><strong style={{ color: 'var(--text-muted)' }}>Course of Selection:</strong><br/>{student.course_of_selection || 'N/A'}</div>
        <div style={{ gridColumn: '1 / -1' }}><strong style={{ color: 'var(--text-muted)' }}>Reason for Application:</strong><br/>{student.reason_for_application || 'N/A'}</div>
        <div style={{ gridColumn: '1 / -1' }}><strong style={{ color: 'var(--text-muted)' }}>Sponsorship Details:</strong><br/>{student.sponsorship_details || 'N/A'}</div>
        <div style={{ gridColumn: '1 / -1' }}><strong style={{ color: 'var(--text-muted)' }}>Two Referees:</strong><br/>{student.two_referees || 'N/A'}</div>
        
        <div style={{ gridColumn: '1 / -1', marginTop: '0.5rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '1.5rem' }}></div>
        
        <div><strong style={{ color: 'var(--text-muted)' }}>Holy Ghost Baptism:</strong><br/>{student.holy_ghost_baptism || 'N/A'}</div>
        <div style={{ gridColumn: '1 / -1' }}><strong style={{ color: 'var(--text-muted)' }}>Water Baptism:</strong><br/>{student.water_baptism_desc || 'N/A'}</div>
        <div style={{ gridColumn: '1 / -1' }}><strong style={{ color: 'var(--text-muted)' }}>Research Interest:</strong><br/>{student.research_interest || 'N/A'}</div>
      </div>

      {enrollments.length > 0 && (
        <div style={{ marginBottom: '3rem' }}>
          <h3 style={{ color: 'var(--accent-gold)', marginBottom: '1rem' }}>Program & Cycle History</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
            {enrollments.map(enr => (
              <div
                key={enr.id}
                style={{
                  background: 'var(--bg-surface-solid)',
                  border: enr.cohort_id === student.cohort_id ? '1px solid var(--accent-gold)' : '1px solid var(--border-subtle)',
                  borderRadius: '6px',
                  padding: '1rem 1.25rem'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <strong style={{ color: 'var(--accent-gold)' }}>{enr.academic_years?.name || 'Academic Cycle'}</strong>
                  {enr.cohort_id === student.cohort_id && (
                    <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(197, 160, 89, 0.15)', color: 'var(--accent-gold)', fontWeight: 600 }}>
                      Current
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  <span>Matriculation: <strong style={{ color: 'var(--text-ivory)' }}>{enr.matriculation_number || 'N/A'}</strong></span>
                  <span>Course: <strong style={{ color: 'var(--text-ivory)' }}>{enr.course_of_selection || 'N/A'}</strong></span>
                  {enr.programme_applied && (
                    <span>Programme / Mode: <strong style={{ color: 'var(--text-ivory)' }}>{enr.programme_applied}</strong></span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <h3 style={{ color: 'var(--accent-gold)', marginBottom: '1rem' }}>Academic Record</h3>
      
      {(() => {
        const multipleCohorts = Object.keys(cohortNameMap).length > 1;
        const renderTable = (list, title) => (
          <div style={{ marginBottom: '2rem' }}>
            {title && <h4 style={{ color: 'var(--text-ivory)', marginBottom: '1rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>{title}</h4>}
            <div className="admin-table-container">
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', color: 'var(--text-body)' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <th style={{ padding: '1rem', color: 'var(--text-muted)' }}>Course</th>
                    <th style={{ padding: '1rem', color: 'var(--text-muted)' }}>Semester</th>
                    <th style={{ padding: '1rem', color: 'var(--text-muted)', textAlign: 'center' }}>MCQ Score</th>
                    <th style={{ padding: '1rem', color: 'var(--text-muted)', textAlign: 'center' }}>Theory Score</th>
                    <th style={{ padding: '1rem', color: 'var(--accent-gold)', textAlign: 'right' }}>Total Score</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map(assessment => {
                    const script = scripts.find(s => s.assessment_id === assessment.id);
                    return (
                      <tr key={assessment.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '1rem', color: 'var(--text-ivory)' }}>
                          {assessment.course_code} - {assessment.course_name}
                          {multipleCohorts && cohortNameMap[assessment.cohort_id] && (
                            <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              {cohortNameMap[assessment.cohort_id]}
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '1rem' }}>{assessment.semester}</td>
                        <td style={{ padding: '1rem', textAlign: 'center' }}>{script ? script.auto_mcq_score : <span style={{ color: 'var(--border-focus)' }}>N/A</span>}</td>
                        <td style={{ padding: '1rem', textAlign: 'center' }}>{script ? (script.is_graded ? script.manual_theory_score : 'Pending') : <span style={{ color: 'var(--border-focus)' }}>N/A</span>}</td>
                        <td style={{ padding: '1rem', textAlign: 'right', fontWeight: 'bold', color: script && script.is_graded ? '#00ff88' : 'var(--text-ivory)' }}>
                          {script ? (script.is_graded ? `${script.auto_mcq_score + script.manual_theory_score} / ${assessmentTotals[assessment.id] || '?'}` : 'N/A') : <span style={{ color: 'var(--border-focus)' }}>N/A</span>}
                        </td>
                      </tr>
                    );
                  })}
                  {list.length === 0 && (
                    <tr><td colSpan="5" style={{ padding: '1rem', textAlign: 'center', color: 'var(--text-muted)' }}>No courses found in this category.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );

        if (student.program_type === 'stretch') {
          return renderTable(assessments, null);
        } else {
          const firstSem = assessments.filter(a => a.semester === 'First');
          const secondSem = assessments.filter(a => a.semester === 'Second');
          return (
            <>
              {renderTable(firstSem, 'First Semester')}
              {renderTable(secondSem, 'Second Semester')}
            </>
          );
        }
      })()}
    </div>
  );
};

const AdminStudentsFlow = () => {
  return (
    <main className="login-wrapper" style={{ alignItems: 'flex-start', paddingTop: '4rem' }}>
      <div className="glass-panel" style={{ maxWidth: '1000px', width: '100%', padding: '2rem' }}>
        <Routes>
          <Route path="/" element={<StudentDirectory />} />
          <Route path="/year/:cohortId" element={<CohortStudentsList />} />
          <Route path="/:id" element={<StudentDetail />} />
        </Routes>
      </div>
    </main>
  );
};

export default AdminStudentsFlow;
