import { useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Check, Info } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import AppShell from '../components/AppShell';

import LatexText from '../components/LatexText';
import {
  addQuestion,
  createExam,
  examOwnerId,
  fetchExamReview,
  fetchExamSubmissions,
  fetchExams,
  fetchQuestions,
  paperQuestionsOf,
} from '../lib/examApi';
import { normalizeRole } from '../lib/utils';
import {
  gradeAgainstQuestion,
  gradeReviewQuestion,
  inWindow,
  isWeakExam,
  noteAttempt,
  periodBounds,
  practiceDemoWeakRows,
  questionPayload,
  rankWeakQuestions,
  rankWeakTopics,
  weakPeriodKey,
} from '../lib/weakExam';

const PREF_KEY = 'exampulse_weak_pref';
const MADE_KEY = 'exampulse_weak_made';
const USED_KEY = 'exampulse_weak_used';

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function todayInput() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function sourceFromQuestion(exam, question) {
  return {
    text: question.text,
    subjectName: exam.subjectName || exam.subject || '',
    options: question.options || [],
    type: question.type,
    inputKind: question.inputKind,
    points: question.points,
    imageUrl: question.imageUrl,
    difficultyLevel: question.difficultyLevel,
    correctText: question.correctText,
  };
}

function optionList(question) {
  return (question?.options || question?.Options || []).map((option) => ({
    ...option,
    text: option.text || option.optionText || option.Text || option.OptionText,
    isCorrect: Boolean(option.isCorrect ?? option.IsCorrect),
    isSelected: Boolean(option.isSelected ?? option.IsSelected),
  }));
}

async function collectRows(exams, bounds, { teacherId, allStudents }) {
  const map = new Map();
  let reviewed = 0;
  const source = exams
    .filter((exam) => exam?.id && !isWeakExam(exam))
    .filter((exam) => allStudents || !teacherId || String(examOwnerId(exam)) === String(teacherId));
  const limited = allStudents ? source : source.slice(0, 15);
  const submissionCap = allStudents ? 500 : 20;
  for (let index = 0; index < limited.length; index += 4) {
    const chunk = limited.slice(index, index + 4);
    await Promise.all(chunk.map(async (exam) => {
      const submissions = await fetchExamSubmissions(exam.id).catch(() => []);
      const mine = submissions.filter((item) => inWindow(item.submittedAt || item.SubmittedAt, bounds.start, bounds.end));
      if (!mine.length) return;
      const questions = paperQuestionsOf(await fetchQuestions(exam.id, exam).catch(() => []));
      const byId = new Map(questions.map((question) => [String(question.id), question]));
      for (const submission of mine.slice(0, submissionCap)) {
        const answers = submission.answers || submission.studentAnswers || [];
        if (answers.length && questions.length) {
          reviewed += 1;
          questions.forEach((question) => {
            const answer = answers.find((item) => String(item.questionId) === String(question.id));
            const ready = { ...question, options: optionList(question) };
            noteAttempt(map, sourceFromQuestion(exam, ready), gradeAgainstQuestion(ready, answer || {}));
          });
          continue;
        }
        const reviewId = submission.studentExamId || submission.id;
        if (!reviewId) continue;
        const review = await fetchExamReview(reviewId).catch(() => null);
        const reviewQuestions = review?.questions || review?.result?.questions || [];
        if (!reviewQuestions.length) continue;
        reviewed += 1;
        reviewQuestions.forEach((question) => {
          const known = byId.get(String(question.questionId || question.id));
          const options = optionList(question.options?.length || question.Options?.length ? question : known);
          noteAttempt(map, sourceFromQuestion(exam, {
            ...known,
            ...question,
            text: question.text || question.Text || known?.text,
            options,
            correctText: question.correctText || question.CorrectText || known?.correctText,
          }), gradeReviewQuestion({ ...question, options }));
        });
      }
    }));
  }
  const ranked = [...map.values()].filter((row) => row.wrong > 0);
  return {
    rows: rankWeakQuestions(map, ranked.length),
    topics: rankWeakTopics(map),
    reviewed,
  };
}

function wrongPct(row) {
  const asked = Number(row.asked) || 0;
  const wrong = Number(row.wrong) || 0;
  if (!asked) return 0;
  return Math.round((wrong / asked) * 100);
}

