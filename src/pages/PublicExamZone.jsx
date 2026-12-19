import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Bookmark, CalendarDays, Trophy, X } from 'lucide-react';
import AppShell from '../components/AppShell';
import Header from '../components/home/Header';
import '../components/home/home.css';
import { Button, Skeleton } from '../components/ui';
import ExamCard from '../components/ExamCard';
import { AuthContext } from '../context/AuthContext';
import { fetchAllPublicExams, fetchListedExamsForTeacher, fetchOwnProfile, fetchStudentHistory } from '../lib/examApi';
import { studentSubscriptions } from '../lib/groupSubscriptions';
import { studentCanSeeExam } from '../lib/syllabus';
import { isPublicGroupCode, isPublicGroupName } from '../lib/publicGroup';
import { examVisibility } from '../lib/examVisibility';
import { canEnterExam } from '../lib/teacherAccess';
import { localDb } from '../lib/localDb';
import { examSortNewest } from '../lib/dailyTopicQuiz';
import { filterPublicExams, uniqueSubjects } from '../lib/publicExams';
import { isExamEnded, isExamScheduled } from '../lib/utils';
import { republicMonthTitle } from '../lib/republicExam';
import { isWeekendExamId, weekendExamForStudent } from '../lib/weekendWeakExam';

const MONTHS = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'İyn', 'İyl', 'Avq', 'Sen', 'Okt', 'Noy', 'Dek'];

function shortDay(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!m || !d) return iso;
  return `${d} ${MONTHS[m - 1]}`;
}

function sourceName(exam) {
  if (exam?.weekend) return 'Zəifliklər';
  if (examVisibility(exam) === 'public' || isPublicGroupName(exam.groupName)) return 'İctimai imtahan';
  return exam.teacherName || exam.TeacherName || 'Müəllim';
}

