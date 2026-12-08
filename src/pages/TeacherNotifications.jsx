import { useContext, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Clock } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import AppShell from '../components/AppShell';
import { gradeLabel } from '../lib/storageCatalog';
import {
  markAllStorageRequestsSeen,
  markStorageRequestSeen,
  teacherTokenRequests,
  TOKEN_EVENT,
} from '../lib/tokens';

function pad(n) {
  return String(n).padStart(2, '0');
}

function formatWhen(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function inRange(iso, range) {
  if (range === 'all') return true;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;
  const now = new Date();
  if (range === '0') return date.toDateString() === now.toDateString();
  return now - date <= Number(range) * 86400000 + 86400000;
}

function detailOf(row) {
  const topic = row.topics || row.subject || row.title || 'Quiz';
  const grade = row.grade ? `${gradeLabel(row.grade)} sinif` : '';
  const kind = row.kind || 'Sınaq';
  return [topic, grade, kind, 'Azərbaycan'].filter(Boolean).join(' · ');
}

export default function TeacherNotifications() {
  const { user } = useContext(AuthContext);
  const [rows, setRows] = useState(() => teacherTokenRequests(user));
  const [tab, setTab] = useState('all');
  const [range, setRange] = useState('all');
  const [toast, setToast] = useState('');

  useEffect(() => {
    const refresh = () => setRows(teacherTokenRequests(user));
    refresh();
    window.addEventListener(TOKEN_EVENT, refresh);
    return () => window.removeEventListener(TOKEN_EVENT, refresh);
  }, [user]);

  useEffect(() => {
    if (!toast) return undefined;
    const id = window.setTimeout(() => setToast(''), 2200);
    return () => window.clearTimeout(id);
  }, [toast]);

  const unread = rows.filter((row) => !row.seen).length;
  const visible = useMemo(
    () => rows.filter((row) => (tab === 'all' || !row.seen) && inRange(row.at, range)),
    [rows, tab, range],
  );

  const markOne = (row) => {
    if (!row || row.seen) return;
    setRows(markStorageRequestSeen(user, row.id));
  };

  const markAll = () => {
    if (!unread) return;
    setRows(markAllStorageRequestsSeen(user));
    setToast('Hamısı oxunmuş edildi');
  };

  return (
    <AppShell
      tone="paper"
      title="Bildirişlər"
      action={(
        <button type="button" className="nt-read" disabled={!unread} onClick={markAll}>
          <Check size={18} />
          Hamısını oxunmuş et
        </button>
      )}
    >
      <div className="nt-bar">
        <div className="nt-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>Hamısı</button>
          <button type="button" role="tab" aria-selected={tab === 'unread'} onClick={() => setTab('unread')}>Oxunmamış</button>
        </div>
        <select className="nt-range" aria-label="Tarixə görə filter" value={range} onChange={(e) => setRange(e.target.value)}>
          <option value="all">Bütün tarixlər</option>
          <option value="0">Bu gün</option>
          <option value="7">Son 7 gün</option>
          <option value="30">Son 30 gün</option>
        </select>
      </div>
      {visible.length ? (
        <ul className="nt-list">
          {visible.map((row) => {
            const ready = row.status === 'ready';
            return (
              <li key={row.id}>
                <div
                  className={`nt-item${ready ? '' : ' pending'}${row.seen ? '' : ' unread'}`}
                  onClick={() => markOne(row)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') markOne(row);
                  }}
                  role={row.seen ? undefined : 'button'}
                  tabIndex={row.seen ? undefined : 0}
                >
                  <span className="nt-ic" aria-hidden="true">
                    {ready ? <Check size={20} /> : <Clock size={20} />}
                  </span>
                  <div>
                    <h3>{ready ? 'Quiz hazırdır' : 'Quiz hazırlanır'}</h3>
                    <p>{detailOf(row)}</p>
                  </div>
                  <div className="nt-side">
                    <time dateTime={row.at}>{formatWhen(row.at)}</time>
                    {ready ? (
                      <Link className="an-sm red" to="/teacher/storage#ready" onClick={() => markOne(row)}>
                        Hazır imtahanlara bax
                      </Link>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="nt-empty">
          <b>Hələ bildiriş yoxdur</b>
          Tələb etdiyiniz quizlər hazır olanda burada görünəcək.
        </div>
      )}
      <div className={`an-toast${toast ? ' show' : ''}`} role="status">{toast}</div>
    </AppShell>
  );
}
