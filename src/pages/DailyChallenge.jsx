import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, Clock, Flame, Trophy, X } from 'lucide-react';
import AppShell from '../components/AppShell';
import LatexText from '../components/LatexText';
import { AuthContext } from '../context/AuthContext';
import {
  dailyMine,
  dailyRanking,
  dailyStreak,
  submitDailyRemote,
  syncDailyBoard,
  todaysQuestion,
} from '../lib/dailyChallenge';
import { republicMonthTitle } from '../lib/republicExam';

const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'İyun', 'İyul', 'Avqust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr'];

function dayTitle(date = new Date()) {
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

function mmss(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export default function DailyChallenge() {
  const { user } = useContext(AuthContext);
  const question = useMemo(() => todaysQuestion(), []);
  const [mine, setMine] = useState(() => dailyMine(user?.id, question.day));
  const [pick, setPick] = useState(mine?.optionIndex ?? null);
  const [now, setNow] = useState(() => Date.now());
  const [boardTick, setBoardTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const started = useRef(Date.now());

  useEffect(() => {
    if (mine) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [mine]);

  useEffect(() => {
    let live = true;
    syncDailyBoard(user, question.day).finally(() => {
      if (live) setBoardTick((n) => n + 1);
    });
    const timer = setInterval(() => {
      syncDailyBoard(user, question.day).finally(() => {
        if (live) setBoardTick((n) => n + 1);
      });
    }, 20000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [user?.id, question.day]);

  const board = useMemo(() => dailyRanking(user, question.day), [user, question.day, mine, boardTick]);
  const streak = dailyStreak(user?.id);
  const elapsed = mine
    ? Number(mine.durationSeconds) || 0
    : Math.max(0, Math.floor((now - started.current) / 1000));
  const monthEnd = new Date();
  monthEnd.setMonth(monthEnd.getMonth() + 1, 1);
  monthEnd.setHours(0, 0, 0, 0);
  const leftMs = Math.max(0, monthEnd.getTime() - Date.now());
  const leftDays = Math.floor(leftMs / 86400000);
  const leftHours = Math.floor((leftMs % 86400000) / 3600000);
  const correctIndex = Number(question.correct);
  const letters = 'ABCDEF';

  const send = async () => {
    if (pick == null || mine || busy) return;
    setBusy(true);
    try {
      const row = await submitDailyRemote(user, pick, {
        startedAt: new Date(started.current).toISOString(),
        day: question.day,
      });
      setMine(row);
      setBoardTick((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell tone="paper" title="Günün sınağı">
      <Link className="sy-rb" to="/student/republic">
        <span className="ic"><Trophy size={22} /></span>
        <span>
          <b>{republicMonthTitle()}</b>
          <small>Bağlanır: {leftDays}g {leftHours}s</small>
        </span>
        <span className="go">Aç</span>
      </Link>

      <Link className="dq-back" to="/student">
        <ArrowLeft size={18} /> Ev
      </Link>

      <div className="dq-cols">
        <section className="dq-card" aria-labelledby="dq-title">
          <div className="dq-head">
            <span className="dq-eb" id="dq-title">{dayTitle()} · Günün sualı</span>
            <div className="dq-pills">
              <span className="dq-pill" title="Cavab vaxtı"><Clock size={18} /> {mmss(elapsed)}</span>
              <span className="dq-pill fire" title="Günlük seriya"><Flame size={18} /> {streak}</span>
            </div>
          </div>
          <p className="dq-subj">{question.subject}</p>
          <div className="dq-q"><LatexText text={question.text} /></div>
          <div className={`dq-ops${mine ? ' done' : ''}`} role="radiogroup" aria-label="Cavab variantları">
            {question.options.map((opt, index) => {
              const selected = pick === index;
              const good = Boolean(mine) && index === correctIndex;
              const bad = Boolean(mine) && selected && index !== correctIndex;
              return (
                <label key={`${question.id}-${index}`} className={`dq-op${selected && !mine ? ' sel' : ''}${good ? ' good' : ''}${bad ? ' bad' : ''}`}>
                  <input
                    type="radio"
                    name="daily-opt"
                    value={index}
                    checked={selected}
                    disabled={Boolean(mine)}
                    onChange={() => setPick(index)}
                  />
                  <span className="l">{letters[index]}</span>
                  <LatexText text={opt} />
                </label>
              );
            })}
          </div>
          {mine ? (
            <p className={`dq-res ${mine.correct ? 'ok' : 'no'}`} role="status">
              {mine.correct
                ? 'Düzgün cavab! Seriyan davam edir.'
                : <>Səhv cavab. Düzgün cavab: {letters[correctIndex]}) <LatexText text={question.options[correctIndex]} /></>}
            </p>
          ) : null}
          <button type="button" className="dq-send" disabled={pick == null || Boolean(mine) || busy} onClick={send}>
            {mine ? 'Cavab verildi' : 'Cavabı göndər'}
          </button>
        </section>

        <section className="dq-card" aria-labelledby="dq-rank">
          <div className="dq-rankh">
            <div>
              <h2 id="dq-rank">Günün reytinqi</h2>
              <p>Əvvəlcə düzgün cavab, sonra ən qısa vaxt</p>
            </div>
            <span>{board.length} iştirakçı</span>
          </div>
          <ol className="dq-lb">
            {board.map((row, index) => (
              <li key={row.id || `${row.userId}-${index}`} className={row.you ? 'me' : ''}>
                <span className={`rk${index < 3 ? ` p${index + 1}` : ''}`}>{row.rank || index + 1}</span>
                <span className="nm">{row.you ? 'Sən' : row.name}</span>
                {row.correct ? <Check className="ok" size={18} /> : <X className="no" size={18} />}
                <span className="t">{mmss(row.durationSeconds)}</span>
              </li>
            ))}
          </ol>
          {!board.length ? <p className="dq-empty">Hələ cavab yoxdur.</p> : null}
        </section>
      </div>
    </AppShell>
  );
}
