import { useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Lock, MapPin, Search, Unlock } from 'lucide-react';
import AppShell from '../components/AppShell';
import Header from '../components/home/Header';
import ExamCard from '../components/ExamCard';
import { AuthContext } from '../context/AuthContext';
import { fetchMarketplaceTeachers, fetchPublicExamsForTeacher, fetchTeacherPublicProfile } from '../lib/examApi';
import { examVisibility } from '../lib/examVisibility';
import { localDb } from '../lib/localDb';
import { canEnterExam } from '../lib/teacherAccess';
import {
  emptyTeacherSearch,
  filterSortTeachers,
  teacherSearchActive,
  uniqueRegions,
  uniqueTeacherSubjects,
} from '../lib/teacherMarketplace';
import { examRetakeReady, isExamEnded, isExamScheduled } from '../lib/utils';
import './browseTeachers.css';

const SORTS = [
  { id: 'rank', label: 'Həftəlik + orta' },
  { id: 'avg', label: 'Orta uğur' },
  { id: 'open', label: 'Açıq imtahan' },
  { id: 'name', label: 'Ad' },
];

function initialsOf(name) {
  const parts = String(name || 'M').trim().split(/\s+/).filter(Boolean);
  const letters = parts.slice(0, 2).map((part) => part.charAt(0)).join('');
  return (letters || 'M').toUpperCase();
}

function TeacherCard({ teacher, followed, onOpen }) {
  const avg = teacher.avgScore ? `${Math.round(teacher.avgScore)}%` : '—';
  const openCount = Number(teacher.publicExamCount) || 0;
  return (
    <button type="button" className="tf-card" onClick={onOpen}>
      <div className="tf-head">
        <span className="tf-av" aria-hidden="true">{initialsOf(teacher.fullName)}</span>
        <div>
          <h3>{teacher.fullName}</h3>
          <p><MapPin size={16} />{teacher.position || 'Bölgə yoxdur'}</p>
        </div>
      </div>
      {(teacher.subjects || []).length ? (
        <div className="tf-chs">
          {teacher.subjects.map((subject) => <span key={subject}>{subject}</span>)}
        </div>
      ) : null}
      {teacher.bio ? <p className="tf-about">{teacher.bio}</p> : null}
      <div className="tf-ms">
        <div><b>{teacher.weeklyExamCount || 0}</b><small>Həftəlik quiz</small></div>
        <div><b>{avg}</b><small>Orta uğur</small></div>
        <div><b>{openCount}</b><small>Açıq imtahan</small></div>
      </div>
      <div className="tf-foot">
        <span className="free">
          {openCount ? `${openCount} açıq imtahan · pulsuz` : 'Açıq imtahan yoxdur'}
          {followed ? ' · izlənilir' : ''}
        </span>
        <span className="go">Profilə bax <ArrowRight size={18} /></span>
      </div>
    </button>
  );
}

