import { useContext, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronRight, Lock, Trophy } from 'lucide-react';
import AppShell from '../components/AppShell';
import ExamCard from '../components/ExamCard';
import { Card, EmptyState, Skeleton } from '../components/ui';
import { AuthContext } from '../context/AuthContext';
import { fetchAllPublicExams, fetchExam, fetchExams, fetchListedExamsForTeacher, fetchStudentHistory } from '../lib/examApi';
import { studentSubscriptions } from '../lib/groupSubscriptions';
import {
  findSyllabusTopic,
  isSyllabusSubjectOpen,
  OPEN_SYLLABUS_SUBJECT,
  resultLabel,
  examSyllabusTopics,
  studentCanSeeExam,
  syllabusExamsForTopic,
  syllabusSubjects,
  syllabusTopicsForList,
} from '../lib/syllabus';
import {
  allCalendarTopics,
  findCalendarTopic,
  findIntervalByStart,
  formatIntervalRange,
  MATH_CALENDAR,
  studentTopicPlace,
  tbilisiYmd,
  topicHasEnded,
} from '../lib/mathCalendar';
import { MATH_GRADES, persistStudentGrade, resolveStudentGrade, topicAllowedForGrade } from '../lib/gradeSyllabus';
import { republicMonthTitle } from '../lib/republicExam';
import { DAILY_TOPIC_SENDS, topicTitleForDay } from '../lib/dailyTopicQuiz';
import { annotateTopicPapers, quizCountForTopic, topicAveragePercent } from '../lib/topicQuizDifficulty';
import {
  archiveWeeklyWindows,
  examIdOf,
  isStudentWeeklyExam,
  LIVE_WEEKLY_EASY_EXAM_ID,
  LIVE_WEEKLY_MEDIUM_EXAM_ID,
  republicMixedExams,
  WEEKLY_SMOKE_EXAM_ID,
  weeklyPairForInterval,
} from '../lib/weeklyMath';
import { canEnterExam } from '../lib/teacherAccess';
import { enteredExamIds } from '../lib/publicExams';
import { examRetakeReady, isExamEnded, isExamScheduled, resolveExamStatus, studentResultsReady } from '../lib/utils';
function SyllabusWindow({ phase, className, summary, children }) {
  const [open, setOpen] = useState(phase !== 'past');
  return (
    <details className={className} open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      {summary}
      {children}
    </details>
  );
}

function PaperGrid({ papers, attemptByExam, entered, user, openExam, navigate, annotate = false, series }) {
  const list = papers.filter(Boolean);
  if (!list.length) {
    return (
      <div className="mt-4">
        <EmptyState title="Hələ sınaq yoxdur" text="Bu mövzuya sınaq düşəndə burada açılacaq." />
      </div>
    );
  }
  const rows = annotate
    ? annotateTopicPapers(list, series)
    : list.map((exam) => ({ exam, bandLabel: '' }));
  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      {rows.map((row) => {
        const exam = row.exam;
        const attempt = attemptByExam.get(String(exam.id));
        const done = Boolean(attempt);
        const started = entered.has(String(exam.id));
        return (
          <ExamCard
            key={exam.id}
            paper
            exam={exam}
            progress={done ? 'done' : undefined}
            entered={started}
            resultText={[row.bandLabel, resultLabel(attempt, exam, user)].filter(Boolean).join(' · ')}
            teacherName={exam.teacherName}
            actionLabel={
              done
                ? (studentResultsReady(exam, user) ? 'Nəticəyə bax' : 'Təhvil verildi')
                : (canEnterExam(user, exam) || isStudentWeeklyExam(exam)) ? 'İmtahana başla' : 'Giriş yoxdur'
            }
            onOpen={
              isExamScheduled(exam) || !(canEnterExam(user, exam) || isStudentWeeklyExam(exam))
                ? undefined
                : () => openExam(exam)
            }
            onRetake={
              examRetakeReady(exam, attempt) && (canEnterExam(user, exam) || isStudentWeeklyExam(exam))
                ? () => navigate(`/student/exams/${exam.id}?yeniden=1`)
                : undefined
            }
          />
        );
      })}
    </div>
  );
}

