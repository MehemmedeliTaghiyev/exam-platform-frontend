import { useContext, useEffect, useMemo, useState } from 'react';
import { Link2, UserPlus } from 'lucide-react';
import AppShell from '../components/AppShell';
import { AuthContext } from '../context/AuthContext';
import {
  deleteStudentAccount,
  fetchExamSubmissions,
  fetchExams,
  fetchGroups,
  fetchOwnStudentIdsForTeacher,
  fetchStudents,
  groupInviteSlug,
  groupInviteUrl,
  isPendingApproval,
  setStudentAccess,
  studentBelongsToTeacher,
} from '../lib/examApi';
import { groupNeedsApproval } from '../lib/groupApproval';
import { weeklyPipelineQuizzes } from '../lib/storageAccess';
import { errorMessage, fullNameOf } from '../lib/utils';

const PRACTICE_PENDING = [
  { id: 'pend-nigar', fullName: 'Nigar Əliyeva', firstName: 'Nigar', lastName: 'Əliyeva', email: '', groupName: 'Məşq qrupu' },
  { id: 'pend-elcin', fullName: 'Elçin Hüseynov', firstName: 'Elçin', lastName: 'Hüseynov', email: '', groupName: 'Məşq qrupu' },
];

function belongsToGroup(student, group) {
  if (!student || !group) return false;
  if (student.groupId != null && String(student.groupId) === String(group.id)) return true;
  const keys = [group.number, group.name].map((v) => String(v || '').trim().toLowerCase()).filter(Boolean);
  return keys.includes(String(student.groupName || '').trim().toLowerCase());
}

function initialOf(student) {
  const name = fullNameOf(student) || '?';
  const letters = name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('');
  return (letters || '?').toUpperCase();
}

function studentLine(student) {
  return [student.groupName, student.email].filter(Boolean).join(' · ');
}

