import { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarDays, Check, Flame, Trophy } from 'lucide-react';
import AppShell from '../components/AppShell';
import { AuthContext } from '../context/AuthContext';
import { useStudentNotices } from '../lib/studentNotices';

const ICONS = {
  republic: Trophy,
  daily: CalendarDays,
  teacher: BookOpen,
  streak: Flame,
};

function pad(n) {
  return String(n).padStart(2, '0');
}

function formatStamp(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function inRange(iso, range) {
  if (range === 'all') return true;
  const date = new Date(iso);
  const now = new Date();
  if (Number.isNaN(date.getTime())) return false;
  if (range === '0') return date.toDateString() === now.toDateString();
  return now - date <= Number(range) * 86400000 + 86400000;
}

export default function StudentNotifications() {
  const { user } = useContext(AuthContext);
  const { rows, markOne, markAll } = useStudentNotices(user, true);
  const [tab, setTab] = useState('all');
  const [range, setRange] = useState('all');
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 2200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const unread = rows.filter((row) => !row.read).length;
  const shown = rows.filter((row) => (tab === 'all' || !row.read) && inRange(row.createdAt, range));

  return (
    <AppShell
      tone="paper"
      title="Bildirişlər"
      action={(
        <button
          type="button"
          className="sn-pill"
          disabled={!unread}
          onClick={() => {
            markAll();
            setToast('Hamısı oxunmuş edildi');
          }}
        >
          <Check size={18} /> Hamısını oxunmuş et
        </button>
      )}
    >
      <div className="sn-bar">
        <div className="sn-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>Hamısı</button>
          <button type="button" role="tab" aria-selected={tab === 'unread'} onClick={() => setTab('unread')}>Oxunmamış</button>
        </div>
        <label className="sn-sel">
          <select aria-label="Tarixə görə filter" value={range} onChange={(e) => setRange(e.target.value)}>
            <option value="all">Bütün tarixlər</option>
            <option value="0">Bu gün</option>
            <option value="7">Son 7 gün</option>
            <option value="30">Son 30 gün</option>
          </select>
        </label>
      </div>
      {shown.length ? (
        <ul className="sn-list">
          {shown.map((row) => {
            const Icon = ICONS[row.kind] || BookOpen;
            return (
              <li
                key={row.id}
                className={`sn-n ${row.kind}${row.read ? '' : ' unread'}`}
                onClick={() => { if (!row.read) markOne(row); }}
              >
                <span className="sn-ic"><Icon size={20} /></span>
                <div>
                  <h3>{row.title}</h3>
                  <p>{row.detail}</p>
                </div>
                <div className="sn-r">
                  <time dateTime={row.createdAt}>{formatStamp(row.createdAt)}</time>
                  <Link className="sn-open" to={row.href} onClick={() => markOne(row)}>Aç</Link>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="sn-empty"><b>Hələ bildiriş yoxdur</b>Yeni bildirişlər burada görünəcək.</div>
      )}
      <p className={`an-toast${toast ? ' show' : ''}`} role="status">{toast}</p>
    </AppShell>
  );
}