export default function StudentSyllabus() {
  const { topicId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const [exams, setExams] = useState([]);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const subs = studentSubscriptions(user?.id);
  const ownTeacherId = user?.teacherId ?? user?.TeacherId;
  const defaultSubject = OPEN_SYLLABUS_SUBJECT;
  const [subject, setSubject] = useState(defaultSubject);
  const [grade, setGrade] = useState(() => {
    try { return resolveStudentGrade(user); } catch { return '11'; }
  });
  const placement = useMemo(() => studentTopicPlace(user), [user]);
  const dayQuizTopic = useMemo(() => topicTitleForDay(tbilisiYmd()), []);
  const windowStart = searchParams.get('pencere') || placement.place?.start;
  const viewed = findIntervalByStart(windowStart) || placement.place;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const teacherIds = [...new Set([
          ownTeacherId,
          ...subs.map((row) => row.teacherId),
        ].filter((id) => id != null && id !== ''))];
        const dailyIds = [...new Set(DAILY_TOPIC_SENDS.map((row) => row.examId).filter(Boolean))];
        const [mine, pubs, hist, listed, easy, medium, ...dailyExams] = await Promise.all([
          fetchExams().catch(() => []),
          fetchAllPublicExams().catch(() => []),
          fetchStudentHistory(user?.id).catch(() => []),
          Promise.all(teacherIds.map((id) => fetchListedExamsForTeacher(id).catch(() => []))),
          fetchExam(LIVE_WEEKLY_EASY_EXAM_ID).catch(() => null),
          fetchExam(LIVE_WEEKLY_MEDIUM_EXAM_ID).catch(() => null),
          ...dailyIds.map((id) => fetchExam(id).catch(() => null)),
        ]);
        const merged = [...mine, ...pubs, ...listed.flat(), easy, medium, ...dailyExams].filter((exam, index, all) => (
          exam?.id != null && all.findIndex((row) => String(row.id) === String(exam.id)) === index
        ));
        if (!cancelled) {
          setExams(merged.filter((exam) => (
            String(exam.id) !== WEEKLY_SMOKE_EXAM_ID
            && resolveExamStatus(exam) !== 'Draft'
            && studentCanSeeExam(user, exam)
          )));
          setHistory(hist);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id, ownTeacherId]);

  const attemptByExam = useMemo(() => {
    const map = new Map();
    history.forEach((item) => {
      if (item?.examId == null) return;
      const submitted = item.submittedAt || item.SubmittedAt;
      if (!submitted) return;
      map.set(String(item.examId), item);
    });
    return map;
  }, [history]);
  const entered = useMemo(() => enteredExamIds(history), [history]);

  const pair = useMemo(() => weeklyPairForInterval(viewed, exams), [viewed, exams]);
  const currentPair = useMemo(
    () => weeklyPairForInterval(placement.current, exams),
    [placement.current, exams],
  );
  const mixed = useMemo(() => republicMixedExams(exams), [exams]);
  const archives = useMemo(() => archiveWeeklyWindows(placement.today), [placement.today]);
  const mathTopics = useMemo(() => allCalendarTopics(), []);
  const calendarHit = findCalendarTopic(topicId);

  const papersForTopic = (topic) => {
    // Only papers tagged for this topic — not the whole weekly pair.
    const matched = (exams || []).filter((exam) => {
      if (!studentCanSeeExam(user, exam)) return false;
      if (examIdOf(exam) === WEEKLY_SMOKE_EXAM_ID) return false;
      if (examIdOf(exam) === LIVE_WEEKLY_EASY_EXAM_ID || examIdOf(exam) === LIVE_WEEKLY_MEDIUM_EXAM_ID) {
        return false; // asan/orta kağız yalnız «Həftəlik sınaq» blokunda
      }
      return examSyllabusTopics(exam).some((row) => row.title === topic.title);
    });
    const seen = new Set();
    return matched
      .filter((exam) => {
        const id = String(exam.id);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .sort((a, b) => Number(examIdOf(b) || 0) - Number(examIdOf(a) || 0));
  };

  const openExam = (exam) => {
    if (isExamScheduled(exam)) return;
    if (!canEnterExam(user, exam) && !isStudentWeeklyExam(exam)) return;
    if (isExamEnded(exam) || attemptByExam.has(String(exam.id))) {
      navigate(`/student/exams/${exam.id}/review`);
      return;
    }
    // Həftəlik və digər sınaqlar — suallar TakeExam kart UI-da açılır (PDF/DIM yox).
    navigate(`/student/exams/${exam.id}`);
  };

  const pickGrade = (next) => {
    try { setGrade(persistStudentGrade(user, next)); } catch { setGrade(String(next)); }
  };

  const openWindow = (start) => {
    const next = new URLSearchParams(searchParams);
    if (!start || start === placement.place?.start) next.delete('pencere');
    else next.set('pencere', start);
    setSearchParams(next);
    navigate({ pathname: '/student/syllabus', search: next.toString() ? `?${next}` : '' });
  };

  if (topicId && calendarHit.topic) {
    const windowPair = weeklyPairForInterval(calendarHit.interval, exams);
    const topicPapers = papersForTopic(calendarHit.topic);
    return (
      <AppShell tone="paper" title={calendarHit.topic.title}>
        <button type="button" className="syllabus-back" onClick={() => navigate('/student/syllabus')}>
          ← Sillabus
        </button>
        <p className="mt-2 text-sm text-[var(--muted)]">
          {formatIntervalRange(calendarHit.interval)}
          {calendarHit.interval?.send?.weekly
            ? ' · bu bölməyə aid mövzu sınaqları.'
            : ' · blok / situasiya pəncərəsi.'}
          {windowPair.archived ? ' Bu pəncərə arxivdir.' : ''}
        </p>
        {loading ? <Skeleton className="mt-6 h-40" /> : (
          <PaperGrid
            papers={topicPapers}
            attemptByExam={attemptByExam}
            entered={entered}
            user={user}
            openExam={openExam}
            navigate={navigate}
            annotate
            series={quizCountForTopic(calendarHit.topic.title, calendarHit.interval)}
          />
        )}
      </AppShell>
    );
  }

  if (topicId) {
    const topic = findSyllabusTopic(topicId);
    if (topic && !isSyllabusSubjectOpen(topic.subject)) {
      return (
        <AppShell tone="paper" title={topic.title}>
          <button type="button" className="syllabus-back" onClick={() => navigate('/student/syllabus')}>
            ← Sillabus
          </button>
          <div className="mt-6">
            <EmptyState
              title={`${topic.subject} hələ bağlıdır`}
              text="İndi yalnız Riyaziyyat sillabusu açıqdır. Digər fənlər tezliklə açılacaq."
            />
          </div>
        </AppShell>
      );
    }
    if (topic) {
      const list = syllabusExamsForTopic(exams, topic, user).filter((exam) => !isStudentWeeklyExam(exam));
      return (
        <AppShell tone="paper" title={topic.title}>
          <button type="button" className="syllabus-back" onClick={() => navigate('/student/syllabus')}>
            ← Sillabus
          </button>
          <p className="mt-2 text-sm text-[var(--muted)]">
            {topic.subject} · abunə qruplarınız və öz müəlliminizin sınaqları.
          </p>
          {loading ? <Skeleton className="mt-6 h-40" /> : null}
          {!loading && !list.length ? (
            <div className="mt-6">
              <EmptyState title="Bu mövzuda sınaq yoxdur" text="Müəllim bu başlıqda imtahan paylaşanda burada görünəcək." />
            </div>
          ) : (
            <PaperGrid papers={list} attemptByExam={attemptByExam} entered={entered} user={user} openExam={openExam} navigate={navigate} annotate />
          )}
        </AppShell>
      );
    }
  }

  const otherTopics = subject !== OPEN_SYLLABUS_SUBJECT
    ? syllabusTopicsForList(subject, exams, user)
    : [];

  const today = placement.today;
  const monthEnd = new Date();
  monthEnd.setMonth(monthEnd.getMonth() + 1, 1);
  monthEnd.setHours(0, 0, 0, 0);
  const leftMs = Math.max(0, monthEnd.getTime() - Date.now());
  const leftDays = Math.floor(leftMs / 86400000);
  const leftHours = Math.floor((leftMs % 86400000) / 3600000);
  let topicNo = 0;

  return (
    <AppShell tone="paper" title="Sillabus">
      <Link className="sy-rb" to="/student/republic">
        <span className="ic"><Trophy size={22} /></span>
        <span>
          <b>{republicMonthTitle()}</b>
          <small>Bağlanır: {leftDays}g {leftHours}s</small>
        </span>
        <span className="go">Aç</span>
      </Link>

      <p className="sy-intro">
        Bütün mövzular buradadır. Hər gün paneldə son keçilən mövzunun sınağı + bir əvvəlki mövzunun təkrarı açılır. Qarışıq sınaq Respublikadadır. 10-cu sinif bankda ayrıca test yoxdur — 9 və 11-ci sinifdən eyni mövzular göstərilir.
      </p>

      <div className="sy-sj">
        {syllabusSubjects().map((name) => {
          const open = isSyllabusSubjectOpen(name);
          if (!open) {
            return <span key={name}><Lock size={16} />{name}</span>;
          }
          return (
            <button key={name} type="button" className={subject === name ? 'on' : ''} onClick={() => setSubject(name)}>
              {name}
            </button>
          );
        })}
      </div>

      {subject === OPEN_SYLLABUS_SUBJECT ? (
        <>
          <div className="sy-sec">
            <div>
              <h2>Mövzular</h2>
              <p>Tarixə görə mövzu neçə gün davam edirsə, o qədər sınaq olur. Çətinlik sualdadır, kağızda yox.</p>
            </div>
            <div className="sy-tabs" role="tablist">
              {MATH_GRADES.map((row) => (
                <button
                  key={row}
                  type="button"
                  role="tab"
                  aria-selected={grade === row}
                  onClick={() => pickGrade(row)}
                >
                  {row === '11' ? '11-ci sinif' : `${row}-cu sinif`}
                </button>
              ))}
            </div>
          </div>
          {grade === '10' ? (
            <p className="sy-note">10-cu sinif üçün ayrıca test yoxdur — 9 və 11-ci sinifdən eyni mövzular göstərilir.</p>
          ) : null}
          {loading ? <Skeleton className="h-40" /> : (
            <div>
              {MATH_CALENDAR.intervals.map((interval) => {
                const rows = mathTopics.filter((row) => (
                  row.intervalStart === interval.start && topicAllowedForGrade(row.title, grade)
                ));
                if (!rows.length) return null;
                const phase = today > interval.end ? 'past' : today >= interval.start ? 'now' : 'next';
                const label = phase === 'past' ? 'Bitib' : phase === 'now' ? 'Hazırda' : 'Gələcək';
                const status = phase === 'past' ? 'mövzu bitib' : phase === 'now' ? 'mövzu davam edir' : 'mövzu başlamayıb';
                return (
                  <SyllabusWindow
                    key={interval.start}
                    phase={phase}
                    className={`sy-w${phase === 'now' ? ' cur' : ''}`}
                    summary={(
                    <summary>
                      <span className="d">{formatIntervalRange(interval)}</span>
                      <span className={`ph${phase === 'now' ? ' now' : ''}${phase === 'next' ? ' next' : ''}`}>{label}</span>
                      <span className="cnt">{rows.length} mövzu</span>
                      <ChevronDown size={20} />
                    </summary>
                    )}
                  >
                    <div className="sy-g">
                      {rows.map((row) => {
                        topicNo += 1;
                        const n = topicNo;
                        const papers = papersForTopic(row);
                        const started = papers.filter((exam) => entered.has(String(exam.id))).length;
                        const onTopic = phase === 'now' && dayQuizTopic && row.title === dayQuizTopic;
                        return (
                          <Link key={row.id} className="sy-tp" to={`/student/syllabus/${encodeURIComponent(row.id)}`}>
                            <span className="n">{n}</span>
                            <span className="in">
                              <h3>{row.title}{onTopic ? ' · bu gün' : ''}</h3>
                              <p>
                                {papers.length
                                  ? `${started}/${papers.length} sınağa daxil olub · ${status}`
                                  : `Hələ sınaq yoxdur · ${status}`}
                              </p>
                            </span>
                            {papers.length ? <span className="bd2">Sınaq var</span> : <ChevronRight size={18} />}
                          </Link>
                        );
                      })}
                    </div>
                  </SyllabusWindow>
                );
              })}
            </div>
          )}
        </>
      ) : (
        loading ? <Skeleton className="h-40" /> : (
          <div className="sy-g">
            {otherTopics.map((row) => {
              const list = syllabusExamsForTopic(exams, row, user);
              const started = list.filter((exam) => entered.has(String(exam.id))).length;
              return (
                <Link key={row.id} className="sy-tp" to={`/student/syllabus/${encodeURIComponent(row.id)}`}>
                  <span className="n">{row.order}</span>
                  <span className="in">
                    <h3>{row.title}</h3>
                    <p>{list.length ? `${started}/${list.length} sınağa daxil olub` : 'Hələ sınaq yoxdur'}</p>
                  </span>
                  {list.length ? <span className="bd2">Sınaq var</span> : <ChevronRight size={18} />}
                </Link>
              );
            })}
          </div>
        )
      )}
    </AppShell>
  );
}
