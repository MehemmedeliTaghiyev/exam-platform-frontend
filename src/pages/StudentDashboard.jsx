import { useContext, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { useLocale } from '../context/LocaleContext';
import AppShell from '../components/AppShell';
import { Button, Card } from '../components/ui';
import {
  fetchAllPublicExams,
  fetchExam,
  fetchExams,
  fetchListedExamsForTeacher,
  fetchStudentHistory,
} from '../lib/examApi';
import { localDb } from '../lib/localDb';
import { examSubject, subjectProgress } from '../lib/publicExams';
import { formatHms, isExamOpen, isExamScheduled, resolveExamStatus } from '../lib/utils';
import {
  ensureWeekendPaper,
  isWeekendDay,
  isWeekendOpen,
  weekendResultFor,
  weekendWindow,
} from '../lib/weekendWeakExam';
import {
  day6CycleInfo,
  day6ResultFor,
  ensureDay6Paper,
  isDay6ReviewDay,
} from '../lib/day6ReviewQuiz';
import { countStreak, DAILY_EVENT, dailyDoneDays, dailyKey, dailyMine, dailyTopBoard, flameDying, flamePeak, syncDailyBoard, todaysQuestion, weekDots } from '../lib/dailyChallenge';
import { DAILY_TOPIC_SENDS, dailyTopicQuizPlan, examSortNewest } from '../lib/dailyTopicQuiz';
import {
  DAILY_TOPIC_EVENT,
  dailyTopicResultFor,
  ensureDailyTopicPaper,
} from '../lib/dailyTopicPaper';
import { studentSubscriptions } from '../lib/groupSubscriptions';
import { studentCanSeeExam } from '../lib/syllabus';
import { republicMonthTitle } from '../lib/republicExam';
import { tbilisiYmd } from '../lib/mathCalendar';
import { LIVE_WEEKLY_EXAM_ID, WEEKLY_SMOKE_EXAM_ID } from '../lib/weeklyMath';
import { resolveStudentGrade } from '../lib/gradeSyllabus';
import LatexText from '../components/LatexText';
import { Check, ChevronDown, Flame, X } from 'lucide-react';
import LatexText from '../components/LatexText';

function untilMonthEnd(now = new Date()) {
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const ms = Math.max(0, end.getTime() - now.getTime());
  return {
    d: Math.floor(ms / 86400000),
    h: Math.floor((ms % 86400000) / 3600000),
    m: Math.floor((ms % 3600000) / 60000),
  };
}

export default function StudentDashboard() {
  const { user } = useContext(AuthContext);
  const { t } = useLocale();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const submittedNotice = searchParams.get('teslim') === '1';
  const [exams, setExams] = useState([]);
  const [publicExams, setPublicExams] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [rankOpen, setRankOpen] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 1000);
    const bump = () => setTick((n) => n + 1);
    window.addEventListener(DAILY_EVENT, bump);
    window.addEventListener(DAILY_TOPIC_EVENT, bump);
    window.addEventListener('storage', bump);
    return () => {
      clearInterval(timer);
      window.removeEventListener(DAILY_EVENT, bump);
      window.removeEventListener(DAILY_TOPIC_EVENT, bump);
      window.removeEventListener('storage', bump);
    };
  }, []);

  useEffect(() => {
    if (!user?.id) return undefined;
    const day = todaysQuestion().day;
    syncDailyBoard(user, day).finally(() => setTick((n) => n + 1));
    const timer = setInterval(() => {
      syncDailyBoard(user, day).finally(() => setTick((n) => n + 1));
    }, 30000);
    return () => clearInterval(timer);
  }, [user?.id]);

  useEffect(() => {
    const run = async () => {
      setLoading(true);
      try {
        const teacherIds = [...new Set([
          user?.teacherId ?? user?.TeacherId,
          ...studentSubscriptions(user?.id).map((row) => row.teacherId),
        ].filter((id) => id != null && id !== ''))];
        const dailyIds = [...new Set(DAILY_TOPIC_SENDS.map((row) => row.examId).filter(Boolean))];
        const [examList, hist, pubs, listed, weekly, ...dailyExams] = await Promise.all([
          fetchExams().catch(() => []),
          fetchStudentHistory(user?.id),
          fetchAllPublicExams().catch(() => []),
          Promise.all(teacherIds.map((id) => fetchListedExamsForTeacher(id).catch(() => []))),
          fetchExam(LIVE_WEEKLY_EXAM_ID).catch(() => null),
          ...dailyIds.map((id) => fetchExam(id).catch(() => null)),
        ]);
        const merged = [
          ...examList,
          ...pubs,
          ...listed.flat(),
          weekly,
          ...dailyExams,
        ].filter((exam, index, all) => (
          exam?.id != null
          && String(exam.id) !== WEEKLY_SMOKE_EXAM_ID
          && resolveExamStatus(exam) !== 'Draft'
          && studentCanSeeExam(user, exam)
          && all.findIndex((row) => String(row.id) === String(exam.id)) === index
        ));
        setExams(merged);
        setHistory(hist);
        setPublicExams(pubs);
      } finally {
        setLoading(false);
      }
    };
    if (user) run();
  }, [user]);

  const openExam = (exam) => {
    if (isExamScheduled(exam)) return;
    const submitted = history.some((h) => {
      if (String(h.examId) !== String(exam.id)) return false;
      const status = String(h.status || h.Status || '').toLowerCase();
      if (status === 'inprogress' || status === 'in_progress') return false;
      return Boolean(h.submittedAt || h.SubmittedAt);
    });
    if (isExamOpen(exam) && (!submitted || user?.practice)) {
      navigate(`/student/exams/${exam.id}`);
      return;
    }
    navigate(`/student/exams/${exam.id}/review`);
  };

  const boardExams = useMemo(() => {
    const map = new Map();
    exams.forEach((exam) => {
      if (!exam || exam.id == null) return;
      if (resolveExamStatus(exam) === 'Draft') return;
      map.set(String(exam.id), exam);
    });
    return Array.from(map.values()).sort(examSortNewest);
  }, [exams]);

  const latestExams = useMemo(() => boardExams.slice(0, 5), [boardExams]);

  const todayKey = tbilisiYmd();
  const quizPlan = useMemo(
    () => dailyTopicQuizPlan(boardExams, todayKey, resolveStudentGrade(user)),
    [boardExams, todayKey, user],
  );
  const dayQuiz = quizPlan.primary;
  const reviewQuiz = quizPlan.review;
  const primaryDone = dailyTopicResultFor(user?.id, todayKey, 'primary');
  const reviewDone = dailyTopicResultFor(user?.id, todayKey, 'review');
  const primaryPaper = useMemo(
    () => (dayQuiz?.topic && !dayQuiz.exam ? ensureDailyTopicPaper(user, 'primary', todayKey) : null),
    [user?.id, dayQuiz?.topic, dayQuiz?.exam, todayKey, tick],
  );
  const reviewPaper = useMemo(
    () => (reviewQuiz?.topic && !reviewQuiz.exam ? ensureDailyTopicPaper(user, 'review', todayKey) : null),
    [user?.id, reviewQuiz?.topic, reviewQuiz?.exam, todayKey, tick],
  );

  const openDayQuiz = (slot) => {
    if (!slot?.topic) return;
    const role = slot.role || 'primary';
    if (slot.exam) {
      openExam(slot.exam);
      return;
    }
    const done = role === 'review' ? reviewDone : primaryDone;
    if (done) {
      navigate(`/student/topic-quiz/result/${encodeURIComponent(todayKey)}/${encodeURIComponent(role)}`);
      return;
    }
    navigate(`/student/topic-quiz/${encodeURIComponent(role)}`);
  };

  const dayQuizDoneLabel = (slot, personalDone) => {
    if (slot?.exam) {
      const attempt = history.find((h) => {
        if (String(h.examId) !== String(slot.exam.id)) return false;
        const status = String(h.status || h.Status || '').toLowerCase();
        if (status === 'inprogress' || status === 'in_progress') return false;
        return Boolean(h.submittedAt || h.SubmittedAt);
      });
      if (attempt) {
        const pct = Number(attempt.percent ?? attempt.Percent ?? attempt.score ?? attempt.Score);
        return Number.isFinite(pct) ? `Verilib · ${Math.round(pct)}%` : 'Verilib';
      }
      return null;
    }
    return personalDone ? `Verilib · ${personalDone.percent}%` : null;
  };

  const daily = useMemo(() => {
    const q = todaysQuestion();
    const days = dailyDoneDays(user?.id);
    history.forEach((row) => {
      const date = new Date(row.submittedAt || row.SubmittedAt);
      if (!Number.isNaN(date.getTime())) days.add(dailyKey(date));
    });
    const now = new Date();
    const board = dailyTopBoard(user, q.day, 5);
    return {
      q,
      done: dailyMine(user?.id, q.day),
      streak: countStreak(days, now),
      peak: flamePeak(days),
      dying: flameDying(days, now),
      week: weekDots(days, now),
      top: board.top,
      you: board.you,
    };
  }, [user, history, tick]);

  const weekend = useMemo(() => {
    const now = new Date();
    const win = weekendWindow(now);
    return {
      win,
      paper: ensureWeekendPaper(user),
      done: weekendResultFor(user?.id, win.week),
      open: isWeekendOpen(user, now),
      visible: isWeekendDay(now),
    };
  }, [user?.id, tick]);

  const day6 = useMemo(() => {
    const info = day6CycleInfo();
    return {
      info,
      paper: ensureDay6Paper(user),
      done: day6ResultFor(user?.id, info.cycleKey),
      open: isDay6ReviewDay(),
      visible: isDay6ReviewDay(),
    };
  }, [user?.id, tick]);

  const fenStats = useMemo(() => {
    const followed = new Set(localDb.followedTeacherIds(user?.id).map(String));
    const mine = user?.teacherId != null ? String(user.teacherId) : '';
    const joined = new Set();
    exams.forEach((exam) => joined.add(examSubject(exam)));
    publicExams.forEach((exam) => {
      const owner = String(exam.teacherId ?? exam.TeacherId ?? '');
      if (followed.has(owner) || (mine && owner === mine)) joined.add(examSubject(exam));
    });
    history.forEach((item) => {
      const exam = publicExams.find((e) => String(e.id) === String(item.examId))
        || exams.find((e) => String(e.id) === String(item.examId));
      if (exam) joined.add(examSubject(exam));
    });
    return subjectProgress(publicExams, history, Array.from(joined));
  }, [publicExams, history, exams, user?.id, user?.teacherId]);


  const left = untilMonthEnd();
  const dayNames = t('streak.days');
  const subjects = fenStats.slice(0, 6);
  const questionDone = Boolean(daily.done);

  return (
    <AppShell tone="paper" heading="greeting">
      {submittedNotice ? (
        <Card className="mb-6 text-center">
          <p className="text-lg font-extrabold">{t('student.submitted')}</p>
          <p className="mt-2 text-sm text-[var(--muted)]">{t('student.submittedText')}</p>
          <Button className="mt-4" variant="secondary" onClick={() => setSearchParams({})}>{t('common.close')}</Button>
        </Card>
      ) : null}

      <section className="st-hero" aria-labelledby="st-republic">
        <div>
          <span className="st-live"><i />Reklam · İmtahan açıqdır</span>
          <h2 id="st-republic">{republicMonthTitle()}</h2>
          <p>Sillabus mövzularından qarışıq sınaq. Səviyyəni ölç.</p>
          {subjects.length ? (
            <div className="st-chips">
              {subjects.map((row, index) => <span key={row.subject} className={index === 0 ? 'on' : ''}>{row.subject}</span>)}
            </div>
          ) : null}
        </div>
        <div>
          <span className="st-lb">Bağlanır</span>
          <div className="st-cd" aria-live="off">
            <div><b>{left.d}</b><small>gün</small></div>
            <div><b>{left.h}</b><small>saat</small></div>
            <div><b>{left.m}</b><small>dəq</small></div>
          </div>
          <Link className="st-btn" to="/student/republic">Sillabus · qarışıq sınaq</Link>
        </div>
      </section>

      <div className="st-row2">
        <section className="st-card st-fit">
          <div className="st-fl"><Flame size={30} /><h2>{t('streak.title', { n: daily.streak })}</h2></div>
          <p className="st-sub">Bu gün test et, seriyanı qoru</p>
          <div className="st-week">
            {daily.week.map((day) => (
              <div key={day.key} className={day.today ? 't' : ''}>
                <span className={`d${day.done ? ' done' : ''}${day.today ? ' today' : ''}`}>
                  {day.done ? <Check size={22} strokeWidth={3} /> : null}
                </span>
                <small>{Array.isArray(dayNames) ? dayNames[day.index] : ''}</small>
              </div>
            ))}
          </div>
        </section>
        <section className="st-card">
          <div className="st-sech">
            <h2>Fənlərin</h2>
            <Link className="st-sm" to="/student/public">İmtahanlar</Link>
          </div>
          {subjects.length ? subjects.map((row) => {
            const pct = row.total ? Math.min(100, Math.round((row.entered / row.total) * 100)) : 0;
            return (
              <Link key={row.subject} className="st-subj" to={`/student/public?subject=${encodeURIComponent(row.subject)}`}>
                <span className="li">{String(row.subject || '?').trim().charAt(0).toUpperCase()}</span>
                <span className="in">
                  <h3>{row.subject}</h3>
                  <p>{row.entered} / {row.total} imtahan</p>
                  <span className="bar"><i style={{ width: `${pct}%` }} /></span>
                </span>
                <span className="pc">{pct}%</span>
              </Link>
            );
          }) : <p className="st-sub">Fənn hələ yoxdur.</p>}
        </section>
      </div>

      <div className={`st-row3${rankOpen ? ' open' : ''}`}>
        <section className="st-card st-dc hl">
          <p className="st-eb">Günün sınağı</p>
          <h2>{dayQuiz?.topic || 'Bu gün sınaq yoxdur'}</h2>
          <p className="st-sub">
            {dayQuiz?.topic
              ? (dayQuizDoneLabel(dayQuiz, primaryDone)
                || (dayQuiz.exam
                  ? [dayQuiz.bandLabel, String(dayQuiz.exam.title || '').replace(/VIS:(public|private)\s*/gi, '').trim()].filter(Boolean).join(' · ')
                  : `${dayQuiz.bandLabel || 'Orta'} · ${primaryPaper?.questions?.length || 10} sual · son keçilən mövzu`))
              : 'Sillabusdan növbəti mövzu açılmayıb.'}
          </p>
          <span className="sp" />
          <button type="button" className="st-btn w" disabled={!dayQuiz?.topic} onClick={() => openDayQuiz(dayQuiz)}>
            {dayQuizDoneLabel(dayQuiz, primaryDone) ? 'Nəticəyə bax' : 'Sınağı aç'}
          </button>
        </section>
        <section className="st-card st-dc">
          <p className="st-eb">Əvvəlki mövzu · təkrar</p>
          <h2>{reviewQuiz?.topic || 'Təkrar yoxdur'}</h2>
          <p className="st-sub">
            {reviewQuiz?.topic
              ? (dayQuizDoneLabel(reviewQuiz, reviewDone)
                || (reviewQuiz.exam
                  ? [reviewQuiz.bandLabel, String(reviewQuiz.exam.title || '').replace(/VIS:(public|private)\s*/gi, '').trim()].filter(Boolean).join(' · ')
                  : `${reviewQuiz.bandLabel || 'Orta'} · ${reviewPaper?.questions?.length || 10} sual · keçilmiş mövzuların təkrarı`))
              : 'Keçilmiş mövzu hələ yoxdur.'}
          </p>
          <span className="sp" />
          <button type="button" className="st-btn dk w" disabled={!reviewQuiz?.topic} onClick={() => openDayQuiz(reviewQuiz)}>
            {dayQuizDoneLabel(reviewQuiz, reviewDone) ? 'Nəticəyə bax' : 'Təkrar sınağı aç'}
          </button>
        </section>
        <section className="st-card st-dc st-q" onClick={(e) => { if (e.target.closest('a,button')) return; setRankOpen((on) => !on); }}>
          <div className="st-chead">
            <div>
              <p className="st-eb">Günün sualı</p>
              <h2>Günün sınağı</h2>
              <p className="st-sub">{daily.q.subject}</p>
            </div>
            <span className="st-fire"><Flame size={18} />{daily.streak}</span>
          </div>
          <p className="st-q"><LatexText text={daily.q.text} /></p>
          <button type="button" className="st-rtg" aria-expanded={rankOpen} onClick={() => setRankOpen((on) => !on)}>
            <span>Günün reytinqi</span><ChevronDown size={18} />
          </button>
          {rankOpen ? (
            <div className="st-rank">
              <div className="st-lbh">
                <p className="st-sub">Top 5 · hər yeni sualda sıfırlanır</p>
                <Link to="/student/daily">Aç</Link>
              </div>
              <ul>
                {(daily.top || []).map((row) => (
                  <li key={row.id || row.rank}>
                    <span className="r">{row.rank}</span>
                    <span className={`nm${row.you ? ' me' : ''}`}>{row.you ? 'Sən' : row.name}</span>
                    {row.correct ? <Check className="ok" size={18} /> : <X className="no" size={18} />}
                    <span className="tm">{formatHms(row.durationSeconds).slice(-5)}</span>
                  </li>
                ))}
              </ul>
              {!daily.top?.length ? <p className="st-sub">Hələ cavab yoxdur.</p> : null}
            </div>
          ) : null}
          <span className="sp" />
          <button type="button" className="st-btn w" disabled={questionDone} onClick={() => navigate('/student/daily')}>
            {questionDone ? 'Cavab verildi' : 'Cavab ver'}
          </button>
        </section>
      </div>
    </AppShell>
  );
}