export default function PublicExamZone({ embedded = false }) {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const dateRef = useRef(null);
  const [exams, setExams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dateMode, setDateMode] = useState('all');
  const [pickDate, setPickDate] = useState('');
  const subject = searchParams.get('subject') || 'all';
  const [savedOnly, setSavedOnly] = useState(() => searchParams.get('saved') === '1');
  const [savedRev, setSavedRev] = useState(0);
  const [history, setHistory] = useState([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const list = await fetchAllPublicExams();
        let profile = user;
        if (user?.role === 'Student' && !user?.practice) {
          profile = { ...user, ...(await fetchOwnProfile().catch(() => ({}))) };
        }
        const pending = String(profile?.trialMessage || profile?.TrialMessage || '').startsWith('JOINPENDING|');
        const publicMember = isPublicGroupName(profile?.groupName || profile?.GroupName) || isPublicGroupCode(profile?.groupName || profile?.GroupName);
        const teacherIds = pending ? [] : [...new Set([
          publicMember ? null : (profile?.teacherId ?? profile?.TeacherId),
          ...studentSubscriptions(user?.id)
            .filter((row) => !isPublicGroupName(row.groupName) && !isPublicGroupCode(row.inviteCode) && !isPublicGroupCode(row.groupName))
            .map((row) => row.teacherId),
        ].filter((id) => id != null && id !== ''))];
        const listed = (await Promise.all(teacherIds.map((id) => fetchListedExamsForTeacher(id).catch(() => [])))).flat();
        const merged = [...list, ...listed].filter((exam, index, all) => (
          exam?.id != null
          && (!user || user.role !== 'Student' || studentCanSeeExam(profile, exam))
          && all.findIndex((row) => String(row.id) === String(exam.id)) === index
        ));
        if (!cancelled) setExams(merged);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.practice]);

  useEffect(() => {
    if (!user?.id) return undefined;
    let cancelled = false;
    fetchStudentHistory(user.id).then((list) => {
      if (!cancelled) setHistory(list);
    }).catch(() => {
      if (!cancelled) setHistory([]);
    });
    return () => { cancelled = true; };
  }, [user?.id]);

  useEffect(() => {
    const bump = () => setSavedRev((n) => n + 1);
    window.addEventListener('exampulse-saved-exams', bump);
    return () => window.removeEventListener('exampulse-saved-exams', bump);
  }, []);

  const student = user?.role === 'Student' || user?.practice;
  const weekendExam = useMemo(
    () => (student ? weekendExamForStudent(user) : null),
    [student, user?.id, user?.practice, savedRev],
  );
  const savedIds = useMemo(() => {
    if (!student || !user?.id) return new Set();
    return new Set(localDb.getSavedExams(user.id).map((item) => String(item.id)));
  }, [student, user?.id, savedRev]);
  const catalog = useMemo(() => {
    const rows = weekendExam ? [weekendExam, ...exams.filter((exam) => String(exam.id) !== String(weekendExam.id))] : exams;
    return rows;
  }, [exams, weekendExam]);
  const subjects = useMemo(() => uniqueSubjects(catalog), [catalog]);
  const filtered = useMemo(() => {
    const stubs = savedOnly ? localDb.getSavedExams(user?.id) : [];
    const seen = new Set(catalog.map((exam) => String(exam.id)));
    const merged = savedOnly
      ? [...catalog, ...stubs.filter((stub) => !seen.has(String(stub.id)))]
      : catalog;
    return filterPublicExams(merged, {
      dateMode,
      pickDate,
      subject,
      savedIds: savedOnly ? savedIds : null,
    }).sort((a, b) => {
      if (a?.weekend && !b?.weekend) return -1;
      if (!a?.weekend && b?.weekend) return 1;
      return examSortNewest(a, b);
    });
  }, [catalog, dateMode, pickDate, subject, savedOnly, savedIds, user?.id]);
  const filteredOn = dateMode !== 'all' || subject !== 'all' || Boolean(pickDate) || savedOnly;

  const rememberExam = (exam) => {
    if (!student || !user?.id || exam?.weekend) return;
    const owner = exam.teacherId ?? exam.TeacherId;
    if (owner) localDb.followTeacher(user.id, owner);
    if (exam?.id != null) localDb.setExamVisibility(exam.id, 'public');
  };

  const openExam = (exam) => {
    if (exam?.weekend || isWeekendExamId(exam?.id)) {
      if (exam.weekendDone) {
        navigate(`/student/weekend/result/${encodeURIComponent(exam.weekendWeek)}`);
        return;
      }
      if (!exam.weekendOpen) return;
      navigate('/student/weekend/take');
      return;
    }
    if (isExamScheduled(exam)) return;
    if (!student) {
      navigate('/login');
      return;
    }
    rememberExam(exam);
    if (isExamEnded(exam)) {
      navigate(`/student/exams/${exam.id}/review`);
      return;
    }
    navigate(`/student/exams/${exam.id}?basla=1`);
  };

  const setSubject = (name) => {
    const next = new URLSearchParams(searchParams);
    if (!name || name === 'all') next.delete('subject');
    else next.set('subject', name);
    setSearchParams(next, { replace: true });
  };

  const clearFilters = () => {
    setDateMode('all');
    setPickDate('');
    setSavedOnly(false);
    const next = new URLSearchParams(searchParams);
    next.delete('subject');
    next.delete('saved');
    setSearchParams(next, { replace: true });
  };

  const setDay = (mode) => {
    setDateMode(mode);
    setPickDate('');
  };

  const monthEnd = new Date();
  monthEnd.setMonth(monthEnd.getMonth() + 1, 1);
  monthEnd.setHours(0, 0, 0, 0);
  const leftMs = Math.max(0, monthEnd.getTime() - Date.now());
  const leftDays = Math.floor(leftMs / 86400000);
  const leftHours = Math.floor((leftMs % 86400000) / 3600000);

  const board = (
    <div className="sx-board">
      {student ? (
        <Link className="sy-rb" to="/student/republic">
          <span className="ic"><Trophy size={22} /></span>
          <span>
            <b>{republicMonthTitle()}</b>
            <small>Bağlanır: {leftDays}g {leftHours}s</small>
          </span>
          <span className="go">Aç</span>
        </Link>
      ) : null}

      <section className="sx-flt" aria-label="Filtrlər">
        <div className="sx-fr">
          <div className="sx-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={dateMode === 'all' && !pickDate} onClick={() => setDay('all')}>Hamısı</button>
            <button type="button" role="tab" aria-selected={dateMode === 'today'} onClick={() => setDay('today')}>Bu gün</button>
            <button type="button" role="tab" aria-selected={dateMode === 'yesterday'} onClick={() => setDay('yesterday')}>Dünən</button>
          </div>
          <button
            type="button"
            className={`sx-ib${pickDate ? ' on' : ''}`}
            aria-label="Tarix seç"
            onClick={() => dateRef.current?.showPicker?.() || dateRef.current?.click()}
          >
            <CalendarDays size={22} />
          </button>
          <input
            ref={dateRef}
            type="date"
            value={pickDate}
            onChange={(e) => {
              const value = e.target.value;
              setPickDate(value);
              setDateMode(value ? 'pick' : 'all');
            }}
            aria-hidden
            tabIndex={-1}
            className="sx-date"
          />
        </div>
        <div className="sx-fr">
          <label className="sx-sel">
            <select value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Fənn">
              <option value="all">Bütün fənlər</option>
              {subjects.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </label>
          {student ? (
            <button
              type="button"
              className={`sx-ib${savedOnly ? ' on' : ''}`}
              aria-pressed={savedOnly}
              aria-label="Yalnız saxlananlar"
              onClick={() => setSavedOnly((on) => !on)}
            >
              <Bookmark size={22} fill={savedOnly ? 'currentColor' : 'none'} />
            </button>
          ) : null}
        </div>
        <div className="sx-meta">
          <span>{loading ? '…' : `${filtered.length} imtahan`}</span>
          {pickDate ? (
            <span className="sx-chipx">
              {shortDay(pickDate)}
              <button type="button" aria-label="Tarixi sil" onClick={() => { setPickDate(''); setDateMode('all'); }}>
                <X size={12} />
              </button>
            </span>
          ) : null}
          {filteredOn ? (
            <button type="button" className="sx-clear" onClick={clearFilters}>Təmizlə</button>
          ) : null}
        </div>
      </section>

      <div className="sx-eg" aria-live="polite">
        {loading ? (
          <>
            <Skeleton className="h-48 rounded-[24px]" />
            <Skeleton className="h-48 rounded-[24px]" />
          </>
        ) : filtered.length ? (
          filtered.map((exam) => {
            const weekend = Boolean(exam.weekend || isWeekendExamId(exam.id));
            const attempt = history.find((row) => String(row.examId) === String(exam.id));
            const locked = !weekend && examVisibility(exam) === 'private' && !canEnterExam(user, exam);
            const entered = weekend ? Boolean(exam.weekendDone) : Boolean(attempt?.submittedAt || attempt?.SubmittedAt);
            const scheduled = weekend ? !exam.weekendOpen && !exam.weekendDone : isExamScheduled(exam);
            const actionLabel = weekend
              ? (exam.weekendDone ? 'Nəticələrə bax' : exam.weekendOpen ? 'İmtahana başla' : 'Şənbə günü açılacaq')
              : locked
                ? 'Yalnız öz şagirdləri'
                : isExamEnded(exam) || entered
                  ? 'Nəticələrə bax'
                  : (student ? 'İmtahana başla' : 'Daxil olub bax');
            return (
              <ExamCard
                key={exam.id}
                paper
                exam={exam}
                teacherName={sourceName(exam)}
                locked={locked}
                entered={entered}
                resultText={entered && attempt?.percent != null ? `${Math.round(Number(attempt.percent))}%` : ''}
                actionLabel={actionLabel}
                saved={savedIds.has(String(exam.id))}
                onToggleSave={student ? (item) => {
                  localDb.toggleSavedExam(user.id, item);
                  setSavedRev((n) => n + 1);
                } : undefined}
                onOpen={scheduled || locked ? undefined : () => openExam(exam)}
              />
            );
          })
        ) : (
          <div className="sx-nil">
            <b>İmtahan tapılmadı</b>
            Filtri dəyişin və ya başqa tarix seçin.
          </div>
        )}
      </div>
    </div>
  );

  if (embedded) {
    return (
      <AppShell tone="paper" title="İmtahanlar">
        {board}
      </AppShell>
    );
  }

  return (
    <div className="home-page min-h-screen">
      <Header />
      <div className="mx-auto max-w-5xl px-5 py-10">
        {board}
        {user ? (
          <Button variant="secondary" className="mt-8" onClick={() => navigate('/student')}>
            Kabinetə qayıt
          </Button>
        ) : null}
      </div>
    </div>
  );
}
