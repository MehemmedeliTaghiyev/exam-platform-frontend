import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import AppShell from '../components/AppShell';
import { attachQuestionsToExam, createExam, createSubject, fetchExam, fetchExams, fetchQuestions, fetchSubjects, paperQuestionsOf, updateExam } from '../lib/examApi';
import { practiceTeacherExams } from '../lib/practice';
import { errorMessage, isClientGeneratedExamId, resolveExamStatus } from '../lib/utils';
import { localDb } from '../lib/localDb';
import { canUseStorageSelection } from '../lib/storageAccess';
import { Check, ChevronDown, Download, Eye, Minus, Plus, X } from 'lucide-react';
import { PREFERENCE_OPTIONS, defaultPreferences, driveDownloadUrl, driveViewUrl, gradeLabel, kindsForGrade, packLatexSource, teacherSubjectOf } from '../lib/storageCatalog';
import { loadQuizCatalog } from '../lib/quizPipeline';
import { compileLatexPdf, saveAndOpenPdf } from '../lib/latexPdf';
import { buildExamPaperPdf } from '../lib/examPaperPdf';
import { buildExamTemplateDocx } from '../lib/examTemplateDocx';
import { showPdfBlobOverlay } from '../lib/pdfOverlay';
import { canShareExamPublic, isMixedExamKind, resolvedShareVisibility, withMixedMark } from '../lib/syllabus';
import {
  requestStorageExam,
  tokenCostForStorageOrder,
  useTeacherTokens,
  WEEKLY_TOKENS,
} from '../lib/tokens';
import {
  calendarTopicSuggestions,
  questionsPerPaper,
  teacherOrderedPacks,
} from '../lib/teacherBankOrder';
import { BLOK_MIX, BURAXILIS_MIX, SINAQ_LEVEL_MIX } from '../lib/paperMix';

const prefKey = (id) => `exampulse_storage_pref_${id || 'me'}`;
const sharedKey = (id) => `exampulse_storage_shared_${id || 'me'}`;

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function resolveTeacherSubject(user) {
  return teacherSubjectOf(user) || localDb.getTeacherSubject(user?.id, user?.email) || 'Riyaziyyat';
}


async function subjectForShare(name) {
  const want = String(name || 'Riyaziyyat').trim().toLocaleLowerCase('az');
  const match = (rows) => rows.find((row) => String(row.name || '').trim().toLocaleLowerCase('az') === want)
    || rows.find((row) => /riyaz/i.test(String(row.name || '')));
  const listed = await fetchSubjects().catch(() => []);
  let subject = match(listed);
  if (!subject?.id) {
    const created = await createSubject(name || 'Riyaziyyat');
    const again = await fetchSubjects().catch(() => []);
    subject = match(again) || (again.some((row) => String(row.id) === String(created?.id)) ? created : null);
  }
  const id = Number(subject?.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error('Fənn serverdə tapılmadı. Paylaşım dayandırıldı.');
  }
  return { id, name: subject.name || name || 'Riyaziyyat' };
}

