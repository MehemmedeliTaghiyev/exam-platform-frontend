import { useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { ArrowLeft, BarChart3, ExternalLink, FileDown } from 'lucide-react';
import AppShell from '../components/AppShell';
import { addQuestion, fetchExam, fetchOwnProfile, fetchQuestions, paperQuestionsOf, saveAnswerKey, saveDriveFileMarker, updateExam } from '../lib/examApi';
import { localDb } from '../lib/localDb';
import { errorMessage, examCanEdit, isLetterOption, isOpenChoiceOption, optionLetter } from '../lib/utils';
import { driveFileViewUrl, examDriveFileId, parseDriveFileId } from '../lib/driveLinks';
import { canShareExamPublic, resolvedShareVisibility } from '../lib/syllabus';
import DrivePreview from '../components/DrivePreview';
import { dropTeacherPdf } from '../lib/teacherPdfCache';
import { exportExamToDocx } from '../lib/exportDocx';

const LETTERS = [
  { value: 'A', label: 'A' },
  { value: 'B', label: 'B' },
  { value: 'C', label: 'C' },
  { value: 'D', label: 'D' },
  { value: 'E', label: 'E' },
  { value: 'OPEN', label: 'Açıq' },
];

function isOpenQuestion(question) {
  const type = String(question?.type || '');
  const kind = String(question?.inputKind || '');
  return type === 'OpenEnded' || ['Text', 'Integer', 'Decimal', 'Number'].includes(kind);
}

function letterOf(question) {
  if (isOpenQuestion(question)) return '';
  const correct = (question.options || []).find((o) => o.isCorrect);
  if (correct && isOpenChoiceOption(correct)) return 'OPEN';
  if (correct && isLetterOption(correct)) return optionLetter(correct);
  const idx = (question.options || []).findIndex((o) => o.isCorrect);
  if (idx < 0) return '';
  return LETTERS[idx]?.value || '';
}

export default function QuestionBuilder() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);
  const [exam, setExam] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [driveLink, setDriveLink] = useState('');
  const [folderUrl, setFolderUrl] = useState('');
  const [driveBusy, setDriveBusy] = useState(false);
  const [answerKey, setAnswerKey] = useState({});
  const [openKeys, setOpenKeys] = useState({});
  const [kinds, setKinds] = useState({});
  const [message, setMessage] = useState('');
  const [linked, setLinked] = useState(false);
  const seededRef = useRef('');

  const load = async () => {
    setLoading(true);
    try {
      const [examData, qs, me] = await Promise.all([
        fetchExam(id),
        fetchQuestions(id),
        fetchOwnProfile().catch(() => null),
      ]);
      setExam(examData);
      const fileId = examDriveFileId(examData);
      setDriveLink(fileId ? driveFileViewUrl(fileId) : '');
      setFolderUrl(me?.driveFolderUrl || '');
      setQuestions(qs);
      const nextKey = {};
      const nextOpen = {};
      const nextKinds = {};
      qs.forEach((q) => {
        nextKinds[q.id] = isOpenQuestion(q) ? (q.inputKind || 'Text') : 'Choice';
        nextKey[q.id] = letterOf(q);
        nextOpen[q.id] = q.correctText || '';
      });
      setAnswerKey(nextKey);
      setOpenKeys(nextOpen);
      setKinds(nextKinds);
      setLinked(Boolean(fileId));
    } catch (err) {
      setMessage(errorMessage(err, 'İmtahan açılmadı.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  useEffect(() => {
    seededRef.current = '';
  }, [id]);

  const refuseEdit = () => {
    if (!exam || examCanEdit(exam)) return false;
    setMessage('Bu imtahan yaradılandan 7 gün sonra yenidən redaktə üçün açılır.');
    return true;
  };

  const handleSaveDrive = async (e) => {
    if (refuseEdit()) {
      e?.preventDefault?.();
      return;
    }
    e.preventDefault();
    const fileId = parseDriveFileId(driveLink);
    if (!fileId) {
      setMessage('Google Drive fayl linkini yapışdırın (qovluq yox, konkret PDF).');
      return;
    }
    setDriveBusy(true);
    setMessage('');
    try {
      const pdfFileUrl = driveFileViewUrl(fileId);
      await updateExam(id, {
        subjectId: exam?.subjectId,
        title: exam?.title,
        durationMinutes: exam?.durationMinutes,
        totalQuestions: Number(exam?.totalQuestions) || 1,
        startTime: exam?.startTime,
        endTime: exam?.endTime,
        status: exam?.status || 'Draft',
        isDraft: true,
        description: exam?.description,
        pdfFileUrl,
      });
      await saveDriveFileMarker(id, fileId);
      setDriveLink(pdfFileUrl);
      setLinked(true);
      await load();
      setMessage('PDF bağlandı. Aşağıda hər sualın düzgün cavabını seçin.');
    } catch (err) {
      setMessage(errorMessage(err, 'Drive linki saxlanılmadı.'));
    } finally {
      setDriveBusy(false);
    }
  };

  const paperQuestions = () => questions.filter((q) => !String(q.text || '').includes('__DRIVE__'));

  const seedAnswerSlots = async (count) => {
    const wanted = Math.max(1, Math.min(200, Number(count) || 0));
    const existing = paperQuestions();
    for (let i = existing.length; i < wanted; i += 1) {
      await addQuestion(id, {
        text: `Sual ${i + 1}`,
        points: 1,
        type: 'SingleChoice',
        inputKind: 'Choice',
        options: [
          { optionText: 'A', isCorrect: false },
          { optionText: 'B', isCorrect: false },
          { optionText: 'C', isCorrect: false },
          { optionText: 'D', isCorrect: false },
          { optionText: 'E', isCorrect: false },
          { optionText: 'Açıq', isCorrect: false },
        ],
      });
    }
  };

  useEffect(() => {
    if (loading || !linked || !exam || seededRef.current === String(id)) return undefined;
    const wanted = Math.max(0, Math.min(200, Number(exam.totalQuestions) || 0));
    const have = questions.filter((q) => !String(q.text || '').includes('__DRIVE__')).length;
    if (!wanted || have >= wanted) return undefined;
    let cancel = false;
    seededRef.current = String(id);
    seedAnswerSlots(wanted)
      .then(() => { if (!cancel) return load(); })
      .catch((err) => {
        seededRef.current = '';
        if (!cancel) setMessage(errorMessage(err, 'Cavab yerləri açılmadı.'));
      });
    return () => { cancel = true; };
  }, [loading, linked, id, exam?.totalQuestions, questions.length]);

  const persistKey = async (nextKey, nextOpen = openKeys, nextKinds = kinds) => {
    const answers = questions.map((q) => {
      const kind = nextKinds[q.id] || (isOpenQuestion(q) ? q.inputKind : 'Choice');
      if (kind !== 'Choice') {
        return {
          questionId: q.id,
          type: 'OpenEnded',
          inputKind: kind,
          correctText: nextOpen[q.id] || '',
          correctLetter: '',
        };
      }
      const letter = nextKey[q.id] || 'A';
      return {
        questionId: q.id,
        type: 'SingleChoice',
        inputKind: 'Choice',
        correctLetter: letter,
        correctText: letter === 'OPEN' ? (nextOpen[q.id] || '') : '',
      };
    });
    const list = await saveAnswerKey(id, answers);
    setQuestions(list);
  };

  const handleMarkCorrect = async (question, letter) => {
    if (refuseEdit()) return;
    const nextKey = { ...answerKey, [question.id]: letter };
    const nextKinds = { ...kinds, [question.id]: 'Choice' };
    setAnswerKey(nextKey);
    setKinds(nextKinds);
    try {
      await persistKey(nextKey, openKeys, nextKinds);
    } catch (err) {
      setMessage(errorMessage(err, 'Düzgün variant yazılmadı.'));
    }
  };

  const publishDraft = async (visibility = 'private') => {
    if (refuseEdit()) return;
    if (!exam) return;
    try {
      const vis = resolvedShareVisibility(exam, visibility);
      if (visibility === 'public' && vis !== 'public') {
        setMessage('Qarışıq / çox mövzulu sınaq yalnız öz tələbələrinizlə paylaşılır.');
        return;
      }
      const start = exam.startTime || new Date().toISOString();
      const duration = exam.durationMinutes || 45;
      const end = exam.endTime || new Date(Date.now() + duration * 60 * 1000).toISOString();
      const status = new Date(start).getTime() > Date.now() ? 'Scheduled' : 'Live';
      const paperCount = paperQuestionsOf(questions).length;
      const fileId = examDriveFileId({ ...exam, pdfFileUrl: driveLink || exam.pdfFileUrl });
      if (!paperCount && !fileId) {
        setMessage('Əvvəl PDF linkini əlavə edin, sonra dərc edin.');
        return;
      }
      if (fileId) await saveDriveFileMarker(id, fileId);
      await updateExam(id, {
        subjectId: exam.subjectId,
        title: exam.title,
        durationMinutes: duration,
        totalQuestions: paperCount || exam.totalQuestions || 1,
        startTime: start,
        endTime: end,
        status,
        isDraft: false,
        visibility: vis,
        isPublic: vis === 'public',
        description: exam.description,
        pdfFileUrl: driveFileViewUrl(examDriveFileId({ ...exam, pdfFileUrl: driveLink || exam.pdfFileUrl })),
      });
      if (user?.id) {
        const prev = localDb.getPublicTeachers().find((t) => String(t.id) === String(user.id));
        const subjects = new Set(prev?.subjects || []);
        if (exam.subjectName) subjects.add(exam.subjectName);
        localDb.upsertPublicTeacher({
          id: user.id,
          fullName: user.fullName || user.email,
          position: user.position || 'Digər',
          email: user.email,
          subjects: Array.from(subjects),
        });
      }
      dropTeacherPdf(id);
      setMessage(
        visibility === 'public'
          ? 'İmtahan açıq dərc olundu.'
          : 'İmtahan özəl dərc olundu. Yalnız sizin şagirdləriniz görəcək.',
      );
      await load();
    } catch (err) {
      setMessage(errorMessage(err, 'İmtahan dərc olunmadı.'));
    }
  };

  const slotCount = Math.max(0, Number(exam?.totalQuestions) || 0);
  const answerRows = questions.filter((q) => !String(q.text || '').includes('__DRIVE__'));
  const fileReady = linked && Boolean(examDriveFileId({ ...exam, pdfFileUrl: driveLink }));
  const driveHref = folderUrl || 'https://drive.google.com/drive/my-drive';

  return (
    <AppShell tone="paper" title="İmtahan vərəqi">
      <div className="iv">
        <div className="st-bar">
          <div className="st-title">
            <button type="button" className="st-back" onClick={() => navigate('/teacher')}>
              <ArrowLeft size={18} /> Geri
            </button>
            <div>
              <h2>{exam?.title || 'İmtahan vərəqi'}</h2>
              <p>{[exam?.subjectName || 'Riyaziyyat', slotCount ? `${slotCount} sual` : ''].filter(Boolean).join(' · ')}</p>
            </div>
          </div>
          <div className="st-actions">
            <button type="button" className="ns-sm" onClick={() => publishDraft('private')}>Özəl dərc</button>
            <button
              type="button"
              className="ns-sm red"
              disabled={exam && !canShareExamPublic(exam)}
              title={exam && !canShareExamPublic(exam) ? 'Qarışıq sınaq yalnız öz tələbələrlə' : undefined}
              onClick={() => publishDraft('public')}
            >
              Açıq dərc
            </button>
            <button type="button" className="ns-sm" onClick={() => navigate(`/teacher/exams/${id}/stats`)}>
              <BarChart3 size={16} /> Statistika
            </button>
            <button type="button" className="ns-sm" onClick={() => exportExamToDocx(exam, questions)}>
              <FileDown size={16} /> Word
            </button>
          </div>
        </div>

        {location.state?.localSaved ? (
          <p className="iv-note">İmtahan bu cihazda saxlanıldı. PDF linkini bağlayın.</p>
        ) : null}
        {exam && !examCanEdit(exam) ? (
          <p className="iv-note bad">Bu imtahan yaradılandan 7 gün sonra yenidən redaktə üçün açılır.</p>
        ) : null}
        {message ? <p className="iv-note">{message}</p> : null}

        <section className="iv-card">
          <h3>PDF-i imtahana bağla</h3>
          <p>Drive-a PDF yükləyin, faylın linkini götürüb bura yapışdırın. Qovluq linki yox, faylın öz linki olmalıdır.</p>
          <a className="iv-drive" href={driveHref} target="_blank" rel="noreferrer">
            <ExternalLink size={16} /> PDF-i imtahana bağla
          </a>
          <form onSubmit={handleSaveDrive} className="iv-form">
            <label htmlFor="iv-link">Fayl linki</label>
            <input
              id="iv-link"
              type="url"
              value={driveLink}
              placeholder="https://drive.google.com/file/d/.../view"
              onChange={(event) => setDriveLink(event.target.value)}
            />
            <button type="submit" className="iv-go" disabled={driveBusy}>
              {driveBusy ? 'Saxlanılır...' : 'Linki əlavə et'}
            </button>
          </form>
        </section>

        {fileReady ? (
          <>
            <DrivePreview exam={{ ...exam, pdfFileUrl: driveLink }} title="Bu imtahanın PDF-i" />
            <section className="iv-card" aria-label="Cavablar">
              <h3>Düzgün cavablar</h3>
              <p>{slotCount} sual. Hər sual üçün A, B, C, D, E və ya Açıq seçilə bilər.</p>
              {loading ? <p className="iv-wait">Cavab yerləri açılır...</p> : answerRows.map((q, idx) => {
                const current = answerKey[q.id] ?? letterOf(q);
                return (
                  <div className="iv-q" key={q.id || idx}>
                    <b>Sual {idx + 1}</b>
                    <div className="iv-lets">
                      {LETTERS.map((letter) => (
                        <button
                          key={letter.value}
                          type="button"
                          className={current === letter.value ? 'on' : ''}
                          onClick={() => handleMarkCorrect(q, letter.value)}
                        >
                          {letter.label}
                        </button>
                      ))}
                    </div>
                    {current === 'OPEN' ? (
                      <input
                        type="text"
                        value={openKeys[q.id] || ''}
                        placeholder="Açıq düzgün cavab"
                        onChange={(event) => setOpenKeys((prev) => ({ ...prev, [q.id]: event.target.value }))}
                        onBlur={(event) => {
                          const nextOpen = { ...openKeys, [q.id]: event.target.value };
                          setOpenKeys(nextOpen);
                          persistKey(answerKey, nextOpen);
                        }}
                      />
                    ) : null}
                  </div>
                );
              })}
            </section>
          </>
        ) : (
          <p className="iv-wait">Link əlavə olunandan sonra PDF ekrana düşəcək və {slotCount || 'seçilən'} sual üçün cavab yerləri açılacaq.</p>
        )}
      </div>
    </AppShell>
  );
}
