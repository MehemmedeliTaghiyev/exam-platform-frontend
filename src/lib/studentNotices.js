import { useEffect, useMemo, useState } from 'react';
import { fetchAllPublicExams, fetchStudentHistory } from './examApi';
import { dailyMine, todaysQuestion } from './dailyChallenge';
import { isNewExam, examStamp } from './examFresh';
import { examSubject } from './publicExams';
import { markUrgentSeen, subscribeUrgent, urgentBroadcasts } from './urgentBroadcast';
import { isWeekendDay, weekendResultFor, weekendWindow } from './weekendWeakExam';

const EVENT = 'exampulse-student-notices';

function readSet(userId) {
  try {
    const raw = JSON.parse(localStorage.getItem(`exampulse_student_reads_${userId}`) || '[]');
    return new Set(Array.isArray(raw) ? raw.map(String) : []);
  } catch {
    return new Set();
  }
}

function writeSet(userId, ids) {
  localStorage.setItem(`exampulse_student_reads_${userId}`, JSON.stringify([...ids].slice(-200)));
  window.dispatchEvent(new CustomEvent(EVENT));
}

function plainMath(text) {
  return String(text || '').replace(/\$/g, '').replace(/\\?\^?\\circ/g, '°').replace(/\\(sin|cos|tan)/g, '$1');
}

function examTitle(exam) {
  return String(exam?.title || exam?.Title || 'İmtahan').replace(/VIS:(public|private)\s*/gi, '').trim() || 'İmtahan';
}

export function studentNoticeRows(user, exams = [], history = []) {
  if (!user?.id) return [];
  const seen = readSet(user.id);
  const submitted = new Set();
  history.forEach((row) => {
    if (row?.submittedAt || row?.SubmittedAt) submitted.add(String(row.examId ?? row.ExamId));
  });
  const rows = [];
  const month = new Date();
  const monthId = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
  rows.push({
    id: `republic-${monthId}`,
    kind: 'republic',
    title: 'Respublika sınağı açıldı',
    detail: 'Sillabus mövzularından qarışıq sınaq. Ayın sonunda bağlanır.',
    createdAt: new Date(month.getFullYear(), month.getMonth(), 1, 9, 0, 0).toISOString(),
    href: '/student/republic',
  });
  urgentBroadcasts().slice(0, 8).forEach((row) => {
    rows.push({
      id: `urgent-${row.id}`,
      kind: 'teacher',
      title: 'Təcili mesaj',
      detail: row.text,
      createdAt: row.at || new Date().toISOString(),
      href: '/student/notifications',
    });
  });
  const question = todaysQuestion();
  if (!dailyMine(user.id, question.day)) {
    const start = new Date();
    start.setHours(8, 0, 0, 0);
    rows.push({
      id: `daily-${question.day}`,
      kind: 'daily',
      title: 'Günün sualı hazırdır',
      detail: `${question.subject || 'Sual'} · ${plainMath(question.text)}`,
      createdAt: start.toISOString(),
      href: '/student/daily',
    });
  }
  if (isWeekendDay() && !weekendResultFor(user.id, weekendWindow().week)) {
    rows.push({
      id: `weekend-${weekendWindow().week}`,
      kind: 'streak',
      title: 'Seriyanı qoru',
      detail: 'Həftəsonu sınağı açıqdır. Bu gün bir test et.',
      createdAt: new Date().toISOString(),
      href: '/student/weekend',
    });
  }
  exams
    .filter((exam) => isNewExam(exam, { userId: user.id, submitted: submitted.has(String(exam.id)) }))
    .slice(0, 8)
    .forEach((exam) => {
      const at = examStamp(exam);
      rows.push({
        id: `exam-${exam.id}`,
        kind: 'teacher',
        title: 'Müəllim yeni imtahan paylaşdı',
        detail: `${examSubject(exam)} · ${examTitle(exam)}`,
        createdAt: at && !Number.isNaN(at.getTime()) ? at.toISOString() : new Date().toISOString(),
        href: `/student/exams/${exam.id}`,
      });
    });
  return rows
    .map((row) => ({ ...row, read: seen.has(String(row.id)) }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export function markStudentNotice(userId, row) {
  if (!userId || !row?.id) return;
  const next = readSet(userId);
  next.add(String(row.id));
  writeSet(userId, next);
  if (String(row.id).startsWith('urgent-')) markUrgentSeen(userId, String(row.id).slice('urgent-'.length));
}

export function markAllStudentNotices(userId, rows) {
  if (!userId) return;
  const next = readSet(userId);
  rows.forEach((row) => {
    next.add(String(row.id));
    if (String(row.id).startsWith('urgent-')) markUrgentSeen(userId, String(row.id).slice('urgent-'.length));
  });
  writeSet(userId, next);
}

export function useStudentNotices(user, enabled = true) {
  const [exams, setExams] = useState([]);
  const [history, setHistory] = useState([]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled || !user?.id) return undefined;
    let cancel = false;
    Promise.all([
      fetchAllPublicExams().catch(() => []),
      fetchStudentHistory(user.id).catch(() => []),
    ]).then(([list, hist]) => {
      if (!cancel) {
        setExams(list);
        setHistory(hist);
      }
    });
    const bump = () => setTick((n) => n + 1);
    window.addEventListener(EVENT, bump);
    const stop = subscribeUrgent(bump);
    return () => {
      cancel = true;
      window.removeEventListener(EVENT, bump);
      stop();
    };
  }, [enabled, user?.id]);

  const rows = useMemo(
    () => (enabled ? studentNoticeRows(user, exams, history) : []),
    [enabled, user, exams, history, tick],
  );

  return {
    rows,
    unread: rows.filter((row) => !row.read).length,
    markOne: (row) => markStudentNotice(user?.id, row),
    markAll: () => markAllStudentNotices(user?.id, rows),
  };
}