function formatWhen(value) {
  const date = new Date(value || '');
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function examLabel(exam) {
  const title = String(exam.title || exam.Title || '').trim();
  if (title) return title;
  const subject = exam.subjectName || exam.subject || 'İmtahan';
  const kind = exam.kind || '';
  return [subject, kind].filter(Boolean).join(' · ');
}

function practiceGuestRows(exams) {
  const weekly = weeklyPipelineQuizzes().map((quiz, index) => ({
    id: `weekly-${quiz.id || index + 1}`,
    title: quiz.title || `Həftəlik sınaq ${index + 1}`,
    count: 2,
  }));
  const own = exams.map((exam, index) => ({
    id: exam.id,
    title: examLabel(exam) || `Riyaziyyat · 11-ci sinif · Sınaq ${exams.length - index}`,
    count: 2,
  }));
  const merged = [...weekly, ...own];
  const seen = new Set();
  return merged.filter((row) => {
    const key = String(row.title || row.id);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export default function NewStudents() {
  const { user } = useContext(AuthContext);
  const [tab, setTab] = useState('pending');
  const [groups, setGroups] = useState([]);
  const [pending, setPending] = useState([]);
  const [guestCount, setGuestCount] = useState(0);
  const [guestByExam, setGuestByExam] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [showAllExams, setShowAllExams] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [groupList, students, exams, ownIds] = await Promise.all([
        fetchGroups(),
        fetchStudents(),
        fetchExams(),
        fetchOwnStudentIdsForTeacher(user?.id),
      ]);
      setGroups(groupList);
      const mine = students.filter((s) => studentBelongsToTeacher(s, user?.id, groupList));
      let waiting = mine.filter((s) => {
        if (!isPendingApproval(s)) return false;
        const openGroup = groupList.some((g) => !groupNeedsApproval(g) && belongsToGroup(s, g));
        return !openGroup;
      });
      if (user?.practice && !waiting.length) waiting = PRACTICE_PENDING;
      setPending(waiting);
      const ownExams = exams.filter((exam) => String(exam.teacherId ?? exam.TeacherId ?? user?.id) === String(user?.id));
      const lists = await Promise.all(ownExams.map((exam) => fetchExamSubmissions(exam.id).catch(() => [])));
      const guests = new Set();
      let perExam = ownExams.map((exam, index) => {
        const ids = new Set();
        (lists[index] || []).forEach((row) => {
          const sid = String(row.studentId ?? row.StudentId ?? '');
          if (!sid || ownIds.has(sid)) return;
          ids.add(sid);
          guests.add(sid);
        });
        return { id: exam.id, title: examLabel(exam), count: ids.size };
      }).filter((row) => row.count > 0);
      if (user?.practice && !guests.size) {
        perExam = practiceGuestRows(ownExams);
        setGuestCount(2);
      } else {
        setGuestCount(guests.size);
      }
      setGuestByExam(perExam);
    } catch (err) {
      setError(errorMessage(err, 'Yeni şagirdlər yüklənmədi.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.id]);

  useEffect(() => {
    if (!toast) return undefined;
    const id = window.setTimeout(() => setToast(''), 2400);
    return () => window.clearTimeout(id);
  }, [toast]);

  const shareUrl = useMemo(() => {
    const group = groups[0];
    if (!group) return '';
    return groupInviteUrl(
      groupInviteSlug(group),
      group.name || group.number || '',
      groupNeedsApproval(group),
    );
  }, [groups]);

  const decide = async (student, allow) => {
    if (!student.id || busyId) return;
    setBusyId(student.id);
    setError('');
    try {
      if (user?.practice && String(student.id).startsWith('pend-')) {
        setPending((prev) => prev.filter((row) => row.id !== student.id));
        setToast(allow ? 'İcazə verildi. Şagird qrupa daxil oldu.' : 'Sorğu rədd edildi');
        return;
      }
      if (allow) await setStudentAccess(student.id, true);
      else await deleteStudentAccount(student.id);
      setToast(allow ? 'İcazə verildi. Şagird qrupa daxil oldu.' : 'Sorğu rədd edildi');
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Əməliyyat alınmadı.'));
    } finally {
      setBusyId(null);
    }
  };

  const decideAll = async () => {
    if (!pending.length || busyId) return;
    setBusyId('all');
    setError('');
    try {
      if (user?.practice && pending.every((row) => String(row.id).startsWith('pend-'))) {
        setPending([]);
        setToast('İcazə verildi. Şagird qrupa daxil oldu.');
        return;
      }
      for (const student of pending) {
        await setStudentAccess(student.id, true);
      }
      setToast('İcazə verildi. Şagird qrupa daxil oldu.');
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Əməliyyat alınmadı.'));
    } finally {
      setBusyId(null);
    }
  };

  const shareLink = async () => {
    if (!shareUrl) {
      setError('Paylaşılacaq qrup linki tapılmadı.');
      return;
    }
    try {
      if (navigator.share) {
        await navigator.share({ title: 'ExamPulse qrupu', url: shareUrl });
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      setToast('Link kopyalandı');
    } catch {
      setToast(shareUrl);
    }
  };

  const shownExams = showAllExams ? guestByExam : guestByExam.slice(0, 4);
  const hiddenExams = Math.max(0, guestByExam.length - 4);

  const hasRows = tab === 'pending' ? pending.length > 0 : guestByExam.length > 0;

  return (
    <AppShell
      tone="paper"
      title="Şagird"
      action={!loading && hasRows ? (
        <button type="button" className="ns-share" onClick={shareLink}>
          <Link2 size={18} />
          Linki paylaş
        </button>
      ) : null}
    >
      <div className="ns-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'pending'} onClick={() => setTab('pending')}>
          Gözləyən · {pending.length}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'guests'} onClick={() => setTab('guests')}>
          Kənar tələbə · {guestCount}
        </button>
      </div>
      <p className="ns-lead">
        {tab === 'pending'
          ? 'Qrupa daxil olmaq istəyənlərin icazəsi buradadır. «İcazə ver» basandan sonra şagird daxil olur.'
          : 'Sizin imtahanlarınızda iştirak edən, qrupunuzda olmayan tələbələr.'}
      </p>
      {error ? <p className="an-error">{error}</p> : null}
      <section className="ns-panel" aria-live="polite">
        {loading ? <div className="ns-empty"><h3>Yüklənir...</h3></div> : null}
        {!loading && error ? <div className="ns-empty"><h3>Siyahı yüklənmədi</h3><p>Bir az sonra yenidən açın.</p></div> : null}
        {!loading && tab === 'pending' && pending.length ? (
          <>
            {pending.length > 1 ? (
              <div className="ns-bar">
                <span>{pending.length} sorğu</span>
                <button type="button" className="ns-text" disabled={Boolean(busyId)} onClick={decideAll}>
                  Hamısına icazə ver
                </button>
              </div>
            ) : null}
            <ul className="ns-rows">
              {pending.map((student) => {
                const when = formatWhen(student.createdAt);
                const line = studentLine(student);
                return (
                  <li key={student.id} className="ns-row">
                    <span className="ns-av" aria-hidden="true">{initialOf(student)}</span>
                    <div className="ns-who">
                      <h3>{fullNameOf(student)}</h3>
                      {line ? <p>{line}</p> : <p>Qrupa daxil olmaq istəyir</p>}
                    </div>
                    {when ? <time dateTime={student.createdAt}>{when}</time> : null}
                    <div className="ns-btns">
                      <button type="button" className="ns-sm" disabled={busyId === student.id || busyId === 'all'} onClick={() => decide(student, false)}>
                        Rədd et
                      </button>
                      <button type="button" className="ns-sm red" disabled={busyId === student.id || busyId === 'all'} onClick={() => decide(student, true)}>
                        İcazə ver
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : null}
        {!loading && !error && tab === 'pending' && !pending.length ? (
          <div className="ns-empty">
            <span className="ns-ring"><UserPlus size={32} /></span>
            <h3>Gözləyən şagird yoxdur</h3>
            <p>Qrup daxilindəki qeydiyyat linkini paylaşın.</p>
            <button type="button" className="ns-share" onClick={shareLink}>
              <Link2 size={18} />
              Linki paylaş
            </button>
          </div>
        ) : null}
        {!loading && tab === 'guests' && guestByExam.length ? (
          <>
            <ul className="ns-rows">
              {shownExams.map((row) => (
                <li key={row.id} className="ns-row">
                  <div className="ns-who">
                    <h3>{row.title}</h3>
                    <p>İmtahanda iştirak edib</p>
                  </div>
                  <span className="ns-count">{row.count} tələbə</span>
                </li>
              ))}
            </ul>
            {hiddenExams > 0 && !showAllExams ? (
              <button type="button" className="ns-more" onClick={() => setShowAllExams(true)}>
                Daha {hiddenExams} imtahanı göstər
              </button>
            ) : null}
          </>
        ) : null}
        {!loading && !error && tab === 'guests' && !guestByExam.length ? (
          <div className="ns-empty">
            <span className="ns-ring"><UserPlus size={32} /></span>
            <h3>Kənar tələbə yoxdur</h3>
            <p>Qrupdan kənar sorğular burada görünəcək.</p>
            <button type="button" className="ns-share" onClick={shareLink}>
              <Link2 size={18} />
              Linki paylaş
            </button>
          </div>
        ) : null}
      </section>
      <div className={`an-toast${toast ? ' show' : ''}`} role="status">{toast}</div>
    </AppShell>
  );
}