export default function TeacherStorage() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const subject = resolveTeacherSubject(user);
  const [prefs, setPrefs] = useState(() => ({
    ...defaultPreferences(),
    ...readJson(prefKey(user?.id), {}),
    subject,
  }));
  const [shared, setShared] = useState(() => readJson(sharedKey(user?.id), {}));
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [standardCount, setStandardCount] = useState(1);
  const [pickedTopics, setPickedTopics] = useState([]);
  const [topicDraft, setTopicDraft] = useState('');
  const language = 'az'; // hələlik yalnız Azərbaycan
  const [orderedPacks, setOrderedPacks] = useState([]);
  const [sending, setSending] = useState(false);
  const [downloadId, setDownloadId] = useState('');
  const [toast, setToast] = useState('');
  const [sharePick, setSharePick] = useState(null);
  const [catalog, setCatalog] = useState({ packs: [], weekly: [], connected: false });
  const [arrivedFilter, setArrivedFilter] = useState('all'); // all | today | week | month
  const tokens = useTeacherTokens(user);
  const unlocked = canUseStorageSelection(user);
  const allowedKinds = useMemo(() => kindsForGrade(prefs.grade), [prefs.grade]);

  const packArrivedAt = (pack) => {
    const raw = pack?.at || pack?.createdAt || pack?.CreatedAt || pack?.arrivedAt;
    const date = raw ? new Date(raw) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
  };

  const packInArrivedFilter = (pack) => {
    if (arrivedFilter === 'all') return true;
    const date = packArrivedAt(pack);
    if (!date) return arrivedFilter === 'all';
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (arrivedFilter === 'today') return date >= startToday;
    if (arrivedFilter === 'week') {
      const weekAgo = new Date(startToday);
      weekAgo.setDate(weekAgo.getDate() - 7);
      return date >= weekAgo;
    }
    if (arrivedFilter === 'month') {
      const monthAgo = new Date(startToday);
      monthAgo.setDate(monthAgo.getDate() - 30);
      return date >= monthAgo;
    }
    return true;
  };

  const formatArrived = (pack) => {
    const date = packArrivedAt(pack);
    if (!date) return '';
    return date.toLocaleString('az-AZ', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const packs = useMemo(() => {
    // Yalnız real sifarişlər + canlı kataloq (əlaqə varsa). Yalançı placeholder pack yoxdur.
    const liveCatalog = catalog.connected ? (catalog.packs || []) : [];
    const mine = (orderedPacks || []).filter((pack) => {
      if (subject && pack.subject && pack.subject !== subject) return false;
      if (prefs.grade && pack.grade && String(pack.grade) !== String(prefs.grade)) return false;
      if (prefs.kind && pack.kind && pack.kind !== prefs.kind) return false;
      return true;
    });
    const seen = new Set(mine.map((p) => String(p.id)));
    return [...mine, ...liveCatalog.filter((p) => !seen.has(String(p.id)))]
      .filter(packInArrivedFilter)
      .sort((a, b) => {
        const ta = packArrivedAt(a)?.getTime() || 0;
        const tb = packArrivedAt(b)?.getTime() || 0;
        return tb - ta;
      });
  }, [prefs, subject, catalog.packs, catalog.connected, orderedPacks, arrivedFilter]);
  const requestCost = tokenCostForStorageOrder(prefs.kind, {}, standardCount);
  const availableJetons = tokens.unlimited
    ? (user?.practice ? WEEKLY_TOKENS : Number.POSITIVE_INFINITY)
    : Number(tokens.balance || 0);
  const overBudget = Number.isFinite(availableJetons) && requestCost > availableJetons;
  // Yalançı həftəlik «pipeline» kartları göstərilmir — yalnız real weekly.
  const quizzes = catalog.connected ? (catalog.weekly || []) : [];

  useEffect(() => {
    loadQuizCatalog().then(setCatalog).catch(() => {});
  }, []);

  useEffect(() => {
    setOrderedPacks(teacherOrderedPacks(user?.id));
  }, [user?.id]);

  useEffect(() => {
    if (!user?.practice) return undefined;
    const extras = practiceTeacherExams()
      .filter((exam) => resolveExamStatus(exam) !== 'Draft')
      .map((exam) => ({
        id: `order-${exam.id}`,
        examId: exam.id,
        title: exam.title,
        subject: exam.subjectName || subject || 'Riyaziyyat',
        grade: String(prefs.grade || '11'),
        kind: exam.kind || (isMixedExamKind(exam.kind) ? 'Blok' : 'Sınaq'),
        durationMinutes: exam.durationMinutes || 50,
        totalQuestions: exam.totalQuestions || 25,
        at: exam.createdAt || exam.startTime,
        questions: [],
        fromLive: false,
      }));
    setOrderedPacks((prev) => {
      const have = new Set(prev.map((pack) => String(pack.examId || '')).filter(Boolean));
      const add = extras.filter((pack) => !have.has(String(pack.examId)));
      return add.length ? [...prev, ...add] : prev;
    });
    setShared((prev) => {
      const next = { ...prev };
      practiceTeacherExams().forEach((exam) => {
        if (resolveExamStatus(exam) === 'Draft') return;
        const key = `order-${exam.id}`;
        if (next[key]?.examId) return;
        next[key] = {
          examId: exam.id,
          visibility: exam.visibility === 'public' ? 'public' : 'private',
          at: exam.startTime || new Date().toISOString(),
        };
      });
      return next;
    });
    return undefined;
  }, [user?.id, user?.practice, subject, prefs.grade]);

  useEffect(() => {
    if (!user?.id || user.practice) return undefined;
    let cancelled = false;
    fetchExams()
      .then((exams) => {
        if (cancelled) return;
        const local = teacherOrderedPacks(user.id);
        const seen = new Set(local.map((pack) => String(pack.examId || '')).filter(Boolean));
        const extras = (exams || [])
          .filter((exam) => {
            const id = exam?.id ?? exam?.Id;
            if (id == null || seen.has(String(id))) return false;
            const kind = String(exam.kind || exam.Kind || '');
            const desc = String(exam.description || exam.Description || '');
            return kind === 'teacher' || /\[\[STORAGE:/i.test(desc);
          })
          .map((exam) => ({
            id: `order-${exam.id ?? exam.Id}`,
            examId: exam.id ?? exam.Id,
            title: exam.title || exam.Title || 'Sınaq',
            subject: exam.subjectName || exam.SubjectName || subject || 'Riyaziyyat',
            grade: String(exam.grade || exam.Grade || prefs.grade || '11'),
            kind: 'Sınaq',
            durationMinutes: exam.durationMinutes || exam.DurationMinutes || 50,
            totalQuestions: exam.totalQuestions || exam.TotalQuestions || 25,
            at: exam.createdAt || exam.CreatedAt || exam.startTime || exam.StartTime,
            questions: [],
            fromLive: true,
          }));
        if (!extras.length) return;
        setOrderedPacks((prev) => {
          const have = new Set(prev.map((pack) => String(pack.examId || '')).filter(Boolean));
          const add = extras.filter((pack) => !have.has(String(pack.examId)));
          return add.length ? [...prev, ...add] : prev;
        });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [user?.id, user?.practice, subject, prefs.grade]);

  useEffect(() => {
    if (!subject) return;
    setPrefs((prev) => (prev.subject === subject ? prev : { ...prev, subject }));
  }, [subject]);

  useEffect(() => {
    if (allowedKinds.includes(prefs.kind)) return;
    setPrefs((prev) => ({ ...prev, kind: allowedKinds[0] }));
  }, [allowedKinds, prefs.kind]);

  useEffect(() => {
    localStorage.setItem(prefKey(user?.id), JSON.stringify({ ...prefs, subject }));
  }, [prefs, subject, user?.id]);

  useEffect(() => {
    document.documentElement.classList.toggle('jeton-over', overBudget);
    return () => document.documentElement.classList.remove('jeton-over');
  }, [overBudget]);

  useEffect(() => {
    if (!toast) return undefined;
    const id = window.setTimeout(() => setToast(''), 2400);
    return () => window.clearTimeout(id);
  }, [toast]);

  const setPref = (key, value) => setPrefs((prev) => ({ ...prev, [key]: value }));

  const remember = (next) => {
    setShared(next);
    localStorage.setItem(sharedKey(user?.id), JSON.stringify(next));
  };

  const packShareExam = (pack) => ({
    title: pack.title,
    description: pack.title,
    kind: pack.kind,
    subjectName: pack.subject,
  });

  const packIsMixed = (pack) => isMixedExamKind(pack.kind) || !canShareExamPublic(packShareExam(pack));

  const share = async (pack, visibility, durationMinutes) => {
    if (!unlocked || busyId) return;
    const mixed = packIsMixed(pack);
    const vis = resolvedShareVisibility(packShareExam(pack), visibility);
    if (visibility === 'public' && vis !== 'public') {
      setError('Qarışıq / çox mövzulu sınaq yalnız öz tələbələrinizlə paylaşılır.');
      return;
    }
    setBusyId(pack.id);
    setError('');
    try {
      const qs = await resolvePackQuestions(pack);
      const topic = (Array.isArray(pack.topics) ? pack.topics.join(', ') : String(pack.topics || pack.title || '')).trim();
      const description = withMixedMark(`${topic}\n[[STORAGE:${pack.id}]]`, mixed);
      const minutes = Math.max(1, Number(durationMinutes) || Number(pack.durationMinutes) || 50);
      const start = new Date();
      const end = new Date(start.getTime() + minutes * 60 * 1000);
      const subjectRow = await subjectForShare(pack.subject);
      const payload = {
        title: pack.title,
        description,
        totalQuestions: pack.totalQuestions || qs.length || 25,
        durationMinutes: minutes,
        teacherId: user?.id,
        subjectId: subjectRow.id,
        subjectName: subjectRow.name,
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        visibility: vis,
        isPublic: vis === 'public',
        isDraft: false,
        status: 'Live',
        kind: pack.kind || 'teacher',
        rankingEnabled: true,
      };
      const reuseId = pack.examId && !isClientGeneratedExamId(pack.examId) ? pack.examId : '';
      let exam = null;
      if (reuseId) {
        await updateExam(reuseId, payload);
        exam = (await fetchExam(reuseId).catch(() => null)) || { id: reuseId, ...payload };
      } else {
        exam = await createExam(payload);
      }
      const examId = exam?.id ?? exam?.Id;
      if (!examId || (!user?.practice && (exam.source === 'local' || isClientGeneratedExamId(examId)))) {
        const err = new Error('İmtahan serverdə yaradılmadı. Yenidən daxil olub cəhd edin.');
        err.code = 'EXAM_CREATE';
        throw err;
      }
      const paper = await attachQuestionsToExam(examId, qs);
      if (vis === 'public' && !user?.practice && !paperQuestionsOf(paper).length) {
        throw new Error(`Suallar yazılmadı. GET /Questions/exam/${examId} boş qayıtdı; POST /Questions/exam/${examId} və ya POST /Exams/${examId}/from-bank.`);
      }
      remember({
        ...shared,
        [pack.id]: { examId, visibility: vis, at: new Date().toISOString() },
      });
      setToast(vis === 'public' ? 'Açıq paylaşıldı. İmtahanlar bölməsinə düşdü.' : 'Şagirdlərinizlə paylaşıldı. İmtahanlar bölməsinə düşdü.');
      navigate('/teacher');
    } catch (err) {
      setError(errorMessage(err, 'Paylaşılmadı.'));
    } finally {
      setBusyId('');
    }
  };

  const keep = (pack) => {
    if (!unlocked) return;
    remember({
      ...shared,
      [pack.id]: { examId: '', visibility: 'held', at: new Date().toISOString() },
    });
  };

  const paperOpts = (pack) => ({
    preferFigures: true,
    includeAnswerKey: false,
    meta: [pack.subject, pack.grade, pack.kind].filter(Boolean).join(' · ').slice(0, 60),
  });

  const packFilename = (pack, fallback = 'material') => (
    `${String(pack?.title || fallback).replace(/[^\w.\-əöüğçşıİƏÖÜĞÇŞ ]+/gi, '') || fallback}.pdf`
  );

  const docxName = (pack, fallback = 'sinaq') => (
    `${String(pack?.title || fallback).replace(/[^\w.\-əöüğçşıİƏÖÜĞÇŞ ]+/gi, '') || fallback}.docx`
  );

  const docxForQuestions = (questions, pack) => buildExamTemplateDocx(questions, {
    subject: pack?.subject || 'Riyaziyyat',
    grade: pack?.grade || '',
    variant: '1',
    sinaq: '1',
  });

  const packQuestions = (pack) => {
    const embedded = pack?.questions || pack?.paper?.questions || [];
    if (Array.isArray(embedded) && embedded.length) return embedded;
    if (pack?.examId) {
      const local = localDb.getQuestions(pack.examId) || [];
      if (local.length) return local;
    }
    return [];
  };

  const resolvePackQuestions = async (pack) => {
    const cached = packQuestions(pack);
    if (cached.length) return cached;
    if (pack?.examId) {
      const qs = await fetchQuestions(pack.examId).catch(() => []);
      if (qs?.length) return qs;
    }
    return [];
  };

  const pdfForPack = async (pack) => {
    const qs = await resolvePackQuestions(pack);
    if (qs.length) {
      return buildExamPaperPdf(qs, pack.title || 'Sınaq', paperOpts(pack));
    }
    const { blob } = await compileLatexPdf(packLatexSource(pack), { title: pack.title });
    return blob;
  };

  const openPdf = async (pack) => {
    if (!unlocked) return;
    const title = pack.title || 'Sınaq';
    try {
      const qs = await resolvePackQuestions(pack);
      if (qs.length) {
        const blob = await docxForQuestions(qs, pack);
        await saveAndOpenPdf(blob, docxName(pack, 'sınaq'));
        return;
      }
      const blob = await pdfForPack(pack);
      await saveAndOpenPdf(blob, packFilename(pack, 'sınaq'));
      showPdfBlobOverlay(blob, packFilename(pack, 'sınaq'), { title });
    } catch (err) {
      const url = driveViewUrl(pack.driveFileId || pack.pdfUrl);
      if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }
      setError(errorMessage(err, 'PDF açıla bilmədi.'));
    }
  };

  const downloadPack = async (pack) => {
    if (!unlocked || downloadId) return;
    setDownloadId(pack.id);
    setError('');
    try {
      const qs = await resolvePackQuestions(pack);
      if (qs.length) {
        const blob = await docxForQuestions(qs, pack);
        await saveAndOpenPdf(blob, docxName(pack));
        return;
      }
      const filename = packFilename(pack);
      const blob = await pdfForPack(pack);
      await saveAndOpenPdf(blob, filename);
      showPdfBlobOverlay(blob, filename, { title: pack.title || filename });
    } catch (err) {
      const driveUrl = driveDownloadUrl(pack.driveFileId || pack.pdfUrl);
      if (driveUrl && (pack.driveFileId || /^https?:/i.test(String(pack.pdfUrl || '')))) {
        window.open(driveUrl, '_blank', 'noopener,noreferrer');
        return;
      }
      setError(errorMessage(err, 'PDF yüklənmədi.'));
    } finally {
      setDownloadId('');
    }
  };

  const sendRequest = async (topicText) => {
    if (!unlocked || sending) return;
    if (overBudget) {
      setError(`Qəpik çatmır. Bu tələb ${requestCost} qəpikdir, sizdə ${availableJetons} qəpik var.`);
      return;
    }
    setSending(true);
    setError('');
    try {
      const row = await requestStorageExam(user, {}, {
        language,
        subject,
        grade: prefs.grade,
        kind: prefs.kind,
        topics: topicText,
        standardCount,
      });
      setOrderedPacks(teacherOrderedPacks(user?.id));
      setPickedTopics([]);
      setTopicDraft('');
      try {
        const papers = row?.results?.length ? row.results : [row];
        for (let i = 0; i < papers.length; i += 1) {
          const paper = papers[i];
          const questions = paper?.paper?.questions || paper?.questions || [];
          if (i !== 0) continue;
          if (questions.length) {
            const blob = await docxForQuestions(questions, paper);
            await saveAndOpenPdf(blob, docxName(paper, 'quiz'));
            continue;
          }
          if (paper?.pdfBlob instanceof Blob) {
            await saveAndOpenPdf(paper.pdfBlob, packFilename(paper, 'quiz'));
          }
        }
        const n = row?.paperCount || papers.length;
        const per = row?.questionsPerPaper || questionsPerPaper(prefs.kind);
        if (n > 1) {
          setError(`${n} quiz hazırdır (hər biri ${per} sual). İlk sınaq açıldı, qalanı Anbardan yükləyin.`);
        }
        setToast('Sorğu göndərildi. Hazır olanda Bildirişlər bölməsində görünəcək.');
      } catch {
        setError('Sınaq Anbara düşdü, amma fayl indilik açıla bilmədi — «Yüklə» ilə yenidən cəhd edin.');
      }
    } catch (err) {
      if (err?.code === 'JETON_YOX') {
        setError(`Həftəlik ${WEEKLY_TOKENS} qəpik bitib. Bu tələb ${requestCost} qəpik istəyir.`);
      } else if (err?.code === 'SUAL_YOX') {
        setError('Ən azı 1 quiz seçin.');
      } else if (err?.code === 'MOVZU_YOX') {
        setError('Sınaq üçün ən azı bir mövzu yazın (məs. Üçbucaqlar).');
      } else if (err?.code === 'BANK_EMPTY' || err?.code === 'BANK_BAD_REQUEST' || err?.code === 'BANK_SHORT') {
        setError(err.message || 'Bankdan sual gəlmədi. Mövzunu dəyişin.');
      } else {
        setError(errorMessage(err, 'Quiz tələb edilmədi.'));
      }
    } finally {
      setSending(false);
    }
  };

  const quizCount = Math.max(1, Number(standardCount) || 1);
  const perPaper = questionsPerPaper(prefs.kind);
  const kindMixHint = (() => {
    const raw = String(prefs.kind || '');
    if (/blok/i.test(raw)) {
      return `Blok daxili bölgü: ~${BLOK_MIX.asan} asan · ${BLOK_MIX.orta} orta · ${BLOK_MIX.çətin} çətin (cəm 30).`;
    }
    if (/burax/i.test(raw)) {
      return `Buraxılış daxili bölgü: ~${BURAXILIS_MIX.asan} asan · ${BURAXILIS_MIX.orta} orta · ${BURAXILIS_MIX.çətin} çətin (cəm 25).`;
    }
    const m = SINAQ_LEVEL_MIX.orta;
    return `Sınaq daxili bölgü: ~${m.asan} asan · ${m.orta} orta · ${m.çətin} çətin (cəm 25).`;
  })();
  const weeklyPacks = useMemo(
    () => quizzes.map((quiz, index) => ({
      id: `weekly-${quiz.id || index + 1}`,
      title: quiz.title || `Həftəlik sınaq ${index + 1}`,
      subject: subject || 'Riyaziyyat',
      grade: prefs.grade || '11',
      kind: 'Sınaq',
      durationMinutes: 90,
      totalQuestions: 25,
      weeklyGift: true,
      week: quiz.week,
      driveFileId: quiz.driveFileId || '',
      pdfUrl: quiz.pdfUrl || '',
    })),
    [quizzes, subject, prefs.grade],
  );

  const submitOrder = (event) => {
    event.preventDefault();
    const extra = topicDraft.trim();
    const next = extra && !pickedTopics.includes(extra) ? [...pickedTopics, extra] : pickedTopics;
    if (!next.length) {
      setError('Mövzu və ya interval seçin');
      setToast('Mövzu və ya interval seçin');
      return;
    }
    setPickedTopics(next);
    setTopicDraft('');
    sendRequest(next.join(';'));
  };

  const shareLevel = (pack) => {
    const state = shared[pack.id];
    const sharedOut = state?.examId;
    const vis = sharedOut ? state.visibility : state?.visibility;
    if (vis === 'public' && sharedOut) return 'public';
    if (vis === 'private' && sharedOut) return 'students';
    return 'private';
  };

  const pickShare = (pack, value) => {
    if (!unlocked || busyId) return;
    if (value === 'private') {
      setSharePick((prev) => (prev?.id === pack.id ? null : prev));
      keep(pack);
      return;
    }
    if (value === 'public' && packIsMixed(pack)) {
      setError('Qarışıq / çox mövzulu sınaq yalnız öz tələbələrinizlə paylaşılır.');
      return;
    }
    setError('');
    setSharePick({ id: pack.id, level: value, duration: String(pack.durationMinutes || 50) });
  };

  const confirmShare = (pack) => {
    if (!sharePick || sharePick.id !== pack.id || busyId) return;
    const minutes = Number(sharePick.duration);
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 300) {
      setError('İmtahanın müddətini dəqiqə ilə yazın. 1 ilə 300 arası.');
      return;
    }
    const level = sharePick.level;
    setSharePick(null);
    share(pack, level === 'public' ? 'public' : 'private', minutes);
  };

  const quizTotal = quizCount * perPaper;
  const readyCards = [...weeklyPacks.filter(packInArrivedFilter), ...packs];

  return (
    <AppShell tone="paper" title="Anbar">
      <div className="an-wrap">
        {!subject ? (
          <section className="an-card">
            <h2>Fənn hələ qeyd olunmayıb</h2>
            <p className="an-lead">Anbar qeydiyyatdakı fənnə görə açılır.</p>
            <Link to="/teacher/cabinet" className="an-btn">Kabinetə keç</Link>
          </section>
        ) : (
          <form className="an-card" onSubmit={submitOrder} noValidate>
            <h2>Quiz tələb et · PDF</h2>
            <p className="an-lead">Sinif, imtahan növü və mövzunu seç. Hazır olan quiz aşağıdakı “Hazır imtahanlar” bölməsində görünəcək.</p>
            <div className="an-grid">
              <div>
                <label className="an-lbl" htmlFor="an-grade">Sinif</label>
                <select id="an-grade" value={prefs.grade} onChange={(e) => setPref('grade', e.target.value)}>
                  {PREFERENCE_OPTIONS.grades.map((grade) => (
                    <option key={grade} value={grade}>{gradeLabel(grade)} sinif</option>

                  ))}
                </select>
              </div>
              <div>
                <label className="an-lbl" htmlFor="an-kind">İmtahan növü</label>
                <select id="an-kind" value={prefs.kind} onChange={(e) => setPref('kind', e.target.value)}>
                  {allowedKinds.map((kind) => (
                    <option key={kind} value={kind}>{kind}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="an-lbl" htmlFor="an-lang">Dil</label>
                <select id="an-lang" value={language} onChange={() => {}}>
                  <option value="az">Azərbaycan</option>
                  <option value="ru" disabled>Rus · tezliklə</option>
                  <option value="en" disabled>İngilis · tezliklə</option>
                </select>
              </div>
            </div>
            <div className="an-qty">
              <div>
                <h3>{prefs.kind} quiz</h3>
                <p>{perPaper} sual</p>
              </div>
              <div className="an-step">
                <button type="button" aria-label="Azalt" disabled={standardCount <= 1} onClick={() => setStandardCount((n) => Math.max(1, Number(n) - 1))}>
                  <Minus size={18} />
                </button>
                <output aria-live="polite">{Math.max(1, Number(standardCount) || 1)}</output>
                <button type="button" className="plus" aria-label="Artır" disabled={standardCount >= 10} onClick={() => setStandardCount((n) => Math.min(10, Number(n) + 1))}>
                  <Plus size={18} />
                </button>
              </div>
            </div>
            <p className="an-note">{kindMixHint}</p>
            <TopicPicker
              picked={pickedTopics}
              draft={topicDraft}
              invalid={Boolean(error) && !pickedTopics.length && !topicDraft.trim()}
              suggestions={calendarTopicSuggestions(prefs.grade)}
              onDraft={setTopicDraft}
              onPicked={setPickedTopics}
            />
            <p className="an-hint">Bir neçə mövzu seçə bilərsiniz. İnterval üçün özünüz yazıb Enter basın.</p>
            <div className="an-submit">
              <div>
                <b>Bu göndəriş · {quizCount} quiz · {quizTotal} sual</b>
                <span>{gradeLabel(prefs.grade)} sinif · {prefs.kind} · Azərbaycan</span>
              </div>
              <button className="an-btn" type="submit" disabled={!unlocked || sending || requestCost <= 0 || overBudget}>
                {sending ? 'Göndərilir...' : 'Quiz tələb et'}
              </button>
            </div>
            {error ? <p className="an-error">{error}</p> : null}
          </form>
        )}

        <section className="an-ready" id="ready" aria-labelledby="an-ready-title">
          <h2 id="an-ready-title">Hazır imtahanlar</h2>
          <p>Sınağı aç, yüklə və paylaşım səviyyəsini seç.</p>
          <div className="an-exams">
            {readyCards.length ? readyCards.map((pack) => {
              const mixed = packIsMixed(pack);

              const arrived = formatArrived(pack);
              const shortTitle = pack.weeklyGift
                ? (pack.title || 'Həftəlik sınaq')
                : (pack.examId || pack.latexSource)
                  ? (pack.title || pack.kind)
                  : `${pack.kind} ${String(pack.id).split('-').pop() || ''}`.trim();
              const level = shareLevel(pack);
              const shownLevel = sharePick?.id === pack.id ? sharePick.level : level;
              return (
                <article key={pack.id} className="an-ex">
                  <div className="an-tags">
                    <span className="an-tag">{pack.kind || 'Sınaq'}</span>
                    <span className="an-tag soft">{gradeLabel(pack.grade)} sinif</span>
                    {pack.weeklyGift ? <span className="an-tag soft">Həftəlik</span> : null}
                    <span className="an-st">Hazır</span>
                  </div>
                  <h3>{shortTitle}</h3>
                  <p className="tp">{pack.topics || pack.subject || 'Riyaziyyat'}</p>
                  <p className="an-meta">
                    {pack.totalQuestions ? <span>{pack.totalQuestions} sual</span> : null}
                    <span>Azərbaycan</span>
                    {arrived ? <span>{arrived}</span> : null}
                  </p>
                  <div className="an-acts">
                    <button type="button" className="an-sm red" disabled={!unlocked || Boolean(downloadId)} onClick={() => openPdf(pack)}>
                      <Eye size={16} /> Sınağı aç
                    </button>
                    <button type="button" className="an-sm" disabled={!unlocked || Boolean(downloadId)} onClick={() => downloadPack(pack)}>
                      <Download size={16} /> {downloadId === pack.id ? 'Yüklənir...' : 'Yüklə'}
                    </button>
                    <select
                      className="an-share"
                      aria-label="Paylaşım"
                      value={shownLevel}
                      disabled={!unlocked || busyId === pack.id}
                      onChange={(e) => pickShare(pack, e.target.value)}
                    >
                      <option value="private">{busyId === pack.id ? '...' : 'Paylaşım: Özəl'}</option>
                      <option value="students">Paylaşım: Şagirdlərlə</option>
                      {mixed ? null : <option value="public">Paylaşım: Açıq</option>}
                    </select>
                    {sharePick?.id === pack.id ? (
                      <>
                        <label className="an-share-mins">
                          Müddət (dəqiqə)
                          <input
                            type="number"
                            min="1"
                            max="300"
                            inputMode="numeric"
                            value={sharePick.duration}
                            onChange={(event) => setSharePick((prev) => (prev ? { ...prev, duration: event.target.value } : prev))}
                          />
                        </label>
                        <button type="button" className="an-share-go" disabled={busyId === pack.id} onClick={() => confirmShare(pack)}>
                          {busyId === pack.id ? 'Paylaşılır...' : 'Paylaş'}
                        </button>
                      </>
                    ) : null}
                  </div>
                </article>
              );
            }) : (
              <div className="an-empty">
                <b>Hələ hazır imtahan yoxdur</b>
                Tələb etdiyiniz quizlər hazır olanda burada görünəcək.
              </div>
            )}
          </div>
        </section>
      </div>
      <div className={`an-toast${toast ? ' show' : ''}`} role="status">{toast}</div>
    </AppShell>
  );
}

function foldTopic(value) {
  return String(value || '').toLocaleLowerCase('az');
}

function TopicPicker({ picked, draft, invalid, suggestions, onDraft, onPicked }) {
  const boxRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const query = foldTopic(draft);
  const options = suggestions.filter((title) => !query || foldTopic(title).includes(query));

  useEffect(() => {
    setActive(0);
  }, [draft, picked]);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => {
      if (event.type === 'keydown') {
        if (event.key === 'Escape') setOpen(false);
        return;
      }
      if (!boxRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  const toggle = (title) => {
    const next = String(title || '').trim();
    if (!next) return;
    onPicked(picked.includes(next) ? picked.filter((item) => item !== next) : [...picked, next]);
    onDraft('');
  };

  const addCustom = (title) => {
    const next = String(title || '').trim();
    if (next && !picked.includes(next)) onPicked([...picked, next]);
    onDraft('');
  };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(index + 1, Math.max(options.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (open && options[active]) toggle(options[active]);
      else addCustom(draft);
    } else if (event.key === 'Backspace' && !draft && picked.length) {
      onPicked(picked.slice(0, -1));
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div>
      <label className="an-lbl" htmlFor="an-topic">Mövzu və ya interval</label>
      <div className={`tp-box${invalid ? ' err' : ''}`} ref={boxRef}>
        <div className="tp-chips">
          {picked.map((title) => (
            <span className="tp-chip" key={title}>
              {title}
              <button type="button" aria-label={`${title} sil`} onClick={() => onPicked(picked.filter((item) => item !== title))}>
                <X size={12} />
              </button>
            </span>
          ))}
          <input
            id="an-topic"
            type="text"
            value={draft}
            placeholder={picked.length ? '' : 'Üçbucaqlar'}
            autoComplete="off"
            onChange={(event) => {
              onDraft(event.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
          />
        </div>
        <button type="button" className="tp-toggle" aria-label="Mövzular" onClick={() => setOpen((value) => !value)}>
          <ChevronDown size={18} />
        </button>
        {open ? (
          <div className="tp-pop" role="listbox" aria-multiselectable="true">
            {picked.length ? <div className="tp-ph">{picked.length} seçilib</div> : null}
            {options.length ? options.map((title, index) => (
              <button
                type="button"
                role="option"
                aria-selected={picked.includes(title)}
                key={title}
                className={index === active ? 'on' : undefined}
                onMouseEnter={() => setActive(index)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => toggle(title)}
              >
                <span className={`tp-ck${picked.includes(title) ? ' on' : ''}`}><Check size={14} /></span>
                <TopicLabel title={title} query={draft.trim()} />
              </button>
            )) : (
              <div className="tp-empty">
                {draft.trim() ? `Heç nə tapılmadı. Enter basaraq «${draft.trim()}» əlavə edin.` : 'Heç nə tapılmadı.'}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function TopicLabel({ title, query }) {
  if (!query) return title;
  const index = foldTopic(title).indexOf(foldTopic(query));
  if (index < 0) return title;
  return (
    <>
      {title.slice(0, index)}
      <mark>{title.slice(index, index + query.length)}</mark>
      {title.slice(index + query.length)}
    </>
  );
}
