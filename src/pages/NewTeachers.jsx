import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Plus, UserPlus } from 'lucide-react';
import AppShell from '../components/AppShell';
import API from '../api/axios';
import { isPractice, practiceAdminTeachers } from '../lib/practice';
import { errorMessage, formatDateTime, unwrapList } from '../lib/utils';

function displayName(teacher) {
  const name = `${teacher.firstName || ''} ${teacher.lastName || ''}`.trim();
  return name || teacher.fullName || teacher.email || 'Müəllim';
}

function isPending(teacher) {
  return (teacher.isAccessEnabled ?? teacher.IsAccessEnabled) === false;
}

function createdMs(teacher) {
  return new Date(teacher.createdAt || teacher.CreatedAt || 0).getTime() || 0;
}

export default function NewTeachers() {
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const run = async () => {
      setLoading(true);
      setError('');
      try {
        if (isPractice()) {
          setTeachers(practiceAdminTeachers());
          setLoading(false);
          return;
        }
        const res = await API.get('/Users', { params: { role: 'Teacher', includeDeleted: false } });
        setTeachers(unwrapList(res.data));
      } catch (err) {
        setTeachers([]);
        setError(errorMessage(err, 'Müəllimlər yüklənmədi.'));
      } finally {
        setLoading(false);
      }
    };
    run();
  }, []);

  const pending = useMemo(() => teachers.filter(isPending).sort((a, b) => createdMs(b) - createdMs(a)), [teachers]);
  const newest = useMemo(() => {
    const list = [...teachers].sort((a, b) => createdMs(b) - createdMs(a));
    return list.slice(0, 20);
  }, [teachers]);

  return (
    <AppShell title="Yeni müəllimlər">
      <div className="space-y-4 pb-24">
        <p className="rounded-[22px] bg-[#171a22] px-4 py-3 text-sm font-semibold leading-snug text-white/55 ring-1 ring-white/[0.06]">
          Yeni qeydiyyatlar və gözləyənlər burada görünür. Sətirə basanda müəllim kabineti açılır — müddət, Drive və giriş orada dəyişilir.
        </p>

        <Link
          to="/admin/teachers?new=1"
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#7c6aff] text-sm font-extrabold"
        >
          <Plus size={16} /> Müəllim qeydə al
        </Link>

        {error ? <p className="text-sm font-semibold text-[#ff8aa0]">{error}</p> : null}

        {loading ? <p className="text-sm text-white/40">Yüklənir...</p> : null}

        {!loading && pending.length ? (
          <section className="rounded-[28px] bg-[#171a22] p-4 ring-1 ring-white/[0.06]">
            <div className="flex items-end justify-between gap-3">
              <div>
                <h3 className="text-lg font-black">Gözləyənlər</h3>
                <p className="mt-0.5 text-sm font-semibold text-white/40">Girişi bağlı müəllimlər</p>
              </div>
              <p className="text-sm font-extrabold text-white/40">{pending.length}</p>
            </div>
            <ul className="mt-3 space-y-2">
              {pending.map((teacher) => (
                <TeacherRow key={teacher.id || teacher.Id} teacher={teacher} pending />
              ))}
            </ul>
          </section>
        ) : null}

        <section className="rounded-[28px] bg-[#171a22] p-4 ring-1 ring-white/[0.06]">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h3 className="text-lg font-black">Ən yeni qeydiyyatlar</h3>
              <p className="mt-0.5 text-sm font-semibold text-white/40">Yeni → köhnə</p>
            </div>
            <Link to="/admin/teachers" className="text-sm font-extrabold text-[#9d93ff]">
              Hamısı
            </Link>
          </div>
          {!loading && !newest.length ? (
            <p className="mt-3 rounded-[22px] bg-[#12141a] px-3 py-6 text-center text-sm font-semibold text-white/40">
              Hələ müəllim yoxdur.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {newest.map((teacher) => (
                <TeacherRow key={teacher.id || teacher.Id} teacher={teacher} pending={isPending(teacher)} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}

function TeacherRow({ teacher, pending }) {
  const id = teacher.id ?? teacher.Id;
  const name = displayName(teacher);
  const at = teacher.createdAt || teacher.CreatedAt;
  return (
    <li>
      <Link
        to={`/admin/teachers?id=${encodeURIComponent(id)}`}
        className="flex items-center gap-3 rounded-[22px] bg-[#12141a] px-3 py-3 ring-1 ring-transparent transition hover:ring-white/10"
      >
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#7c6aff]/20 text-[#b4abff]">
          <UserPlus size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-extrabold">{name}</p>
          <p className="text-sm font-semibold text-white/40">
            {pending ? 'Giriş bağlıdır' : 'Aktiv'}
            {at ? ` · ${formatDateTime(at)}` : ''}
          </p>
        </div>
        <ChevronRight size={16} className="shrink-0 text-white/30" />
      </Link>
    </li>
  );
}
