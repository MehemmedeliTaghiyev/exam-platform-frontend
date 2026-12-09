import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, CalendarDays, ChevronDown, Plus } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import AppShell from '../components/AppShell';
import ExamRow from '../components/ExamRow';
import { Button, FormError, Input, Modal, Select, Skeleton, Textarea } from '../components/ui';
import { createExam, createSubject, deleteExam, fetchExams, fetchOwnProfile, fetchSubjects, updateExam } from '../lib/examApi';
import { isWeeklyQuiz } from '../lib/examKind';
import { errorMessage, examCanEdit, isExamDraft, isExamLive, normalizeRole, resolveExamStatus } from '../lib/utils';
import { republicAdminExams, republicMonthLabel } from '../lib/republicExam';
import { filterPublicExams, uniqueSubjects } from '../lib/publicExams';
import { driveFileViewUrl, EXAM_CREATE_OPEN, parseDriveFileId } from '../lib/driveLinks';
import { resolvedShareVisibility, withMixedMark } from '../lib/syllabus';
import { durationHint, durationMinutesForQuestionCount } from '../lib/examDuration';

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
  const [mixedTopics, setMixedTopics] = useState(false);
  const [rankingEnabled, setRankingEnabled] = useState(true);
  const [examFilter, setExamFilter] = useState('all');
  const [dateMode, setDateMode] = useState('all');
  const [pickDate, setPickDate] = useState('');
  const [fen, setFen] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const dateRef = useRef(null);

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
    mixedTopics,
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
      if (typeof saved.mixedTopics === 'boolean') setMixedTopics(saved.mixedTopics);
    } catch {
      /* ignore */
    }
  }, [user?.id]);

  useEffect(() => {
    if (!showModal) return undefined;
    const timer = setTimeout(() => {
      localStorage.setItem(draftStorageKey(user?.id), JSON.stringify(formRef.current));
    }, 250);
    return () => clearTimeout(timer);
  }, [showModal, title, description, questionCount, durationMinutes, subjectMode, subjectId, newSubject, startLocal, driveFileLink, visibility, mixedTopics, user?.id]);

  const resetForm = () => {
    setTitle('');
    setDescription('');
    setNewSubject('');
    setStartLocal(toDatetimeLocalValue(new Date()));
    setDriveFileLink('');
    setVisibility('private');
    setMixedTopics(false);
    setRankingEnabled(true);
    setSubjectMode(subjects.length ? 'existing' : 'new');
    localStorage.removeItem(draftStorageKey(user?.id));
  };

  const persistDraftRemote = async () => {
    const form = formRef.current;
    if (skipDraftRef.current) return;
    if (!String(form.title || '').trim()) return;

    let subject = subjects.find((s) => String(s.id) === String(form.subjectId));
    try {
      if (form.subjectMode === 'new') {
        if (!String(form.newSubject || '').trim()) return;
        subject = await createSubject(form.newSubject);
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

      const mixed = Boolean(form.mixedTopics);
      const vis = resolvedShareVisibility(
        { title: form.title, description: withMixedMark(form.description, mixed), kind: 'teacher', subjectName: subject?.name },
        !mixed && form.visibility === 'public',
      );
      const payload = {
        title: form.title,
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
        visibility: vis,
        isPublic: vis === 'public',
        pdfFileUrl: driveFileViewUrl(parseDriveFileId(form.driveFileLink)) || undefined,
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
      let subject = subjects.find((s) => String(s.id) === String(subjectId));
      if (subjectMode === 'new') {
        if (!newSubject.trim()) {
          setError('Yeni fənn adını yazın.');
          setSubmitting(false);
          skipDraftRef.current = false;
          return;
        }
        subject = await createSubject(newSubject);
        setSubjects((prev) => [...prev.filter((s) => s.id !== subject.id), subject]);
      }

      if (subjectMode === 'existing' && !subject) {
        setError('Fənn seçin və ya yeni fənn yaradın.');
        setSubmitting(false);
        skipDraftRef.current = false;
        return;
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

      const vis = resolvedShareVisibility(
        { title, description: withMixedMark(description, mixedTopics), kind: 'teacher', subjectName: subject?.name },
        !mixedTopics && visibility === 'public',
      );
      const payload = {
        title,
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
        visibility: vis,
        isPublic: vis === 'public',
        pdfFileUrl: driveFileViewUrl(parseDriveFileId(driveFileLink)) || undefined,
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

  const openDatePicker = () => {
    window.setTimeout(() => dateRef.current?.showPicker?.() || dateRef.current?.click(), 80);
  };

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
        <div className="td-filters">
          {isAdmin ? (
            <label className="td-sel">
              <select
                aria-label="Ay"
                value={monthFilter}
                onChange={(event) => setMonthFilter(event.target.value)}
              >
                <option value="all">Bütün aylar</option>
                {monthKeys.map((key) => (
                  <option key={key} value={key}>{republicMonthLabel(key)}</option>
                ))}
              </select>
              <span>
                <CalendarDays size={18} />
                <em style={{ fontStyle: 'normal' }}>{monthLabel}</em>
                <ChevronDown size={16} />
              </span>
            </label>
          ) : (
            <>
              <label className="td-sel">
                <select
                  aria-label="Gün"
                  value={dateMode === 'pick' ? 'pick' : dateMode}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value === 'pick') {
                      openDatePicker();
                      return;
                    }
                    setDay(value);
                  }}
                >
                  <option value="all">Bütün günlər</option>
                  <option value="today">Bu gün</option>
                  <option value="yesterday">Dünən</option>
                  <option value="pick">{pickDate ? shortDay(pickDate) : 'Tarix seç'}</option>
                </select>
                <span>
                  <CalendarDays size={18} />
                  <em style={{ fontStyle: 'normal' }}>{dateLabel}</em>
                  <ChevronDown size={16} />
                </span>
              </label>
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
                <label className="td-sel">
                  <select aria-label="Fənn" value={fen} onChange={(event) => setFen(event.target.value)}>
                    <option value="all">Bütün fənlər</option>
                    {fenNames.map((name) => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                  <span>
                    <BookOpen size={18} />
                    <em style={{ fontStyle: 'normal' }}>{fenLabel}</em>
                    <ChevronDown size={16} />
                  </span>
                </label>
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
                onToggleRanking={exam.source === 'republic' ? undefined : handleToggleRanking}
              />
            ))}
          </div>
        )}
      </section>

      <Modal open={showModal} title="Yeni imtahan yarat" onClose={closeModal}>
        <form onSubmit={handleCreateExam} noValidate className="space-y-4">
          <p className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-medium text-gray-900 dark:border-slate-700 dark:bg-slate-800 dark:text-gray-100">
            Tək mövzulu sınağı hamı ilə açıq paylaşmaq olar. Bir neçə mövzu qarışıqdırsa, yalnız öz tələbələriniz görür.
          </p>
          <Input label="İmtahan mövzusu" value={title} onChange={(e) => setTitle(e.target.value)} required />
          <Textarea
            label="Əlavə qeyd (istəyə bağlı)"
            rows={2}
            className="bg-white text-gray-900 placeholder:text-gray-500 dark:bg-slate-900 dark:text-gray-100"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <label className="flex items-start gap-3 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 py-3 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={mixedTopics}
              onChange={(e) => {
                const on = e.target.checked;
                setMixedTopics(on);
                if (on) setVisibility('private');
              }}
            />
            <span>
              <span className="font-bold">Qarışıq / ümumi imtahan</span>
              <span className="mt-0.5 block text-[var(--muted)]">Bir neçə mövzu birlikdədirsə işarələyin. Yalnız öz tələbələrinizə açıq qalır.</span>
            </span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setVisibility('private')}
              className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                visibility === 'private'
                  ? 'border-gray-900 bg-gray-900 text-white'
                  : 'border-gray-300 bg-white text-gray-900 dark:border-slate-600 dark:bg-slate-800 dark:text-gray-100'
              }`}
            >
              Öz tələbələr
            </button>
            <button
              type="button"
              disabled={mixedTopics}
              title={mixedTopics ? 'Qarışıq sınaq yalnız öz tələbələrlə paylaşılır' : undefined}
              onClick={() => setVisibility('public')}
              className={`rounded-xl border px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
                visibility === 'public' && !mixedTopics
                  ? 'border-brand-600 bg-brand-600 text-white'
                  : 'border-gray-300 bg-white text-gray-900 dark:border-slate-600 dark:bg-slate-800 dark:text-gray-100'
              }`}
            >
              Hamı
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setRankingEnabled(true)}
              className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                rankingEnabled
                  ? 'border-emerald-700 bg-emerald-700 text-white'
                  : 'border-gray-300 bg-white text-gray-900 dark:border-slate-600 dark:bg-slate-800 dark:text-gray-100'
              }`}
            >
              Sıralama açıq
            </button>
            <button
              type="button"
              onClick={() => setRankingEnabled(false)}
              className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                !rankingEnabled
                  ? 'border-gray-900 bg-gray-900 text-white'
                  : 'border-gray-300 bg-white text-gray-900 dark:border-slate-600 dark:bg-slate-800 dark:text-gray-100'
              }`}
            >
              Sıralama bağlı
            </button>
          </div>
          <div className="flex gap-2 rounded-xl bg-gray-50 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setSubjectMode('existing')}
              className={`flex-1 rounded-lg py-2 text-sm font-medium transition-all duration-200 ${
                subjectMode === 'existing' ? 'bg-white shadow-sm dark:bg-slate-700' : 'text-gray-500'
              }`}
            >
              Mövcud fənn
            </button>
            <button
              type="button"
              onClick={() => setSubjectMode('new')}
              className={`flex-1 rounded-lg py-2 text-sm font-medium transition-all duration-200 ${
                subjectMode === 'new' ? 'bg-white shadow-sm dark:bg-slate-700' : 'text-gray-500'
              }`}
            >
              Yeni fənn
            </button>
          </div>
          {subjectMode === 'existing' ? (
            <Select label="Fənn" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} required>
              {!subjects.length && <option value="">Fənn tapılmadı</option>}
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          ) : (
            <Input
              label="Yeni fənn adı"
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              placeholder="məs. Kimya"
              required
            />
          )}
          <Input
            label="Başlama tarixi və saatı"
            type="datetime-local"
            value={startLocal}
            onChange={(e) => setStartLocal(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Sual sayı"
              type="number"
              min="1"
              value={questionCount}
              onChange={(e) => {
                const next = e.target.value;
                setQuestionCount(next);
                if (!durationManual) setDurationMinutes(durationMinutesForQuestionCount(next));
              }}
              required
            />
            <Input
              label="Müddət (dəqiqə)"
              type="number"
              min="1"
              value={durationMinutes}
              onChange={(e) => {
                setDurationManual(true);
                setDurationMinutes(e.target.value);
              }}
              required
            />
          </div>
          <p className="text-xs font-semibold text-gray-600 dark:text-gray-300">
            {durationHint(questionCount)}
            {durationManual ? ' · əl ilə dəyişilib' : ' · avtomatik'}
          </p>
          <p className="text-sm text-gray-800 dark:text-gray-200">
            “Yarat” düyməsinə basmadan səhifədən çıxsanız imtahan qaralama kimi saxlanılacaq. Gələcək tarix
            seçsəniz imtahan planlanmış olacaq.
          </p>
          {folderUrl ? (
            <a className="block text-sm font-medium text-brand-700 underline dark:text-brand-300" href={folderUrl} target="_blank" rel="noreferrer">
              Drive qovluğunu açın — PDF-i ora yükləyin
            </a>
          ) : null}
          <Input
            label="Bu imtahanın Drive fayl linki"
            value={driveFileLink}
            onChange={(e) => setDriveFileLink(e.target.value)}
            placeholder="https://drive.google.com/file/d/.../view"
          />
          <FormError message={typeof error === 'string' ? error : ''} />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              onClick={(e) => {
                e.preventDefault();
                closeModal();
              }}
            >
              Bağla
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Yaradılır...' : 'İmtahanı yarat'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
