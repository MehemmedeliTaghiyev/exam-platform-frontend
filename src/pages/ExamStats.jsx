import { useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Download, HelpCircle, Percent, TrendingUp, Users, X } from 'lucide-react';
import AppShell from '../components/AppShell';
import { AuthContext } from '../context/AuthContext';
import { deleteExam, fetchExam, fetchExamSubmissions, fetchQuestionDifficulty, fetchQuestions } from '../lib/examApi';
import { buildExamStats } from '../lib/stats';
import { errorMessage, isAiEnabled } from '../lib/utils';
import { localDb } from '../lib/localDb';
import { recordAiUsage } from '../lib/aiUsage';

const LEVEL = { asan: 'Asan', orta: 'Orta', cetin: 'Çətin' };

export default function ExamStats() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);
  const aiOn = isAiEnabled(user) || localDb.getTeacherAi(user?.id);
  const [exam, setExam] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [questions, setQuestions] = useState([]);
  const [submissions, setSubmissions] = useState([]);
  const [difficultyRows, setDifficultyRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sortBy, setSortBy] = useState('n');
  const [toast, setToast] = useState('');

  useEffect(() => {
    const run = async () => {
      setLoading(true);
      setError('');
      try {
        const [e, q, s, d] = await Promise.all([
          fetchExam(id),
          fetchQuestions(id),
          fetchExamSubmissions(id),
          fetchQuestionDifficulty(id),
        ]);
        setExam(e);
        setQuestions(q);
        setSubmissions(s);
        setDifficultyRows(d);
      } catch (err) {
        setError(errorMessage(err, 'Statistika yüklənmədi.'));
      } finally {
        setLoading(false);
      }
      if (aiOn && user?.id) {
        const stamp = `ai_diff_${id}_${new Date().toISOString().slice(0, 10)}`;
        if (!sessionStorage.getItem(stamp)) {
          sessionStorage.setItem(stamp, '1');
          recordAiUsage(user.id, 'difficulty');
        }
      }
    };
    run();
  }, [id]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const stats = useMemo(
    () => buildExamStats(exam, questions, submissions, difficultyRows),
    [exam, questions, submissions, difficultyRows],
  );
  const questionCount = questions.length || Number(exam?.totalQuestions) || stats.difficulty.length || 0;
  const has = stats.participants > 0;
  const title = exam?.title || `İmtahan #${id}`;
  const questionsView = useMemo(() => {
    const rows = stats.difficulty.map((q) => {
      const asked = Number(q.asked) || 0;
      const wrong = Number(q.wrongCount) || 0;
      const rate = asked ? Math.round(((asked - Math.min(wrong, asked)) / asked) * 100) : null;
      const lv = rate == null ? null : rate >= 70 ? 'asan' : rate >= 40 ? 'orta' : 'cetin';
      return { n: q.index, rate, lv };
    });
    if (sortBy === 'hard') {
      rows.sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101) || a.n - b.n);
    } else {
      rows.sort((a, b) => a.n - b.n);
    }
    return rows;
  }, [stats.difficulty, sortBy]);
  const chartRows = useMemo(
    () => stats.scores
      .slice()
      .sort((a, b) => new Date(a.submittedAt || 0) - new Date(b.submittedAt || 0)),
    [stats.scores],
  );
  const passCount = stats.scores.filter((row) => Number(row.percent) >= 50).length;
  const rated = questionsView.filter((q) => q.rate != null);
  const hardest = rated.slice().sort((a, b) => a.rate - b.rate)[0];
  const easiest = rated.slice().sort((a, b) => b.rate - a.rate)[0];
  const best = stats.scores[0];

  const removeExam = async () => {
    if (deleting) return;
    setDeleting(true);
    setError('');
    try {
      await deleteExam(id);
      setConfirmDelete(false);
      navigate('/teacher');
    } catch (err) {
      setError(errorMessage(err, 'İmtahan silinmədi.'));
      setDeleting(false);
    }
  };

  const downloadExcel = () => {
    if (!has) return;
    const head = ['Yer', 'Ad', 'Nəticə (%)', 'Düzgün cavab', 'Sual sayı', 'Müddət (dəq)', 'Tarix'];
    const lines = [
      [title],
      [],
      head,
      ...stats.scores.map((row, index) => [
        index + 1,
        row.studentName,
        Math.round(Number(row.percent) || 0),
        correctCount(row, questionCount),
        questionCount,
        minuteValue(row),
        dmy(row.submittedAt),
      ]),
    ];
    const csv = lines.map((line) => line.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    link.href = url;
    link.download = `Siralama_cedveli_${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    setToast('Excel faylı yükləndi');
  };

  return (
    <AppShell tone="paper" title="İmtahan statistikası">
      <div className="st-bar">
        <div className="st-title">
          <button type="button" className="st-back" onClick={() => navigate('/teacher')}>
            <ArrowLeft size={18} /> Geri
          </button>
          <div>
            <h2>{title}</h2>
            <p>{exam?.subjectName || ''}</p>
          </div>
        </div>
        <div className="st-actions">
          <button type="button" className="ns-sm" onClick={() => navigate(`/teacher/exams/${id}`)}>Suallar</button>
          <button type="button" className="ns-sm dg" onClick={() => setConfirmDelete(true)}>İmtahanı sil</button>
        </div>
      </div>

      {error ? <p className="cb-error">{error}</p> : null}
      {loading ? <p className="cb-sub">Yüklənir...</p> : (
        <>
          <section className="st-stats" aria-label="Ümumi göstəricilər">
            <Stat icon={<Users size={22} />} label="İştirakçılar" value={stats.participants} />
            <Stat icon={<Percent size={22} />} label="Orta uğur" value={`${stats.avg}%`} />
            <Stat icon={<TrendingUp size={22} />} tone="red" label="Müvəffəqiyyət" value={`${stats.passRate}%`} hint="50% və yüksək" />
            <Stat icon={<HelpCircle size={22} />} label="Sual sayı" value={questionCount} />
          </section>

          <div className="st-two">
            <section className="st-card" aria-labelledby="st-chart">
              <h2 id="st-chart">İnkişaf qrafiki</h2>
              <p className="d">İştirakçıların uğur faizi zaman sırası ilə</p>
              <StatsChart rows={chartRows} />
            </section>
            <section className="st-card" aria-labelledby="st-ana">
              <h2 id="st-ana">Yekun analiz</h2>
              {has ? (
                <ul className="st-ana">
                  <li><Check size={18} /><span><b>{stats.participants}</b> iştirakçıdan <b>{passCount}</b>-i (<b>{stats.passRate}%</b>) 50% və yuxarı nəticə göstərib.</span></li>
                  <li><Check size={18} /><span>Orta uğur <b>{stats.avg}%</b>-dir.</span></li>
                  {hardest ? <li><Check size={18} /><span>Ən çətin sual <b>№{hardest.n}</b> ({hardest.rate}% düzgün cavab).</span></li> : null}
                  {easiest ? <li><Check size={18} /><span>Ən asan sual <b>№{easiest.n}</b> ({easiest.rate}% düzgün cavab).</span></li> : null}
                  {best ? <li><Check size={18} /><span>Ən yüksək nəticə: <b>{best.studentName}</b> ({Math.round(Number(best.percent) || 0)}%).</span></li> : null}
                </ul>
              ) : (
                <p className="st-note">{title} üçün hələ nəticə yoxdur. Suallar hazırdırsa, tələbələr imtahana qoşulduqdan sonra iştirakçı sayı, müvəffəqiyyət faizi və sual çətinliyi avtomatik hesablanacaq.</p>
              )}
            </section>
          </div>

          <section className="st-card" aria-labelledby="st-qs">
            <div className="st-head">
              <h2 id="st-qs">Suallar üzrə təhlil</h2>
              <div className="ns-tabs st-sort" role="tablist">
                <button type="button" role="tab" aria-selected={sortBy === 'n'} onClick={() => setSortBy('n')}>Nömrəyə görə</button>
                <button type="button" role="tab" aria-selected={sortBy === 'hard'} onClick={() => setSortBy('hard')}>Ən çətindən</button>
              </div>
            </div>
            {has && questionsView.length ? (
              <div className="st-qs">
                {questionsView.map((q) => (
                  <div className="st-qi" key={q.n}>
                    <span className="st-qn">№{q.n}</span>
                    <span className={`st-lv ${q.lv || ''}`}>{q.lv ? LEVEL[q.lv] : '—'}</span>
                    <div className="st-pb"><i className={q.lv || ''} style={{ width: `${q.rate || 0}%` }} /></div>
                    <span className="st-pc">{q.rate == null ? '—' : `${q.rate}%`}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="st-empty"><div><b>Sual statistikası yoxdur</b>İştirakçılar olduqdan sonra hər sualın düzgün cavab faizi görünəcək.</div></div>
            )}
          </section>

          <section className="st-card" aria-labelledby="st-rank">
            <div className="st-head">
              <h2 id="st-rank">Sıralama cədvəli</h2>
              <button type="button" className="ns-sm st-xl" disabled={!has} onClick={downloadExcel}>
                <Download size={18} /> Excel kimi yüklə
              </button>
            </div>
            {has ? (
              <div className="st-table">
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Ad</th>
                      <th>Nəticə</th>
                      <th>Düzgün</th>
                      <th>Müddət</th>
                      <th>Tarix</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.scores.map((row, index) => {
                      const pct = Math.round(Number(row.percent) || 0);
                      const tone = pct >= 70 ? 'asan' : pct >= 40 ? 'orta' : 'cetin';
                      return (
                        <tr key={row.id || row.studentExamId || row.studentId || index}>
                          <td><span className={`st-rk${index < 3 ? ` p${index + 1}` : ''}`}>{index + 1}</span></td>
                          <td><b>{row.studentName}</b></td>
                          <td>
                            <div className="st-score">
                              <div className="st-pb"><i className={tone} style={{ width: `${pct}%` }} /></div>
                              <b>{pct}%</b>
                            </div>
                          </td>
                          <td>{correctCount(row, questionCount)} / {questionCount}</td>
                          <td>{minuteLabel(row)}</td>
                          <td>{dmy(row.submittedAt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="st-empty"><div><b>İştirakçı yoxdur</b>Nəticələr imtahan bitdikcə burada görünəcək.</div></div>
            )}
          </section>
        </>
      )}

      {confirmDelete ? (
        <div className="cb-dlg" onClick={(e) => { if (e.target === e.currentTarget && !deleting) setConfirmDelete(false); }}>
          <form onSubmit={(e) => e.preventDefault()}>
            <div className="cb-dlg-h">
              <h2>İmtahanı sil</h2>
              <button type="button" className="cb-dlg-x" onClick={() => setConfirmDelete(false)}><X size={16} /> Bağla</button>
            </div>
            <p className="cb-sub" style={{ padding: '6px 28px 0' }}>«{title}» imtahanı və bütün nəticələri silinəcək. Bu əməliyyat geri qaytarıla bilməz.</p>
            <div className="cb-dlg-f">
              <button type="button" className="cb-no" disabled={deleting} onClick={() => setConfirmDelete(false)}>Ləğv et</button>
              <button type="button" className="cb-go" disabled={deleting} onClick={removeExam}>{deleting ? 'Silinir...' : 'Sil'}</button>
            </div>
          </form>
        </div>
      ) : null}
      <p className={`an-toast${toast ? ' show' : ''}`} role="status">{toast}</p>
    </AppShell>
  );
}

function Stat({ icon, label, value, hint, tone }) {
  return (
    <div className="st-stat">
      <span className={`st-ic${tone === 'red' ? ' red' : ''}`}>{icon}</span>
      <div>
        <small>{label}</small>
        <b>{value}</b>
        {hint ? <em>{hint}</em> : null}
      </div>
    </div>
  );
}

function StatsChart({ rows }) {
  if (!rows.length) {
    return <div className="st-empty"><div><b>Hələ nəticə yoxdur</b>Tələbələr imtahanı bitirdikcə qrafik burada görünəcək.</div></div>;
  }
  const W = 640;
  const H = 290;
  const L = 46;
  const R = 18;
  const T = 16;
  const B = 40;
  const iw = W - L - R;
  const ih = H - T - B;
  const X = (i) => (rows.length === 1 ? L + iw / 2 : L + (iw * i) / (rows.length - 1));
  const Y = (v) => T + ih - (ih * v) / 100;
  const line = rows.map((row, i) => `${i ? 'L' : 'M'}${X(i)} ${Y(Number(row.percent) || 0)}`).join(' ');
  const area = `${line} L${X(rows.length - 1)} ${Y(0)} L${X(0)} ${Y(0)} Z`;
  return (
    <svg className="st-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="İştirakçıların uğur faizi zaman sırası ilə">
      {[0, 25, 50, 75, 100].map((v) => (
        <g key={v}>
          <line className={v === 50 ? 'th' : 'gl'} x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} />
          <text x={L - 10} y={Y(v) + 4} textAnchor="end">{v}%</text>
        </g>
      ))}
      <path className="ar" d={area} />
      <path className="ln" d={line} />
      {rows.map((row, i) => (
        <circle key={row.id || i} className="pt" cx={X(i)} cy={Y(Number(row.percent) || 0)} r="6">
          <title>{`${row.studentName} · ${Math.round(Number(row.percent) || 0)}% · ${dm(row.submittedAt)}`}</title>
        </circle>
      ))}
      {rows.map((row, i) => (
        rows.length > 8 && i % 2 ? null : (
          <text key={`l-${row.id || i}`} x={X(i)} y={H - 12} textAnchor="middle">{dm(row.submittedAt)}</text>
        )
      ))}
    </svg>
  );
}

function correctCount(row, total) {
  const raw = row.correctAnswersCount ?? row.correct;
  if (raw != null && raw !== '') return Number(raw);
  if (!total) return 0;
  return Math.round(((Number(row.percent) || 0) / 100) * total);
}

function minuteValue(row) {
  const sec = durationSeconds(row);
  if (sec == null) return '';
  return Math.round(sec / 60);
}

function minuteLabel(row) {
  const sec = durationSeconds(row);
  if (sec == null) return '—';
  return `${Math.round(sec / 60)} dəq`;
}

function durationSeconds(row) {
  if (row.durationSeconds != null && row.durationSeconds !== '') return Number(row.durationSeconds);
  if (row.startedAt && row.submittedAt) {
    const ms = new Date(row.submittedAt) - new Date(row.startedAt);
    if (!Number.isNaN(ms)) return Math.max(0, Math.round(ms / 1000));
  }
  return null;
}

function dmy(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${dm(iso)}.${d.getFullYear()}`;
}

function dm(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}`;
}
