import { useContext, useEffect, useMemo, useState } from 'react';
import { BookOpen, Download, GraduationCap, Info, Megaphone, Trophy, Upload, UserCheck, Users } from 'lucide-react';
import AppShell from '../components/AppShell';
import { Skeleton } from '../components/ui';
import { fetchGroupsForTeacher } from '../lib/examApi';
import { AuthContext } from '../context/AuthContext';
import { unwrapList } from '../lib/utils';
import API from '../api/axios';
import {
  difficultyLabelAz,
  memorizeRepublicPlan,
  patchRepublicWinner,
  republicAdminExams,
  republicMonthLabel,
  republicMonthList,
  republicNextMonthKey,
  republicPlan,
  republicResults,
  republicTopicOptions,
  republicWinners,
  saveRepublicPlan,
  winnerSlotsFor,
} from '../lib/republicExam';
import { practiceAdminStudents, practiceAdminTeachers, PRACTICE_TEACHER_ID } from '../lib/practice';
import { sendUrgentBroadcast } from '../lib/urgentBroadcast';
import { publishUrgentHub } from '../lib/pushNotify';

function isActiveStudent(u) {
  if (u.isDeleted) return false;
  const enabled = u.isAccessEnabled ?? u.IsAccessEnabled;
  return enabled !== false;
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || 'A') + (parts[1]?.[0] || '')).toUpperCase();
}

function Seg({ name, options, value, onChange }) {
  return (
    <div className="ad-seg" role="radiogroup">
      {options.map(([id, label]) => (
        <label key={id}>
          <input type="radio" name={name} checked={String(value) === String(id)} onChange={() => onChange(id)} />
          <span>{label}</span>
        </label>
      ))}
    </div>
  );
}