export default function WeakExam() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const saved = readJson(`${PREF_KEY}_${user?.id || 'me'}`, {});
  const [mode, setMode] = useState(saved.mode || 'weekly');
  const [customFrom, setCustomFrom] = useState(saved.customFrom || todayInput());
  const [customTo, setCustomTo] = useState(saved.customTo || todayInput());
  const [selectMode, setSelectMode] = useState(saved.selectMode === 'manual' ? 'manual' : 'all');
  const [topic, setTopic] = useState(saved.topic || 'all');
  const [sortDir, setSortDir] = useState(saved.sortDir === 'asc' ? 'asc' : 'desc');
  const [picked, setPicked] = useState({});
  const [toast, setToast] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [rows, setRows] = useState([]);
  const [exams, setExams] = useState([]);
  const [error, setError] = useState('');
  const [usedMap, setUsedMap] = useState(() => readJson(`${USED_KEY}_${user?.id || 'me'}`, {}));

  const isAdmin = normalizeRole(user?.role) === 'Admin';
  const bounds = useMemo(
    () => periodBounds(mode, customFrom, customTo),
    [mode, customFrom, customTo],
  );
  const periodKey = isAdmin ? `admin:${bounds.key}` : bounds.key;

  useEffect(() => {
    localStorage.setItem(`${PREF_KEY}_${user?.id || 'me'}`, JSON.stringify({
      mode, customFrom, customTo, selectMode, topic, sortDir,
    }));
  }, [mode, customFrom, customTo, selectMode, topic, sortDir, user?.id]);

  useEffect(() => {
    if (!toast) return undefined;
    const id = window.setTimeout(() => setToast(''), 2800);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    let cancel = false;
    const run = async () => {
      setLoading(true);
      setError('');
      try {
        const list = await fetchExams();
        if (cancel) return;
        setExams(list);
        const report = await collectRows(list, bounds, { teacherId: user?.id, allStudents: isAdmin });
        if (cancel) return;
        const found = report.rows.length ? report.rows : (user?.practice ? practiceDemoWeakRows() : []);
        setRows(found);
      } catch (err) {
        if (!cancel) setError(err?.message || 'Səhv cavablar yığılmadı.');
      } finally {
        if (!cancel) setLoading(false);
      }
    };
    run();
    return () => {
      cancel = true;
    };
  }, [bounds.start.getTime(), bounds.end.getTime(), user?.id, isAdmin]);

  const existing = exams.find((exam) => weakPeriodKey(exam) === periodKey && String(examOwnerId(exam)) === String(user?.id))
    || exams.find((exam) => String(exam.id) === String(readJson(`${MADE_KEY}_${user?.id || 'me'}`, {})[periodKey]));

  const usedKeys = usedMap[periodKey] || [];
  const leftover = rows.filter((row) => !usedKeys.includes(row.key));
  const topicName = (row) => row.subjectName || 'Mövzu yazılmayıb';
  const topicCounts = useMemo(() => {
    const map = new Map();
    leftover.forEach((row) => {
      const name = topicName(row);
      map.set(name, (map.get(name) || 0) + 1);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], 'az'));
  }, [leftover]);
  const activeTopic = topic !== 'all' && topicCounts.some(([name]) => name === topic) ? topic : 'all';
  const visible = useMemo(() => {
    const dir = sortDir === 'asc' ? 1 : -1;
    return leftover
      .filter((row) => activeTopic === 'all' || topicName(row) === activeTopic)
      .slice()
      .sort((a, b) => dir * ((a.wrong - b.wrong) || (wrongPct(a) - wrongPct(b))));
  }, [leftover, activeTopic, sortDir]);
  const included = selectMode === 'all'
    ? visible
    : leftover.filter((row) => picked[row.key]);
  const createdCount = usedKeys.length;

  const persistUsed = (next) => {
    setUsedMap(next);
    localStorage.setItem(`${USED_KEY}_${user?.id || 'me'}`, JSON.stringify(next));
  };

  const create = async () => {
    if (!included.length || creating) return;
    const lock = `exampulse_weak_lock_${periodKey}`;
    if (sessionStorage.getItem(lock)) return;
    sessionStorage.setItem(lock, '1');
    setCreating(true);
    setError('');
    try {
      const end = new Date();
      end.setDate(end.getDate() + (mode === 'monthly' ? 14 : 7));
      const exam = await createExam({
        title: `${isAdmin ? 'Ümumi zəif mövzular' : 'Ən çox səhv edilənlər'} · ${bounds.label}`,
        description: `${isAdmin ? 'Ümumi zəif mövzular' : 'Ən çox səhv edilənlər'} · ${bounds.label}\n[[WEAK:${periodKey}]]`,
        totalQuestions: included.length,
        durationMinutes: Math.max(10, included.length * 2),
        teacherId: user?.id,
        subjectName: included[0].subjectName || 'Qarışıq',
        startTime: new Date().toISOString(),
        endTime: (bounds.end > new Date() ? bounds.end : end).toISOString(),
        visibility: 'private',
        status: 'Live',
      });
      for (const row of included) {
        const payload = questionPayload(row);
        if (!payload.options.length) continue;
        await addQuestion(exam.id, payload);
      }
      const made = readJson(`${MADE_KEY}_${user?.id || 'me'}`, {});
      made[periodKey] = exam.id;
      localStorage.setItem(`${MADE_KEY}_${user?.id || 'me'}`, JSON.stringify(made));
      persistUsed({ ...usedMap, [periodKey]: [...usedKeys, ...included.map((row) => row.key)] });
      setPicked({});
      setExams((prev) => [exam, ...prev.filter((item) => String(item.id) !== String(exam.id))]);
      setToast('Sınaq yaradıldı.');
    } catch (err) {
      sessionStorage.removeItem(lock);
      setError(err?.message || 'Sınaq yaradılmadı.');
    } finally {
      setCreating(false);
    }
  };

  const undo = () => {
    persistUsed({ ...usedMap, [periodKey]: [] });
    sessionStorage.removeItem(`exampulse_weak_lock_${periodKey}`);
  };

  const togglePick = (key) => {
    setPicked((prev) => {
      const next = { ...prev };
      if (next[key]) delete next[key];
      else next[key] = true;
      return next;
    });
  };

  const selectVisible = () => {
    setPicked((prev) => {
      const next = { ...prev };
      visible.forEach((row) => { next[row.key] = true; });
      return next;
    });
  };

  const rangeText = mode === 'custom'
    ? (customFrom && customTo ? bounds.range : 'Tarix aralığını seçin')
    : `${bounds.label} · ${bounds.range}`;

  return (
    <AppShell tone="paper" title="Zəif suallar">
      <p className="wk-lead">
        {isAdmin
          ? 'Bütün müəllimlərin şagirdləri bir yerdə sayılır. Dövrü siz seçirsiniz.'
          : 'Şagirdlərin ən çox səhv etdiyi suallardan sınaq yığılır. Dövrü siz seçirsiniz.'}
      </p>
      <div className="wk-cols">
        <section className="an-card wk-card" aria-label="Dövr">
          <label className="an-lbl" htmlFor="wk-period">Dövr</label>
          <select id="wk-period" value={mode} onChange={(event) => setMode(event.target.value)}>
            <option value="weekly">Həftəlik</option>
            <option value="monthly">Aylıq</option>
            <option value="custom">Öz tarixim</option>
          </select>
          {mode === 'custom' ? (
            <div className="wk-dates">
              <input type="date" aria-label="Başlanğıc tarix" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} />
              <input type="date" aria-label="Son tarix" value={customTo} onChange={(event) => setCustomTo(event.target.value)} />
            </div>
          ) : null}
          <p className="wk-range"><Calendar size={18} /> <span>{rangeText}</span></p>
        </section>
        <section className="an-card wk-card" aria-label="Sınağa daxil olan suallar">
          <span className="an-lbl">Sınağa daxil olan suallar</span>
          <label className={`wk-opt${selectMode === 'all' ? ' on' : ''}`}>
            <input className="wk-sr" type="radio" name="wk-mode" value="all" checked={selectMode === 'all'} onChange={() => setSelectMode('all')} />
            <span className="wk-dot" />
            <span><b>Hamısı</b><small>Siyahıda görünən bütün suallar sınağa düşür</small></span>
          </label>
          <label className={`wk-opt${selectMode === 'manual' ? ' on' : ''}`}>
            <input className="wk-sr" type="radio" name="wk-mode" value="manual" checked={selectMode === 'manual'} onChange={() => setSelectMode('manual')} />
            <span className="wk-dot" />
            <span><b>Özüm seçirəm</b><small>Siyahıdan istədiyin sualları işarələ</small></span>
          </label>
          <p className="wk-sum">
            {selectMode === 'all'
              ? <>Siyahıda görünən <b>{visible.length} sual</b> sınağa daxil ediləcək.</>
              : <><b>{included.length} sual</b> seçilib (dövrdə cəmi {leftover.length} sual).</>}
          </p>
          <button className="wk-make" type="button" disabled={!included.length || creating || loading} onClick={create}>
            {creating ? 'Hazırlanır...' : `Sınağı yarat · ${included.length} sual`}
          </button>
        </section>

      </div>
      <div className="wk-warn">
        <Info size={20} />
        <span>Sınaq yaradıldıqdan sonra seçilən <b>{included.length} sual</b> Zəif suallar siyahısından silinir.</span>
      </div>
      {error ? <p className="an-error">{error}</p> : null}
      <div className="wk-tools">
        <div>
          <label className="an-lbl" htmlFor="wk-topic">Mövzu</label>
          <select id="wk-topic" value={activeTopic} onChange={(event) => setTopic(event.target.value)}>
            <option value="all">Bütün mövzular ({leftover.length})</option>
            {topicCounts.map(([name, count]) => (
              <option key={name} value={name}>{name} ({count})</option>
            ))}
          </select>
        </div>
        <div>
          <label className="an-lbl" htmlFor="wk-sort">Səhv sayına görə</label>
          <select id="wk-sort" value={sortDir} onChange={(event) => setSortDir(event.target.value)}>
            <option value="desc">Ən çoxdan ən aza</option>
            <option value="asc">Ən azdan ən çoxa</option>
          </select>
        </div>
        <div className="wk-gap" />
        <button type="button" className="wk-lnk" hidden={selectMode !== 'manual'} onClick={selectVisible}>Görünənləri seç</button>
        <button type="button" className="wk-lnk" hidden={selectMode !== 'manual'} onClick={() => setPicked({})}>Seçimi təmizlə</button>
      </div>
      {loading ? <div className="wk-empty"><b>Yığılır...</b>Səhv cavablar toplanır.</div> : null}
      {!loading && !visible.length ? (
        <div className="wk-empty">
          <b>Bu dövrdə səhv cavab yoxdur</b>
          Şagirdlər sınaq verdikcə ən çox seçilən yanlış cavablar burada görünəcək.
        </div>
      ) : null}
      {!loading && visible.length ? (
        <ul className="wk-list">
          {visible.map((row, index) => {
            const manual = selectMode === 'manual';
            const on = Boolean(picked[row.key]);
            const rate = wrongPct(row);
            return (
              <li
                key={row.key}
                className={`wk-q${manual ? ' pick' : ''}${on ? ' in' : ''}`}
                role={manual ? 'checkbox' : undefined}
                aria-checked={manual ? on : undefined}
                tabIndex={manual ? 0 : undefined}
                onClick={() => { if (manual) togglePick(row.key); }}
                onKeyDown={(event) => {
                  if (!manual) return;
                  if (event.key === ' ' || event.key === 'Enter') {
                    event.preventDefault();
                    togglePick(row.key);
                  }
                }}
              >
                {manual ? (
                  <span className="wk-chk" aria-hidden="true"><Check size={16} /></span>
                ) : (
                  <span className="wk-rk">{index + 1}</span>
                )}
                <div>
                  {row.subjectName ? (
                    <div className="wk-tags"><span>{row.subjectName}</span></div>
                  ) : null}
                  <h3><LatexText text={row.text} /></h3>
                  {row.topWrong ? <p>Ən çox seçilən yanlış cavab: <b><LatexText text={row.topWrong} /></b></p> : null}
                </div>
                <div className="wk-rate">
                  <b>{rate}%</b>
                  <small>{row.wrong} / {row.asked} şagird səhv etdi</small>
                  <span className="wk-bar"><i style={{ width: `${rate}%` }} /></span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
      {createdCount || existing?.id ? (
        <p className="wk-after">
          {createdCount ? <button type="button" className="wk-lnk" onClick={undo}>Geri qaytar</button> : null}
          {existing?.id ? (
            <button type="button" className="wk-lnk" onClick={() => navigate(`/teacher/exams/${existing.id}`)}>Sınağa bax</button>
          ) : null}
        </p>
      ) : null}
      <div className={`an-toast${toast ? ' show' : ''}`} role="status">{toast}</div>
    </AppShell>
  );
}