export default function BrowseTeachers({ embedded = false }) {
  const { id } = useParams();
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [teachers, setTeachers] = useState([]);
  const [profile, setProfile] = useState(null);
  const [exams, setExams] = useState([]);
  const [query, setQuery] = useState(() => params.get('q') || '');
  const [region, setRegion] = useState('all');
  const [subject, setSubject] = useState('all');
  const [sortBy, setSortBy] = useState('rank');
  const [dir, setDir] = useState('desc');
  const [applied, setApplied] = useState(() => ({
    ...emptyTeacherSearch(),
    query: params.get('q') || '',
    sortBy: 'rank',
    dir: 'desc',
  }));
  const [loading, setLoading] = useState(true);
  const [savedIds, setSavedIds] = useState([]);
  const followed = user?.id ? localDb.followedTeacherIds(user.id) : [];
  const listPath = embedded ? '/student/teachers' : '/teachers';

  const load = async () => {
    setLoading(true);
    try {
      const list = await fetchMarketplaceTeachers();
      setTeachers(list);
      if (id) {
        if (user?.role === 'Student' && user.id) localDb.followTeacher(user.id, id);
        const [publicExams, row] = await Promise.all([
          fetchPublicExamsForTeacher(id),
          fetchTeacherPublicProfile(id, list).catch(() => list.find((t) => String(t.id) === String(id)) || null),
        ]);
        setExams(publicExams);
        setProfile(row);
      } else {
        setExams([]);
        setProfile(null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.id, id]);

  useEffect(() => {
    const next = params.get('q');
    if (!next) return;
    setQuery(next);
    setApplied((prev) => ({ ...prev, query: next }));
  }, [params]);

  useEffect(() => {
    setSavedIds(localDb.getSavedExams(user?.id).map((exam) => String(exam.id)));
  }, [user?.id]);

  const filtered = useMemo(
    () => filterSortTeachers(teachers, applied),
    [teachers, applied],
  );
  const regions = useMemo(() => uniqueRegions(teachers), [teachers]);
  const subjects = useMemo(() => uniqueTeacherSubjects(teachers), [teachers]);
  const listedTeacher = teachers.find((t) => String(t.id) === String(id));
  const selected = listedTeacher || profile
    ? {
      ...(listedTeacher || {}),
      ...(profile || {}),
      weeklyExamCount: listedTeacher?.weeklyExamCount ?? profile?.weeklyExamCount ?? 0,
      avgScore: listedTeacher?.avgScore ?? profile?.avgScore ?? 0,
      publicExamCount: listedTeacher?.publicExamCount ?? profile?.publicExamCount ?? exams.length,
      subjects: [...new Set([...(listedTeacher?.subjects || []), ...(profile?.subjects || [])].filter(Boolean))],
      bio: profile?.bio || listedTeacher?.bio || '',
    }
    : (id ? { id, fullName: 'Müəllim' } : null);
  const filteredOn = teacherSearchActive(applied);

  const applySearch = (event) => {
    event.preventDefault();
    setApplied({ query, region, subject, sortBy, dir });
  };

  const clearFilters = () => {
    setQuery('');
    setRegion('all');
    setSubject('all');
    setSortBy('rank');
    setDir('desc');
    setApplied({ ...emptyTeacherSearch(), sortBy: 'rank', dir: 'desc' });
  };

  const openExam = (exam) => {
    if (isExamScheduled(exam)) return;
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(`/student/exams/${exam.id}?basla=1`)}`);
      return;
    }
    if (!canEnterExam(user, exam)) return;
    if (user?.role === 'Student' || user?.practice) {
      if (isExamEnded(exam)) {
        navigate(`/student/exams/${exam.id}/review`);
        return;
      }
      navigate(`/student/exams/${exam.id}?basla=1`);
      return;
    }
    navigate(`/login?next=${encodeURIComponent(`/student/exams/${exam.id}?basla=1`)}`);
  };

  const list = (
    <div className="tf-pg">
      <h1>Müəllim tap</h1>
      <p className="tf-lead">Müəllimləri bölgə və fənnə görə süzün.</p>

      <section className="tf-note" aria-label="Qiymət məlumatı">
        <p>
          <span className="ic g"><Unlock size={19} /></span>
          Açıq imtahanlar pulsuzdur.
        </p>
        <p>
          <span className="ic"><Lock size={19} /></span>
          Özəl imtahanlar yalnız o müəllimin şagirdləri üçündür — tələbə ödəniş etmir.
        </p>
      </section>

      <form className="tf-flt" onSubmit={applySearch} role="search">
        <label className="tf-srch">
          <Search size={22} />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ad, bölgə, fənn…"
            aria-label="Ad, bölgə, fənn"
            autoComplete="off"
          />
        </label>
        <div className="tf-g2">
          <div className="tf-sel">
            <label htmlFor="tf-region">Bölgə</label>
            <select id="tf-region" value={region} onChange={(e) => setRegion(e.target.value)}>
              <option value="all">Hamısı</option>
              {regions.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>
          <div className="tf-sel">
            <label htmlFor="tf-subject">Fənn</label>
            <select id="tf-subject" value={subject} onChange={(e) => setSubject(e.target.value)}>
              <option value="all">Hamısı</option>
              {subjects.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>
        </div>
        <div className="tf-g3">
          <div className="tf-sel">
            <label htmlFor="tf-sort">Sıralama</label>
            <select id="tf-sort" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              {SORTS.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
            </select>
          </div>
          <div className="tf-dir" role="radiogroup" aria-label="Sıralama istiqaməti">
            <label>
              <input type="radio" name="tf-dir" value="desc" checked={dir === 'desc'} onChange={() => setDir('desc')} />
              <span>Azalan</span>
            </label>
            <label>
              <input type="radio" name="tf-dir" value="asc" checked={dir === 'asc'} onChange={() => setDir('asc')} />
              <span>Artan</span>
            </label>
          </div>
        </div>
        <button className="tf-btn" type="submit"><Search size={20} /> Axtar</button>
      </form>

      <div className="tf-rh">
        <b>{loading ? 'Yüklənir...' : `${filtered.length} müəllim`}</b>
        {filteredOn ? <button className="tf-lk" type="button" onClick={clearFilters}>Filtrləri təmizlə</button> : null}
      </div>

      <div className="tf-grid" aria-live="polite">
        {!loading && !filtered.length ? (
          <div className="tf-nil">
            <b>Müəllim tapılmadı</b>
            Filtrləri dəyişin və ya axtarışı təmizləyin.
          </div>
        ) : null}
        {filtered.map((teacher) => (
          <TeacherCard
            key={teacher.id}
            teacher={teacher}
            followed={followed.includes(String(teacher.id))}
            onOpen={() => navigate(`${listPath}/${teacher.id}`)}
          />
        ))}
      </div>
    </div>
  );

  const detail = (
    <div className="tf-pg">
      <button type="button" className="tf-back" onClick={() => navigate(listPath)}>
        <ArrowLeft size={18} /> Müəllim tap
      </button>
      <div className="tf-profile">
        <span className="tf-av" aria-hidden="true">{initialsOf(selected?.fullName)}</span>
        <div>
          <h2>{selected?.fullName || 'Müəllim'}</h2>
          <p>
            {selected?.position || 'Bölgə göstərilməyib'}
            {selected?.subjects?.length ? ` · ${selected.subjects.join(', ')}` : ''}
          </p>
        </div>
      </div>
      {selected?.bio ? <p className="tf-about" style={{ marginTop: 16 }}>{selected.bio}</p> : null}
      <div className="tf-ms" style={{ marginTop: 16 }}>
        <div><b>{selected?.weeklyExamCount ?? 0}</b><small>Həftəlik quiz</small></div>
        <div><b>{selected?.avgScore ? `${Math.round(selected.avgScore)}%` : '—'}</b><small>Orta uğur</small></div>
        <div><b>{selected?.publicExamCount ?? exams.length}</b><small>Açıq imtahan</small></div>
      </div>
      <section className="tf-exams">
        <h3>Açıq imtahanlar</h3>
        {loading ? <p className="tf-lead">Yüklənir...</p> : null}
        {!loading && !exams.length ? (
          <div className="tf-nil">
            <b>Açıq imtahan yoxdur</b>
            Bu müəllim hələ ictimai imtahan dərc etməyib.
          </div>
        ) : (
          <div className="tf-exam-grid">
            {exams.map((exam) => {
              const locked = examVisibility(exam) === 'private' && !canEnterExam(user, exam);
              return (
                <ExamCard
                  key={exam.id}
                  paper
                  exam={exam}
                  locked={locked}
                  actionLabel={
                    locked
                      ? 'Yalnız öz şagirdləri'
                      : (user?.role === 'Student' || user?.practice ? 'İmtahana başla' : 'Daxil olub bax')
                  }
                  saved={savedIds.includes(String(exam.id))}
                  onToggleSave={user?.role === 'Student' || user?.practice ? (item) => {
                    const next = localDb.toggleSavedExam(user.id, item);
                    setSavedIds(next.map((row) => String(row.id)));
                  } : undefined}
                  onRetake={
                    (user?.role === 'Student' || user?.practice) && examRetakeReady(exam) && canEnterExam(user, exam)
                      ? () => navigate(`/student/exams/${exam.id}?yeniden=1&basla=1`)
                      : undefined
                  }
                  onOpen={isExamScheduled(exam) || locked ? undefined : () => openExam(exam)}
                />
              );
            })}
          </div>
        )}
      </section>
    </div>
  );

  const body = id ? detail : list;

  if (embedded) {
    return <AppShell tone="paper" title={id ? (selected?.fullName || 'Müəllim') : 'Müəllim tap'}>{body}</AppShell>;
  }

  return (
    <div className="tf-page epn-page">
      <Header />
      {body}
    </div>
  );
}
