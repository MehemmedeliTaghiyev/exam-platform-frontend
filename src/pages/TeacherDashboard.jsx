import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, CalendarDays, Check, ChevronDown, Info, Plus } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import AppShell from '../components/AppShell';
import ExamRow from '../components/ExamRow';
import { Skeleton } from '../components/ui';
import { createExam, createSubject, deleteExam, fetchExams, fetchOwnProfile, fetchSubjects, updateExam } from '../lib/examApi';
import { isWeeklyQuiz } from '../lib/examKind';
import { errorMessage, examCanEdit, isExamDraft, isExamLive, normalizeRole, resolveExamStatus } from '../lib/utils';
import { republicAdminExams, republicMonthLabel } from '../lib/republicExam';
import { filterPublicExams, uniqueSubjects } from '../lib/publicExams';
import { EXAM_CREATE_OPEN, examDriveFileId } from '../lib/driveLinks';
import { canShareExamPublic, OPEN_SYLLABUS_SUBJECT, withMixedMark } from '../lib/syllabus';
import { durationHint, durationMinutesForQuestionCount } from '../lib/examDuration';
import { formatIntervalRange, MATH_CALENDAR } from '../lib/mathCalendar';

const MONTHS = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'İyn', 'İyl', 'Avq', 'Sen', 'Okt', 'Noy', 'Dek'];

function shortDay(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!m || !d) return iso;
  return `${d} ${MONTHS[m - 1]}`;
}

function examMonthKey(exam) {
  if (exam?.month) return String(exam.month);
  const raw = exam?.startTime || exam?.createdAt || '';
  const d = new Date(raw);
  if (!Number.isNaN(d.getTime())) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  return String(raw).slice(0, 7);
}

const STATUS_FILTERS = [
  { id: 'all', label: 'Hamısı' },
  { id: 'weekly', label: 'Həftəlik' },
  { id: 'live', label: 'Canlı' },
  { id: 'draft', label: 'Qaralama' },
  { id: 'finished', label: 'Bitmiş' },
];