function csvFile(name, rows) {
  const text = `\ufeff${rows.map((row) => row.map((cell) => {
    const value = String(cell ?? '');
    return /[;"\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  }).join(';')).join('\r\n')}`;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function minutesOf(row) {
  const seconds = Number(row.durationSeconds);
  if (!Number.isFinite(seconds)) return '—';
  return `${Math.max(1, Math.round(seconds / 60))} dəq`;
}

export default function AdminDashboard() {
  const { user } = useContext(AuthContext);
  const nextMonth = republicNextMonthKey();
  const topics = republicTopicOptions();
  const [teachers, setTeachers] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [teacherGroups, setTeacherGroups] = useState({});
  const [plan, setPlan] = useState(() => republicPlan(nextMonth));
  const [tick, setTick] = useState(0);
  const [urgentText, setUrgentText] = useState('');
  const [showTeachers, setShowTeachers] = useState(false);
  const [quizReady, setQuizReady] = useState(false);
  const [confirmSend, setConfirmSend] = useState(false);
  const [sendingUrgent, setSendingUrgent] = useState(false);
  const [toast, setToast] = useState('');
  const [republicMonth, setRepublicMonth] = useState(() => {
    const list = republicMonthList();
    return list.find((month) => republicResults(month).length) || list[0] || '';
  });
  const [nameQuery, setNameQuery] = useState('');
  const [showAllRows, setShowAllRows] = useState(false);

  const patchPlan = (patch) => {
    setQuizReady(false);
    setPlan(saveRepublicPlan(nextMonth, { ...patch, memorizedAt: '' }));
  };

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (user?.practice && !plan.pdfArrived) {
      setPlan(saveRepublicPlan(nextMonth, { pdfArrived: true, pdfName: 'Respublika sınağı.pdf' }));
    }
  }, [user?.practice, nextMonth, plan.pdfArrived]);

  useEffect(() => {
    const run = async () => {
      if (user?.practice) {
        const teacherList = practiceAdminTeachers();
        setTeachers(teacherList);
        setStudents(practiceAdminStudents());
        setTeacherGroups({
          [PRACTICE_TEACHER_ID]: [{ id: 'practice-group', name: 'Məşq qrupu', number: '11A' }],
        });
        setLoading(false);
        return;
      }
      try {
        const [teacherRes, studentRes] = await Promise.all([
          API.get('/Users', { params: { role: 'Teacher', includeDeleted: false } }),
          API.get('/Users', { params: { role: 'Student', includeDeleted: false } }),
        ]);
        const teacherList = unwrapList(teacherRes.data);
        setTeachers(teacherList);
        setStudents(unwrapList(studentRes.data));
        const groupMap = {};
        await Promise.all(teacherList.map(async (teacher) => {
          const id = teacher.id ?? teacher.Id;
          if (!id) return;
          try {
            groupMap[id] = await fetchGroupsForTeacher(id);
          } catch {
            groupMap[id] = [];
          }
        }));
        setTeacherGroups(groupMap);
      } catch {
        setTeachers([]);
        setStudents([]);
      }
      setLoading(false);
    };
    run();
  }, [user?.practice]);

  const activeStudents = students.filter(isActiveStudent);
  const activeTeachers = teachers.filter((t) => (t.isAccessEnabled ?? t.IsAccessEnabled) !== false);
  const exams = useMemo(() => republicAdminExams(), [tick, plan]);

  const onPdf = (file) => {
    if (!file) return;
    if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) {
      setToast('Yalnız PDF faylı seçin');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPlan(saveRepublicPlan(nextMonth, {
        pdfArrived: true,
        pdfName: file.name,
        pdfDataUrl: String(reader.result || ''),
        memorizedAt: '',
      }));
    };
    reader.readAsDataURL(file);
  };

  const sendUrgent = async () => {
    const text = urgentText;
    setConfirmSend(false);
    const row = sendUrgentBroadcast(text, user);
    if (!row) return;
    setUrgentText('');
    setSendingUrgent(true);
    try {
      await publishUrgentHub(text, user);
      setToast('Mesaj hamıya göndərildi');
    } catch {
      setToast('Yazıldı. Telefon bildirişi üçün serverə çatmadı — daxil olanda görünəcək.');
    } finally {
      setSendingUrgent(false);
    }
  };

  const monthRows = republicResults(republicMonth);
  const places = winnerSlotsFor(monthRows.length);
  const photoById = Object.fromEntries(republicWinners(republicMonth).map((row) => [String(row.userId), row.photo || '']));
  const allMonths = republicMonthList();
  const allParticipants = allMonths.flatMap((month) => republicResults(month).map((row) => ({ ...row, month })));
  const uniquePeople = new Set(allParticipants.map((row) => String(row.userId))).size;
  const filteredRows = monthRows.filter((row) => String(row.fullName || '').toLocaleLowerCase('az').includes(nameQuery.trim().toLocaleLowerCase('az')));
  const shownRows = showAllRows ? filteredRows : filteredRows.slice(0, 10);
  const shownTeachers = showTeachers ? activeTeachers : activeTeachers.slice(0, 6);
  const pdfReady = Boolean(plan.pdfArrived || plan.pdfDataUrl);
  const canSendQuiz = quizReady && pdfReady && !plan.memorizedAt;

  const participantLine = (row, index) => [
    index + 1,
    row.fullName || '',
    row.teacherName || '',
    row.grade || row.cls || '',
    `${row.percent ?? 0}%`,
    row.correct ?? '',
    row.total ?? '',
    minutesOf(row),
  ];

  const stats = [
    { icon: BookOpen, label: 'İmtahanlar', value: exams.length },
    { icon: GraduationCap, label: 'Müəllimlər', value: activeTeachers.length },
    { icon: UserCheck, label: 'Aktiv tələbələr', value: activeStudents.length, red: true },
    { icon: Users, label: 'Bütün tələbələr', value: students.length },
  ];

  const pdfNote = plan.memorizedAt
    ? 'Növbəti imtahan ayın sonunda paylaşılacaq.'
    : !quizReady && !pdfReady
      ? 'Əvvəlcə quiz əldə edin və PDF yükləyin. Göndərilmədən paylaşılmır.'
      : !quizReady
        ? 'Göndərmək üçün quiz əldə edin.'
        : !pdfReady
          ? 'Göndərmək üçün PDF yükləyin.'
          : 'Hazırdır. Göndərilmədən paylaşılmır.';

  return (
    <AppShell tone="paper" title="Ev">
      <span className="ad-role">Admin</span>
      {loading ? (
        <div className="ad-stats">
          <Skeleton className="h-36 rounded-[22px]" />
          <Skeleton className="h-36 rounded-[22px]" />
          <Skeleton className="h-36 rounded-[22px]" />
          <Skeleton className="h-36 rounded-[22px]" />
        </div>
      ) : (
        <>
          <section className="ad-stats" aria-label="Ümumi göstəricilər">
            {stats.map((row) => {
              const Icon = row.icon;
              return (
                <article key={row.label} className="ad-sc">
                  <span className={`ad-ic${row.red ? ' r' : ''}`}><Icon size={22} /></span>
                  <div>
                    <small>{row.label}</small>
                    <b>{row.value}</b>
                  </div>
                </article>
              );
            })}
          </section>

          <section className="ad-card ad-urgent">
            <h2><Megaphone size={22} /> Təcili mesaj</h2>
            <p>Göndərəndə telefon bildirişi gedir — proqram bağlı olsa belə. İstifadəçi bir dəfə «Bildirişi aç» basmış olmalıdır. Daxil olanda da pəncərə çıxır.</p>
            <textarea
              maxLength={800}
              value={urgentText}
              aria-label="Təcili mesaj"
              placeholder="Məsələn: Bu gün saat 20:00-da sistem yenilənəcək..."
              onChange={(e) => setUrgentText(e.target.value.slice(0, 800))}
            />
            <div className="ad-ur">
              <span>{urgentText.length}/800</span>
              <button type="button" className="ad-btn" disabled={!urgentText.trim() || sendingUrgent} onClick={() => setConfirmSend(true)}>
                Hamıya göndər
              </button>
            </div>
          </section>

          <section className="ad-card">
            <div className="ad-sh">
              <div>
                <h2>Müəllimlər və qruplar</h2>
                <p>Baza üzrə</p>
              </div>
            </div>
            {shownTeachers.length ? <ul className="ad-rows">
              {shownTeachers.map((teacher) => {
                const id = teacher.id ?? teacher.Id;
                const name = teacher.fullName || teacher.FullName || teacher.email;
                const groups = teacherGroups[id] || [];
                return (
                  <li key={id} className="ad-row">
                    <span className="ad-av" aria-hidden="true">{initials(name)}</span>
                    <div className="ad-who">
                      <h3>{name}</h3>
                      <p>{groups.map((g) => g.name || g.number).filter(Boolean).join(', ') || 'Qrup yoxdur'}</p>
                    </div>
                    <span className="ad-n">{groups.length} qrup</span>
                  </li>
                );
              })}
            </ul> : <div className="ad-empty"><b>Müəllim yoxdur</b></div>}
            {activeTeachers.length > 6 ? (
              <button type="button" className="ad-pill ad-more" onClick={() => setShowTeachers((value) => !value)}>
                {showTeachers ? 'Daha az göstər' : `Hamısını göstər (${activeTeachers.length})`}
              </button>
            ) : null}
          </section>

          <section className="ad-card">
            <div className="ad-sh">
              <div>
                <h2>Sınağın çətinliyi</h2>
                <p className="ad-sub">Respublika sınağı · {republicMonthLabel(nextMonth)}</p>
              </div>
              <span className="ad-chip">İndi: {difficultyLabelAz(plan.difficulty)}</span>
            </div>
            <p className="ad-lead">Sual sayı, mövzu aralığı və dərəcəni siz seçirsiniz. PDF əvvəlcədən gəlir — baxıb göndərin, növbəti imtahan ayın sonunda paylaşılır.</p>
            <span className="ad-lbl">Çətinlik</span>
            <Seg name="diff" options={[['asan', 'Asan'], ['orta', 'Orta'], ['çətin', 'Çətin']]} value={plan.difficulty} onChange={(id) => patchPlan({ difficulty: id })} />
            <span className="ad-lbl">Dərəcə</span>
            <Seg name="cls" options={[['9', '9'], ['10', '10'], ['11', '11']]} value={plan.grade} onChange={(id) => patchPlan({ grade: id })} />
            <span className="ad-lbl">Sual sayı</span>
            <Seg name="cnt" options={[['20', '20'], ['25', '25'], ['30', '30'], ['40', '40']]} value={String(plan.questionCount)} onChange={(id) => patchPlan({ questionCount: Number(id) })} />
            <span className="ad-lbl">Mövzu aralığı</span>
            <div className="ad-two">
              <label className="ad-sel">
                <p>Başlanğıc</p>
                <select aria-label="Başlanğıc mövzu" value={plan.topicFrom} onChange={(e) => {
                  const from = Number(e.target.value);
                  patchPlan({ topicFrom: from, topicTo: Math.max(from, Number(plan.topicTo) || 0) });
                }}>
                  {topics.map((topic, index) => <option key={`from-${topic}`} value={index}>{topic}</option>)}
                </select>
              </label>
              <label className="ad-sel">
                <p>Son</p>
                <select aria-label="Son mövzu" value={plan.topicTo} onChange={(e) => {
                  const to = Number(e.target.value);
                  patchPlan({ topicTo: to, topicFrom: Math.min(to, Number(plan.topicFrom) || 0) });
                }}>
                  {topics.map((topic, index) => <option key={`to-${topic}`} value={index}>{topic}</option>)}
                </select>
              </label>
            </div>
            <button type="button" className="ad-btn ad-get" onClick={() => { setQuizReady(true); setToast('Quiz əldə edildi'); }}>
              Quiz əldə et
            </button>
            {quizReady ? (
              <div className="ad-qres">
                <b>Quiz seçildi:</b>
                <span>{plan.questionCount} sual</span>
                <span>{plan.grade}-ci sinif</span>
                <span>{difficultyLabelAz(plan.difficulty)}</span>
                <span>{topics[plan.topicFrom] || ''} → {topics[plan.topicTo] || ''}</span>
              </div>
            ) : null}
            <div className={`ad-pdf${pdfReady ? ' ok' : ''}`}>
              <h3>{pdfReady ? 'PDF hazırdır' : 'PDF gözlənilir'}</h3>
              <p>{pdfReady ? plan.pdfName : 'Növbəti ayın respublika PDF-i'}</p>
              <div className="ad-ab">
                <label className="ad-pill">
                  <Upload size={18} /> PDF yüklə
                  <input type="file" accept="application/pdf,.pdf" hidden onChange={(e) => onPdf(e.target.files?.[0])} />
                </label>
                <button
                  type="button"
                  className="ad-btn"
                  disabled={!canSendQuiz}
                  onClick={() => {
                    setPlan(memorizeRepublicPlan(nextMonth));
                    setQuizReady(false);
                    setTick((n) => n + 1);
                    setToast('Respublika sınağı göndərildi. Ayın sonunda paylaşılacaq.');
                  }}
                >
                  {plan.memorizedAt ? 'Göndərildi' : 'Göndər'}
                </button>
              </div>
              <p className="ad-nt">{pdfNote}</p>
            </div>
          </section>

          <section className="ad-card">
            <div className="ad-sh">
              <div>
                <h2>Respublika sınağı qalibləri</h2>
                <p>{republicMonthLabel(republicMonth)}</p>
              </div>
              <label className="ad-sel ad-date">
                <p>Tarix</p>
                <select aria-label="Respublika sınağı tarixi" value={republicMonth} onChange={(e) => { setRepublicMonth(e.target.value); setNameQuery(''); setShowAllRows(false); }}>
                  {allMonths.map((month) => (
                    <option key={month} value={month}>
                      {republicMonthLabel(month)}{republicResults(month).length ? '' : ' (iştirakçı yoxdur)'}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="ad-note"><Trophy size={18} /><span>Yer sayı iştirakçıya görədir: {places}</span></p>
            <p className="ad-note"><Info size={18} /><span>Şəkil ana səhifədə müəllim adı ilə görünür.</span></p>
            <div className="ad-stats ad-stats3">
              <article className="ad-sc"><span className="ad-ic"><Users size={22} /></span><div><small>Bu yarışda iştirakçı</small><b>{monthRows.length}</b></div></article>
              <article className="ad-sc"><span className="ad-ic r"><BookOpen size={22} /></span><div><small>Qalib yer sayı</small><b>{places}</b></div></article>
              <article className="ad-sc"><span className="ad-ic"><UserCheck size={22} /></span><div><small>Bütün yarışlarda adam sayı</small><b>{uniquePeople}</b><em>cəmi iştirak: {allParticipants.length}</em></div></article>
            </div>
            <div className="ad-ex">
              <button type="button" className="ad-pill" disabled={!monthRows.length} onClick={() => { csvFile(`Respublika_${republicMonth}_siyahi.csv`, [['Yer', 'Ad və soyad', 'Müəllim', 'Sinif', 'Nəticə (%)', 'Düzgün cavab', 'Sual sayı', 'Müddət (dəq)'], ...monthRows.map(participantLine)]); setToast('CSV faylı yükləndi'); }}>
                <Download size={18} /> Bu yarışın siyahısı · CSV
              </button>
              <button type="button" className="ad-pill" onClick={() => { csvFile('Respublika_butun_yarislar_siyahi.csv', [['Yarış', 'Yer', 'Ad və soyad', 'Müəllim', 'Sinif', 'Nəticə (%)', 'Düzgün cavab', 'Sual sayı', 'Müddət (dəq)'], ...allParticipants.map((row) => {
                const place = republicResults(row.month).findIndex((item) => item.userId === row.userId);
                return [republicMonthLabel(row.month), ...participantLine(row, Math.max(0, place))];
              })]); setToast('CSV faylı yükləndi'); }}>
                <Download size={18} /> Bütün yarışların siyahısı · CSV
              </button>
              <button type="button" className="ad-pill" onClick={() => { csvFile('Respublika_say_hesabati.csv', [['Yarış', 'İştirakçı sayı'], ...allMonths.map((month) => [republicMonthLabel(month), republicResults(month).length]), [], ['Cəmi iştirak (bütün yarışlar)', allParticipants.length], ['Adam sayı (fərqli şəxs)', uniquePeople]]); setToast('CSV faylı yükləndi'); }}>
                <Download size={18} /> Say hesabatı · CSV
              </button>
            </div>
            {monthRows.length ? (
              <ul className="ad-win">
                {monthRows.slice(0, places).map((row, index) => (
                  <li key={row.userId} className="ad-wc">
                    <span className={`ad-rk${index < 3 ? ` p${index + 1}` : ''}`}>{index + 1}</span>
                    <div>
                      <h3>{row.fullName}</h3>
                      <p>{row.teacherName || 'Müəllim yoxdur'}{row.grade || row.cls ? ` · ${row.grade || row.cls}-ci sinif` : ''}</p>
                    </div>
                    <b>{row.percent}%</b>
                    <label className="ad-photo">
                      {photoById[String(row.userId)] ? 'Şəkil var' : 'Şəkil'}
                      <input type="file" accept="image/*" hidden onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          patchRepublicWinner(republicMonth, { ...row, month: republicMonth, photo: String(reader.result || '') });
                          setTick((n) => n + 1);
                        };
                        reader.readAsDataURL(file);
                      }} />
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="ad-empty"><b>Bu ay qalib yoxdur</b>Bu yarışda hələ iştirakçı yoxdur.</div>
            )}
            <div className="ad-tbar">
              <h3>İştirakçı siyahısı</h3>
              <input className="ad-srch" type="search" placeholder="Ad ilə axtar" aria-label="Ad ilə axtar" value={nameQuery} disabled={!monthRows.length} onChange={(e) => { setNameQuery(e.target.value); setShowAllRows(false); }} />
            </div>
            {monthRows.length ? (
              filteredRows.length ? (
                <div className="ad-tw">
                  <table>
                    <thead>
                      <tr><th>Yer</th><th>Ad və soyad</th><th>Müəllim</th><th>Sinif</th><th>Nəticə</th><th>Düzgün</th><th>Müddət</th></tr>
                    </thead>
                    <tbody>
                      {shownRows.map((row) => {
                        const index = monthRows.findIndex((item) => item.userId === row.userId);
                        const percent = Number(row.percent) || 0;
                        return (
                          <tr key={row.userId}>
                            <td><span className={`ad-rk${index < 3 ? ` p${index + 1}` : ''}`}>{index + 1}</span></td>
                            <td><b>{row.fullName}</b></td>
                            <td>{row.teacherName || '—'}</td>
                            <td>{row.grade || row.cls || '—'}</td>
                            <td><div className="ad-sb"><div className="ad-pb"><i style={{ width: `${percent}%` }} /></div><b>{percent}%</b></div></td>
                            <td>{row.correct ?? '—'} / {row.total ?? '—'}</td>
                            <td>{minutesOf(row)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : <div className="ad-empty"><b>Heç nə tapılmadı</b>Başqa ad yazın.</div>
            ) : null}
            {filteredRows.length > 10 ? (
              <button type="button" className="ad-pill ad-more" onClick={() => setShowAllRows((value) => !value)}>
                {showAllRows ? 'Daha az göstər' : `Hamısını göstər (${filteredRows.length})`}
              </button>
            ) : null}
          </section>
        </>
      )}

      {confirmSend ? (
        <div className="cb-dlg" onClick={(e) => { if (e.target === e.currentTarget) setConfirmSend(false); }}>
          <div className="gp-sheet">
            <div className="cb-dlg-h"><h2>Hamıya göndərilsin?</h2></div>
            <p className="gp-hint">Mesaj bütün müəllim və tələbələrə telefon bildirişi kimi göndəriləcək. Bu əməliyyat geri qaytarıla bilməz.</p>
            <div className="cb-dlg-f">
              <button type="button" className="cb-no" onClick={() => setConfirmSend(false)}>Ləğv et</button>
              <button type="button" className="cb-go" onClick={sendUrgent}>Göndər</button>
            </div>
          </div>
        </div>
      ) : null}
      <p className={`an-toast${toast ? ' show' : ''}`} role="status">{toast}</p>
    </AppShell>
  );
}