function toDatetimeLocalValue(date) {
  const d = date instanceof Date ? date : new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function draftStorageKey(userId) {
  return `exampulse_exam_form_${userId || 'anon'}`;
}

function topicKey(start, title) {
  return `${start}::${title}`;
}

function topicTitleOf(key) {
  return String(key || '').split('::').slice(1).join('::');
}

export default function TeacherDashboard() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const isAdmin = normalizeRole(user?.role) === 'Admin';
  const [exams, setExams] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [, setTick] = useState(0);
  const skipDraftRef = useRef(false);
  const formRef = useRef({});

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [questionCount, setQuestionCount] = useState(10);
  const [durationMinutes, setDurationMinutes] = useState(() => durationMinutesForQuestionCount(10));
  const [durationManual, setDurationManual] = useState(false);
  const [subjectMode, setSubjectMode] = useState('existing');
  const [subjectId, setSubjectId] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [startLocal, setStartLocal] = useState(() => toDatetimeLocalValue(new Date()));
  const [driveFileLink, setDriveFileLink] = useState('');
  const [folderUrl, setFolderUrl] = useState('');
  const [visibility, setVisibility] = useState('private');
  const [selectedTopics, setSelectedTopics] = useState([]);
  const [topicsOpen, setTopicsOpen] = useState(false);
  const topicBoxRef = useRef(null);
  const [rankingEnabled, setRankingEnabled] = useState(true);
  const [examFilter, setExamFilter] = useState('all');
  const [dateMode, setDateMode] = useState('all');
  const [pickDate, setPickDate] = useState('');
  const [fen, setFen] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [menuOpen, setMenuOpen] = useState('');
  const dateRef = useRef(null);
  const filterRef = useRef(null);

  formRef.current = {
    title,
    description,
    questionCount,
    durationMinutes,
    subjectMode,
    subjectId,
    newSubject,
    startLocal,
    driveFileLink,
    visibility,
    selectedTopics,
    rankingEnabled,
  };

  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const load = async () => {
    setLoading(true);
    try {
      if (isAdmin) {
        const list = republicAdminExams();
        setExams(list);
        setSubjects([{ id: 'republic', name: 'Respublika' }]);
        setLoading(false);
        return;
      }
      const [examList, subjectList, me] = await Promise.all([
        fetchExams(),
        fetchSubjects(),
        fetchOwnProfile().catch(() => null),
      ]);
      setExams(examList);
      setSubjects(subjectList);
      if (me?.driveFolderUrl) setFolderUrl(me.driveFolderUrl);
      if (subjectList[0]) setSubjectId((prev) => prev || String(subjectList[0].id));
      else setSubjectMode('new');
    } catch {
      setExams([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [isAdmin]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftStorageKey(user?.id));
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved.title) setTitle(saved.title);
      if (saved.description) setDescription(saved.description);
      if (saved.questionCount) setQuestionCount(saved.questionCount);
      if (saved.durationMinutes) {
        setDurationMinutes(saved.durationMinutes);
        setDurationManual(true);
      } else if (saved.questionCount) {
        setDurationMinutes(durationMinutesForQuestionCount(saved.questionCount));
      }
      if (saved.subjectMode) setSubjectMode(saved.subjectMode);
      if (saved.subjectId) setSubjectId(String(saved.subjectId));
      if (saved.newSubject) setNewSubject(saved.newSubject);
      if (saved.startLocal) setStartLocal(saved.startLocal);
      if (saved.driveFileLink) setDriveFileLink(saved.driveFileLink);
      if (saved.visibility === 'public' || saved.visibility === 'private') setVisibility(saved.visibility);
      if (Array.isArray(saved.selectedTopics)) setSelectedTopics(saved.selectedTopics);
    } catch {
      /* ignore */
    }
  }, [user?.id]);

  useEffect(() => {
    if (!topicsOpen) return undefined;
    const close = (event) => {
      if (!topicBoxRef.current?.contains(event.target)) setTopicsOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [topicsOpen]);

  useEffect(() => {
    if (!showModal) return undefined;
    const timer = setTimeout(() => {
      localStorage.setItem(draftStorageKey(user?.id), JSON.stringify(formRef.current));
    }, 250);
    return () => clearTimeout(timer);
  }, [showModal, title, description, questionCount, durationMinutes, subjectMode, subjectId, newSubject, startLocal, driveFileLink, visibility, selectedTopics, user?.id]);

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setNewSubject('');
    setStartLocal(toDatetimeLocalValue(new Date()));
    setDriveFileLink('');
    setVisibility('private');
    setSelectedTopics([]);
    setTopicsOpen(false);
    setRankingEnabled(true);
    setSubjectMode(subjects.length ? 'existing' : 'new');
    localStorage.removeItem(draftStorageKey(user?.id));
  };

  const persistDraftRemote = async () => {
    const form = formRef.current;
    if (skipDraftRef.current) return;
    const topicNames = [...new Set((form.selectedTopics || []).map(topicTitleOf).filter(Boolean))];
    if (!topicNames.length) return;

    let subject = subjects.find((s) => String(s.name || '').toLocaleLowerCase('az') === 'riyaziyyat');
    try {
      if (!subject) {
        subject = await createSubject(OPEN_SYLLABUS_SUBJECT);
        setSubjects((prev) => [...prev.filter((s) => s.id !== subject.id), subject]);
      }
      if (!subject) return;

      const start = new Date(form.startLocal);
      const qCount = Number(form.questionCount) || 10;
      const duration = Number(form.durationMinutes) || durationMinutesForQuestionCount(qCount);
      const end = Number.isNaN(start.getTime())
        ? new Date(Date.now() + duration * 60 * 1000)
        : new Date(start.getTime() + duration * 60 * 1000);

      const existingDraftId = (() => {
        try {
          return JSON.parse(localStorage.getItem(draftStorageKey(user?.id)) || '{}').draftExamId;
        } catch {
          return null;
        }
      })();

      const mixed = topicNames.length > 1;
      const draftTitle = mixed ? `Qarışıq · ${topicNames.join(', ')}` : topicNames[0];
      const payload = {
        title: draftTitle,
        description: withMixedMark(form.description, mixed),
        totalQuestions: qCount,
        durationMinutes: duration,
        teacherId: user?.id,
        subjectId: subject?.id,
        subjectName: subject?.name,
        startTime: (Number.isNaN(start.getTime()) ? new Date() : start).toISOString(),
        endTime: end.toISOString(),
        isDraft: true,
        status: 'Draft',
        visibility: 'private',
        isPublic: false,
        pdfFileUrl: undefined,
        rankingEnabled: form.rankingEnabled !== false,
        kind: 'teacher',
      };

      let exam;
      if (existingDraftId) {
        try {
          await updateExam(existingDraftId, { ...payload, status: 'Draft' });
          exam = { id: existingDraftId };
        } catch {
          exam = await createExam(payload);
        }
      } else {
        exam = await createExam(payload);
      }

      localStorage.setItem(
        draftStorageKey(user?.id),
        JSON.stringify({ ...form, draftExamId: exam.id }),
      );
      setNotice('İmtahan qaralama kimi saxlanıldı. İstədiyiniz vaxt davam edə bilərsiniz.');
      await load();
    } catch {
      /* local form already saved */
    }
  };

  const closeModal = async () => {
    setShowModal(false);
    await persistDraftRemote();
  };

  const handleCreateExam = async (e) => {
    e.preventDefault();
    skipDraftRef.current = true;
    setSubmitting(true);
    setError('');
    setNotice('');

    try {
      const topicNames = [...new Set(selectedTopics.map(topicTitleOf).filter(Boolean))];
      if (!topicNames.length) {
        setError('Ən azı bir mövzu seçin.');
        setSubmitting(false);
        skipDraftRef.current = false;
        return;
      }
      let subject = subjects.find((s) => String(s.name || '').toLocaleLowerCase('az') === 'riyaziyyat');
      if (!subject) {
        subject = await createSubject(OPEN_SYLLABUS_SUBJECT);
        setSubjects((prev) => [...prev.filter((s) => s.id !== subject.id), subject]);
      }

      const start = new Date(startLocal);
      if (Number.isNaN(start.getTime())) {
        setError('Başlama tarixini seçin.');
        setSubmitting(false);
        skipDraftRef.current = false;
        return;
      }
      const qCount = Number(questionCount) || 10;
      const duration = Number(durationMinutes) || durationMinutesForQuestionCount(qCount);
      const end = new Date(start.getTime() + duration * 60 * 1000);

      const savedDraftId = (() => {
        try {
          return JSON.parse(localStorage.getItem(draftStorageKey(user?.id)) || '{}').draftExamId;
        } catch {
          return null;
        }
      })();

      const mixedTopics = topicNames.length > 1;
      const examTitle = mixedTopics ? `Qarışıq · ${topicNames.join(', ')}` : topicNames[0];
      const payload = {
        title: examTitle,
        description: withMixedMark(description, mixedTopics),
        totalQuestions: qCount,
        durationMinutes: duration,
        teacherId: user?.id,
        subjectId: subject?.id,
        subjectName: subject?.name,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        isDraft: true,
        status: 'Draft',
        visibility: 'private',
        isPublic: false,
        pdfFileUrl: undefined,
        rankingEnabled,
        kind: 'teacher',
      };

      let exam;
      if (savedDraftId) {
        try {
          await updateExam(savedDraftId, payload);
          exam = { id: savedDraftId, source: 'remote' };
        } catch {
          exam = await createExam(payload);
        }
      } else {
        exam = await createExam(payload);
      }

      setShowModal(false);
      resetForm();
      await load();
      navigate(`/teacher/exams/${exam.id}`, {
        state: exam.source === 'local' ? { localSaved: true } : undefined,
      });
    } catch (err) {
      skipDraftRef.current = false;
      setError(errorMessage(err, 'İmtahan yaradıla bilmədi.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleRanking = async (exam, next) => {
    setExams((list) => list.map((row) => (
      String(row.id) === String(exam.id) ? { ...row, rankingEnabled: next } : row
    )));
    try {
      await updateExam(exam.id, {
        ...exam,
        rankingEnabled: next,
        status: isWeeklyQuiz(exam) ? 'Weekly' : exam.status,
      });
    } catch {
      /* local toggle already saved */
    }
  };

  const handleShare = async (exam, visibility) => {
    if (!examDriveFileId(exam)) {
      setNotice('PDF əlavə olunmadan imtahan paylaşılmır.');
      return;
    }
    const vis = visibility === 'public' && canShareExamPublic(exam) ? 'public' : 'private';
    if (visibility === 'public' && vis !== 'public') {
      setNotice('Qarışıq sınaq yalnız öz tələbələrinizlə paylaşılır.');
      return;
    }
    try {
      const start = exam.startTime || new Date().toISOString();
      const duration = exam.durationMinutes || 45;
      const end = exam.endTime || new Date(new Date(start).getTime() + duration * 60 * 1000).toISOString();
      const status = new Date(start).getTime() > Date.now() ? 'Scheduled' : 'Live';
      await updateExam(exam.id, {
        ...exam,
        startTime: start,
        endTime: end,
        durationMinutes: duration,
        status,
        isDraft: false,
        visibility: vis,
        isPublic: vis === 'public',
      });
      setNotice(vis === 'public' ? 'İmtahan açıq paylaşıldı.' : 'İmtahan şagirdlərinizlə paylaşıldı.');
      await load();
    } catch (err) {
      setNotice(errorMessage(err, 'İmtahan paylaşılmadı.'));
    }
  };

  const handleDelete = async (exam) => {
    try {
      await deleteExam(exam.id);
      setExams((prev) => prev.filter((e) => String(e.id) !== String(exam.id)));
    } catch (err) {
      setNotice(errorMessage(err, 'İmtahan silinmədi.'));
    }
  };

  const fenNames = useMemo(() => uniqueSubjects(exams), [exams]);
  const monthKeys = useMemo(() => {
    const keys = [...new Set(exams.map(examMonthKey).filter(Boolean))];
    keys.sort((a, b) => String(b).localeCompare(String(a)));
    return keys;
  }, [exams]);
  const visibleExams = useMemo(() => {
    const dated = isAdmin
      ? exams.filter((exam) => monthFilter === 'all' || examMonthKey(exam) === monthFilter)
      : filterPublicExams(exams, { dateMode, pickDate, subject: fen });
    return dated.filter((exam) => {
      if (examFilter === 'weekly') return isWeeklyQuiz(exam);
      if (examFilter === 'draft') return isExamDraft(exam);
      if (examFilter === 'live') return isExamLive(exam);
      if (examFilter === 'finished') return resolveExamStatus(exam) === 'Finished';
      return true;
    });
  }, [exams, dateMode, pickDate, fen, examFilter, isAdmin, monthFilter]);
  const filteredOn = isAdmin
    ? examFilter !== 'all' || monthFilter !== 'all'
    : examFilter !== 'all' || dateMode !== 'all' || fen !== 'all' || Boolean(pickDate);
  const monthLabel = monthFilter === 'all' ? 'Bütün aylar' : republicMonthLabel(monthFilter);
  const dateLabel = pickDate
    ? shortDay(pickDate)
    : dateMode === 'today'
      ? 'Bu gün'
      : dateMode === 'yesterday'
        ? 'Dünən'
        : 'Bütün günlər';
  const fenLabel = fen === 'all' ? 'Bütün fənlər' : fen;

  const setDay = (mode) => {
    setDateMode(mode);
    setPickDate('');
  };

  const clearFilters = () => {
    setExamFilter('all');
    setDateMode('all');
    setPickDate('');
    setFen('all');
    setMonthFilter('all');
  };

  const mixedNow = selectedTopics.length > 1;
  const topicSummary = selectedTopics.map(topicTitleOf).filter(Boolean);
  const startDate = new Date(startLocal);
  const startHint = !startLocal || Number.isNaN(startDate.getTime())
    ? ''
    : startDate.getTime() > Date.now() + 60000
      ? 'Planlanmış: imtahan seçilən vaxtda açılacaq.'
      : 'İmtahan dərhal açılacaq.';
  const qCount = Number(questionCount) || 0;
  const dCount = Number(durationMinutes) || 0;
  const canCreate = selectedTopics.length > 0
    && qCount >= 1 && qCount <= 100
    && dCount >= 1 && dCount <= 300
    && Boolean(startLocal);

  const openDatePicker = () => {
    window.setTimeout(() => dateRef.current?.showPicker?.() || dateRef.current?.click(), 80);
  };

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (event) => {
      if (!filterRef.current?.contains(event.target)) setMenuOpen('');
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  return (
    <AppShell
      tone="paper"
      title="İmtahanlar"
      action={isAdmin ? null : (
        <button
          type="button"
          className="td-create"
          disabled={!EXAM_CREATE_OPEN}
          title={EXAM_CREATE_OPEN ? undefined : 'Tezliklə'}
          onClick={() => { if (EXAM_CREATE_OPEN) setShowModal(true); }}
        >
          <Plus size={18} />
          İmtahan yarat
          {!EXAM_CREATE_OPEN ? <span className="td-tag">tezliklə</span> : null}
        </button>
      )}
    >
      {notice && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {notice}
        </div>
      )}

      <section className="td-panel" aria-label="İmtahan siyahısı">
        <div className="td-tabs" role="tablist">
          {STATUS_FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={examFilter === item.id}
              onClick={() => setExamFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="td-filters" ref={filterRef}>
          {isAdmin ? (
            <div className="td-sel">
              <button type="button" className="td-sel-btn" aria-expanded={menuOpen === 'month'} onClick={() => setMenuOpen((open) => (open === 'month' ? '' : 'month'))}>
                <CalendarDays size={18} />
                <em>{monthLabel}</em>
                <ChevronDown size={16} />
              </button>
              {menuOpen === 'month' ? (
                <ul className="td-menu">
                  <li>
                    <button type="button" className={monthFilter === 'all' ? 'on' : ''} onClick={() => { setMonthFilter('all'); setMenuOpen(''); }}>Bütün aylar</button>
                  </li>
                  {monthKeys.map((key) => (
                    <li key={key}>
                      <button type="button" className={monthFilter === key ? 'on' : ''} onClick={() => { setMonthFilter(key); setMenuOpen(''); }}>{republicMonthLabel(key)}</button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <>
              <div className="td-sel">
                <button type="button" className="td-sel-btn" aria-expanded={menuOpen === 'day'} onClick={() => setMenuOpen((open) => (open === 'day' ? '' : 'day'))}>
                  <CalendarDays size={18} />
                  <em>{dateLabel}</em>
                  <ChevronDown size={16} />
                </button>
                {menuOpen === 'day' ? (
                  <ul className="td-menu">
                    {[
                      ['all', 'Bütün günlər'],
                      ['today', 'Bu gün'],
                      ['yesterday', 'Dünən'],
                    ].map(([value, label]) => (
                      <li key={value}>
                        <button type="button" className={dateMode === value && !pickDate ? 'on' : ''} onClick={() => { setDay(value); setMenuOpen(''); }}>{label}</button>
                      </li>
                    ))}
                    <li>
                      <button
                        type="button"
                        className={pickDate ? 'on' : ''}
                        onClick={() => {
                          setMenuOpen('');
                          openDatePicker();
                        }}
                      >
                        {pickDate ? shortDay(pickDate) : 'Tarix seç'}
                      </button>
                    </li>
                  </ul>
                ) : null}
              </div>
              <input
                ref={dateRef}
                type="date"
                value={pickDate}
                onChange={(event) => {
                  const value = event.target.value;
                  setPickDate(value);
                  setDateMode(value ? 'pick' : 'all');
                }}
                aria-hidden
                tabIndex={-1}
                className="sr-only"
              />
              {fenNames.length ? (
                <div className="td-sel">
                  <button type="button" className="td-sel-btn" aria-expanded={menuOpen === 'fen'} onClick={() => setMenuOpen((open) => (open === 'fen' ? '' : 'fen'))}>
                    <BookOpen size={18} />
                    <em>{fenLabel}</em>
                    <ChevronDown size={16} />
                  </button>
                  {menuOpen === 'fen' ? (
                    <ul className="td-menu">
                      <li>
                        <button type="button" className={fen === 'all' ? 'on' : ''} onClick={() => { setFen('all'); setMenuOpen(''); }}>Bütün fənlər</button>
                      </li>
                      {fenNames.map((name) => (
                        <li key={name}>
                          <button type="button" className={fen === name ? 'on' : ''} onClick={() => { setFen(name); setMenuOpen(''); }}>{name}</button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </div>
        <div className="td-count">
          <span>{loading ? '…' : `${visibleExams.length} imtahan`}</span>
          {filteredOn ? (
            <button type="button" onClick={clearFilters}>Təmizlə</button>
          ) : null}
        </div>
        {loading ? (
          <div className="td-list">
            <Skeleton className="h-16 rounded-[20px]" />
            <Skeleton className="h-16 rounded-[20px]" />
          </div>
        ) : exams.length === 0 ? (
          <div className="td-empty">
            <div className="ring"><BookOpen size={32} /></div>
            <h3>Hələ imtahan yoxdur</h3>
            <p>{isAdmin ? 'Respublika sınaqları burada görünəcək.' : 'İmtahan yarat düyməsi ilə ilk imtahanı əlavə edin.'}</p>
            {isAdmin ? null : (
              <button type="button" className="td-create" onClick={() => setShowModal(true)}>
                <Plus size={18} /> İmtahan yarat
              </button>
            )}
          </div>
        ) : visibleExams.length === 0 ? (
          <div className="td-empty">
            <div className="ring"><BookOpen size={32} /></div>
            <h3>Uyğun imtahan yoxdur</h3>
            <p>{isAdmin ? 'Başqa ay seçin.' : 'Başqa gün və ya fənn seçin.'}</p>
          </div>
        ) : (
          <div className="td-list">
            {visibleExams.map((exam) => (
              <ExamRow
                key={exam.id}
                paper
                exam={exam}
                onOpen={() =>
                  exam.source === 'republic'
                    ? navigate(`/admin/exams/${exam.id}`)
                    : navigate(examCanEdit(exam) ? `/teacher/exams/${exam.id}` : `/teacher/exams/${exam.id}/stats`)
                }
                onStats={() => navigate(exam.source === 'republic' ? `/admin/exams/${exam.id}` : `/teacher/exams/${exam.id}/stats`)}
                onDelete={exam.source === 'republic' ? undefined : handleDelete}
                onShare={exam.source === 'republic' ? undefined : handleShare}
                onToggleRanking={exam.source === 'republic' ? undefined : handleToggleRanking}
              />
            ))}
          </div>
        )}
      </section>

      {showModal ? (
        <div className="nx-scrim" onClick={closeModal}>
          <form
            className="nx"
            noValidate
            onClick={(event) => event.stopPropagation()}
            onSubmit={handleCreateExam}
          >
            <div className="nx-h"><h2>Yeni imtahan yarat</h2></div>
            <div className="nx-b">
              <div className="nx-info">
                <Info size={22} />
                <span>Tək mövzulu sınağı hamı ilə açıq paylaşmaq olar. Bir neçə mövzu seçiləndə yalnız öz tələbələriniz görür.</span>
              </div>

              <div className={`nx-drop${topicsOpen ? ' open' : ''}`} ref={topicBoxRef}>
                <span className="lb">Mövzular</span>
                <button
                  type="button"
                  className="nx-drop-btn"
                  aria-expanded={topicsOpen}
                  onClick={() => setTopicsOpen((open) => !open)}
                >
                  <span>{topicSummary.length ? topicSummary.join(', ') : 'Mövzu seçin'}</span>
                  <ChevronDown size={18} />
                </button>
                <p className="nx-hint">Bütün bölmələr. Birdən çox işarələnsə paylaşım yalnız öz tələbələrə qalır.</p>
                {topicsOpen ? <div className="nx-secs">
                  {MATH_CALENDAR.intervals.map((interval) => (
                    <section key={interval.start}>
                      <p className="nx-sec">{formatIntervalRange(interval)}</p>
                      {(interval.topics || []).map((name) => {
                        const key = topicKey(interval.start, name);
                        const on = selectedTopics.includes(key);
                        return (
                          <label key={key} className={`nx-chk${on ? ' on' : ''}`}>
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() => {
                                setSelectedTopics((prev) => (
                                  prev.includes(key) ? prev.filter((row) => row !== key) : [...prev, key]
                                ));
                              }}
                            />
                            <span className="box"><Check size={16} strokeWidth={3} /></span>
                            <span>{name}</span>
                          </label>
                        );
                      })}
                    </section>
                  ))}
                </div> : null}
              </div>

              <div>
                <label htmlFor="nx-note">Əlavə qeyd <small>(istəyə bağlı)</small></label>
                <textarea
                  id="nx-note"
                  value={description}
                  placeholder="Tələbələr üçün qısa qeyd"
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>

              <div>
                <span className="lb">Kimlər görə bilər</span>
                <div className="nx-seg" role="radiogroup">
                  <label>
                    <input type="radio" name="aud" checked={visibility !== 'public' || mixedNow} onChange={() => setVisibility('private')} />
                    <span>Öz tələbələr</span>
                  </label>
                  <label>
                    <input type="radio" name="aud" checked={visibility === 'public' && !mixedNow} disabled={mixedNow} onChange={() => setVisibility('public')} />
                    <span>Hamı</span>
                  </label>
                </div>
                {mixedNow ? <p className="nx-hint bad">Bir neçə mövzu seçilib — yalnız öz tələbələriniz görə bilər.</p> : null}
              </div>

              <div>
                <span className="lb">Sıralama</span>
                <div className="nx-seg" role="radiogroup">
                  <label>
                    <input type="radio" name="rank" checked={rankingEnabled} onChange={() => setRankingEnabled(true)} />
                    <span>Sıralama açıq</span>
                  </label>
                  <label>
                    <input type="radio" name="rank" checked={!rankingEnabled} onChange={() => setRankingEnabled(false)} />
                    <span>Sıralama bağlı</span>
                  </label>
                </div>
              </div>

              <div>
                <span className="lb">Fənn</span>
                <p className="nx-fen">{OPEN_SYLLABUS_SUBJECT}</p>
              </div>

              <div>
                <label htmlFor="nx-start">Başlama tarixi və saatı</label>
                <input id="nx-start" type="datetime-local" value={startLocal} onChange={(event) => setStartLocal(event.target.value)} required />
                {startHint ? <p className="nx-hint">{startHint}</p> : null}
              </div>

              <div className="nx-two">
                <div>
                  <label htmlFor="nx-q">Sual sayı</label>
                  <input
                    id="nx-q"
                    type="number"
                    min="1"
                    max="100"
                    inputMode="numeric"
                    value={questionCount}
                    onChange={(event) => {
                      const next = event.target.value;
                      setQuestionCount(next);
                      if (!durationManual) setDurationMinutes(durationMinutesForQuestionCount(next));
                    }}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="nx-m">Müddət (dəqiqə)</label>
                  <input
                    id="nx-m"
                    type="number"
                    min="1"
                    max="300"
                    inputMode="numeric"
                    value={durationMinutes}
                    onChange={(event) => {
                      setDurationManual(true);
                      setDurationMinutes(event.target.value);
                    }}
                    required
                  />
                </div>
              </div>
              <p className="nx-hint">
                {durationHint(questionCount)}
                {durationManual ? (
                  <>
                    {' · əl ilə seçilib '}
                    <button
                      type="button"
                      className="nx-link"
                      onClick={() => {
                        setDurationManual(false);
                        setDurationMinutes(durationMinutesForQuestionCount(questionCount));
                      }}
                    >
                      Avtomatik et
                    </button>
                  </>
                ) : ' · avtomatik'}
              </p>
              <p className="nx-note">“Yarat” düyməsinə basmadan səhifədən çıxsanız imtahan qaralama kimi saxlanılacaq. Gələcək tarix seçsəniz imtahan planlanmış olacaq.</p>
              {error ? <p className="nx-hint bad">{typeof error === 'string' ? error : ''}</p> : null}
            </div>
            <div className="nx-f">
              <button type="button" className="b-no" onClick={closeModal}>Bağla</button>
              <button type="submit" className="b-go" disabled={!canCreate || submitting}>
                {submitting ? 'Yaradılır...' : 'İmtahanı yarat'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </AppShell>
  );
}
