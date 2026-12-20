import { useContext, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Camera, ChevronRight, Copy, CreditCard, Flame, Gavel, Globe, Lock, LogOut, Moon, Shield, Ticket, Trash2 } from 'lucide-react';
import AppShell from '../components/AppShell';
import PaymentCheckoutModal from '../components/PaymentCheckoutModal';
import { AuthContext } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { LanguageSwitch, useLocale } from '../context/LocaleContext';
import { fetchGroupInvite, fetchOwnProfile, findProfileConflict, fetchStudentHistory, requestTeacherJoin, updateStudentProfile } from '../lib/examApi';
import { errorMessage } from '../lib/utils';
import { ACCOUNT_DELETE_PATH, PRIVACY_PATH } from '../lib/contact';
import { studentDuelCode } from '../lib/studentCode';
import { getStudentPhoto, saveStudentPhoto } from '../lib/studentPhoto';
import { readDreamImage } from '../lib/dreamUniversity';
import { examSubject } from '../lib/publicExams';
import { localDb } from '../lib/localDb';
import { isPhoneAccountEmail, isPhoneNumber } from '../lib/studentPhone';
import { TEACHER_TICKET_EVENT } from '../lib/teacherReveal';
import { useStudentWallet, WALLET_PACKS } from '../lib/studentWallet';
import { formatManat } from '../lib/teacherAccess';

const MEDALS = [
  { days: 3, label: '3 gün' },
  { days: 7, label: '7 gün' },
  { days: 15, label: '15 gün' },
  { days: 30, label: '30 gün' },
];

function dayKey(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function streakFromHistory(history = []) {
  const days = new Set(
    history
      .map((row) => dayKey(row.submittedAt || row.SubmittedAt))
      .filter(Boolean),
  );
  if (!days.size) return 0;
  let streak = 0;
  const cursor = new Date();
  for (;;) {
    const key = dayKey(cursor);
    if (!days.has(key)) {
      if (streak === 0) {
        cursor.setDate(cursor.getDate() - 1);
        if (!days.has(dayKey(cursor))) return 0;
        continue;
      }
      break;
    }
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function favoriteSubject(history = []) {
  const counts = new Map();
  history.forEach((row) => {
    const name = examSubject(row) || row.subjectName || row.SubjectName || '';
    if (!name || name === 'Fənn') return;
    counts.set(name, (counts.get(name) || 0) + 1);
  });
  let best = '';
  let max = 0;
  counts.forEach((n, name) => {
    if (n > max) {
      max = n;
      best = name;
    }
  });
  return best;
}

export default function StudentAccount() {
  const { user, logout, patchUser } = useContext(AuthContext);
  const { dark, toggle } = useTheme();
  const { t } = useLocale();
  const navigate = useNavigate();
  const [history, setHistory] = useState([]);
  const [copied, setCopied] = useState(false);
  const [tickets, setTickets] = useState(() => localDb.ticketsForStudent(user?.id));
  const duelCode = studentDuelCode(user);
  const wallet = useStudentWallet(user);
  const [pick, setPick] = useState(5);
  const [topupOpen, setTopupOpen] = useState(false);
  const [topupBusy, setTopupBusy] = useState(false);
  const [topupMsg, setTopupMsg] = useState('');
  const [profile, setProfile] = useState(() => ({
    firstName: user?.firstName || String(user?.fullName || '').trim().split(/\s+/)[0] || '',
    lastName: user?.lastName || String(user?.fullName || '').trim().split(/\s+/).slice(1).join(' ') || '',
    fatherName: user?.fatherName || '',
    email: isPhoneAccountEmail(user?.email) ? '' : (user?.email || ''),
    phone: user?.phone || '',
  }));
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [teacherCode, setTeacherCode] = useState('');
  const [joinMsg, setJoinMsg] = useState('');
  const [joinErr, setJoinErr] = useState('');
  const [joinBusy, setJoinBusy] = useState(false);
  const [tab, setTab] = useState('results');
  const joinPending = String(user?.trialMessage || user?.TrialMessage || '').startsWith('JOINPENDING|');

  useEffect(() => {
    if (!user?.id) return;
    fetchStudentHistory(user.id).then(setHistory).catch(() => setHistory([]));
    if (!user.practice) {
      fetchOwnProfile().then((me) => {
        if (!me) return;
        patchUser({
          teacherId: me.teacherId ?? me.TeacherId ?? user.teacherId,
          groupId: me.groupId ?? me.GroupId ?? user.groupId,
          groupName: me.groupName || me.GroupName || user.groupName,
          trialMessage: me.trialMessage || me.TrialMessage || '',
        });
      }).catch(() => {});
    }
    const refresh = () => setTickets(localDb.ticketsForStudent(user.id));
    refresh();
    window.addEventListener(TEACHER_TICKET_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(TEACHER_TICKET_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [user?.id]);

  const streak = useMemo(() => streakFromHistory(history), [history]);
  const drills = history.filter((row) => row.submittedAt || row.SubmittedAt).length;
  const subject = useMemo(() => favoriteSubject(history), [history]);
  const initial = String(user?.fullName || user?.email || 'Ş').trim().charAt(0).toUpperCase();
  const photo = user?.photo || getStudentPhoto(user?.id);
  const opened = MEDALS.filter((row) => streak >= row.days).length;

  const signOut = () => {
    logout();
    navigate('/', { replace: true });
  };

  const onPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !user?.id) return;
    try {
      const dataUrl = await readDreamImage(file);
      saveStudentPhoto(user.id, dataUrl);
      patchUser?.({ photo: dataUrl });
    } catch {
      /* ignore invalid file */
    }
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    const firstName = String(profile.firstName || '').trim();
    const lastName = String(profile.lastName || '').trim();
    const fatherName = String(profile.fatherName || '').trim();
    const email = String(profile.email || '').trim();
    const phone = String(profile.phone || '').trim();
    const fullName = [firstName, lastName, fatherName].filter(Boolean).join(' ');
    if (!firstName || !isPhoneNumber(phone)) {
      setProfileErr('Ad və nömrə boş ola bilməz.');
      setProfileMsg('');
      return;
    }
    setSavingProfile(true);
    setProfileErr('');
    setProfileMsg('');
    try {
      const clash = await findProfileConflict({ userId: user.id, fullName, email: email || user.email });
      if (email && clash.emailTaken) {
        setProfileErr('Bu e-poçt artıq istifadə olunur.');
        return;
      }
      if (clash.nameTaken) {
        setProfileErr('Bu ad artıq qeydiyyatdadır.');
        return;
      }
      const saved = await updateStudentProfile(user.id, {
        firstName,
        lastName,
        fatherName,
        phone,
        ...(email ? { email } : {}),
      }).catch(() => null);
      patchUser?.({
        ...(saved || {}),
        firstName,
        lastName,
        fatherName,
        phone,
        email: email || user.email,
        fullName: saved?.fullName || fullName,
      });
      setProfileMsg('Məlumatlar yadda saxlanıldı.');
    } catch (err) {
      const status = err?.response?.status;
      if (status === 409) setProfileErr('Bu ad və ya e-poçt artıq var.');
      else setProfileErr(errorMessage(err, 'Məlumat saxlanılmadı.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const copyCode = async () => {
    if (!duelCode) return;
    try {
      await navigator.clipboard.writeText(duelCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const sendJoin = async (event) => {
    event.preventDefault();
    if (joinBusy || joinPending) return;
    setJoinBusy(true);
    setJoinErr('');
    setJoinMsg('');
    const code = teacherCode.trim();
    try {
      const preview = await fetchGroupInvite(code);
      if (!preview?.teacherId && !preview?.groupId) {
        setJoinErr('Müəllim kodu tapılmadı.');
        return;
      }
      const result = await requestTeacherJoin(code);
      const me = await fetchOwnProfile().catch(() => null);
      if (me) {
        patchUser({
          teacherId: me.teacherId ?? me.TeacherId ?? user.teacherId,
          groupId: me.groupId ?? me.GroupId ?? user.groupId,
          groupName: me.groupName || me.GroupName || user.groupName,
          trialMessage: me.trialMessage || me.TrialMessage || 'JOINPENDING|',
        });
      }
      setTeacherCode('');
      setJoinMsg(result?.message || 'İstək müəllimə göndərildi. Müəllim qəbul edəndən sonra imtahanlar açılacaq.');
    } catch (err) {
      setJoinErr(errorMessage(err, 'İstək göndərilmədi. Müəllim kodunu yoxlayın.'));
    } finally {
      setJoinBusy(false);
    }
  };

  return (
    <AppShell title="Şagird kabineti" tone="paper">
      <section className="cb-profile" aria-label="Profil">
        <div className="cb-id">
          <label className="cb-avatar sc-photo">
            {photo ? <img src={photo} alt="" /> : initial}
            <span><Camera size={14} /></span>
            <input type="file" accept="image/*" className="sr-only" onChange={onPhoto} />
          </label>
          <div className="cb-who">
            <p>{user?.fullName || user?.email || 'Şagird'}</p>
            <small>Şagird</small>
          </div>
        </div>
        <div className="cb-stats">
          <div>
            <span>Seriya</span>
            <strong>{streak}</strong>
          </div>
          <div>
            <span>Həll edilən</span>
            <strong>{drills}</strong>
          </div>
        </div>
      </section>

      <div className="ns-tabs cb-tabs" role="tablist">
        {[
          ['results', 'Nəticə'],
          ['teacher', 'Müəllim'],
          ['profile', 'Məlumatlar'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'results' ? (
        <section className="cb-block">
          <div className="cb-form">
            <h2>Medallar</h2>
            <p className="cb-sub">{opened}/{MEDALS.length} açıq</p>
            <div className="sc-medals">
              {MEDALS.map((row) => {
                const on = streak >= row.days;
                return (
                  <div key={row.days}>
                    <span className={`medal-hex ${on ? 'on' : ''}`}>
                      {on ? <Flame size={18} /> : <Lock size={14} />}
                    </span>
                    <p>{row.label}</p>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="cb-form">
            <h2>Pul hesabı</h2>
            <p className="cb-sub">{formatManat(wallet.balance)}</p>
            <p className="cb-sub">Balans artırma tezliklə açılacaq.</p>
            <div className="sc-packs">
              {WALLET_PACKS.map((amount) => (
                <button
                  key={amount}
                  type="button"
                  className={pick === amount ? 'on' : ''}
                  onClick={() => setPick(amount)}
                >
                  {formatManat(amount)}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="cb-save"
              onClick={() => { setTopupOpen(false); setTopupMsg('Balans artırma tezliklə açılacaq.'); }}
            >
              <CreditCard size={15} /> Tezliklə
            </button>
            {topupMsg ? <p className="cb-msg">{topupMsg}</p> : null}
            <button type="button" className="cb-outline" onClick={() => navigate('/student/wallet')}>
              Hərəkətlərə bax
            </button>
          </div>
          <div className="cb-stats sc-pair">
            <div>
              <span>Sevimli fənn</span>
              <strong>{subject || '—'}</strong>
            </div>
            <div>
              <span>İmtahan</span>
              <strong>{drills}</strong>
            </div>
          </div>
          {tickets.length ? (
            <div className="cb-form">
              <h2>Müəllim endirim biletləri</h2>
              {tickets.map((item) => (
                <p key={item.id || item.code} className="cb-sub">
                  <Ticket size={14} /> {item.code} · {item.teacherName || 'Müəllim'}
                  {item.usedAt ? ' · istifadə olunub' : ' · aktiv'}
                </p>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}

      {tab === 'teacher' ? (
        <section className="cb-block">
          <form className="cb-form" onSubmit={sendJoin}>
            <h2>Müəllim kodu</h2>
            <p className="cb-sub">
              {joinPending
                ? 'İstək müəllimin təsdiqini gözləyir.'
                : 'Müəllimin kodunu yazın. Müəllim qəbul edəndən sonra onun imtahanları siyahınıza düşür.'}
            </p>
            {joinPending ? null : (
              <>
                <label className="cb-field">
                  <span>Kod</span>
                  <input value={teacherCode} onChange={(e) => setTeacherCode(e.target.value)} placeholder="məs. g12" />
                </label>
                <button type="submit" className="cb-save" disabled={joinBusy || !teacherCode.trim()}>
                  {joinBusy ? 'Göndərilir...' : 'İstək göndər'}
                </button>
              </>
            )}
            {joinErr ? <p className="cb-error">{joinErr}</p> : null}
            {joinMsg ? <p className="cb-msg">{joinMsg}</p> : null}
          </form>
          {duelCode ? (
            <button type="button" className="cb-form sc-code" onClick={copyCode}>
              <span>
                <small>Abituriyent kodu</small>
                <strong>{duelCode}</strong>
              </span>
              <em>{copied ? 'Kopyalandı' : 'Kopyala'}</em>
              <Copy size={16} />
            </button>
          ) : null}
        </section>
      ) : null}

      {tab === 'profile' ? (
        <section className="cb-block">
          <form className="cb-form" onSubmit={saveProfile}>
            <h2>Şəxsi məlumatlar</h2>
            <div className="cb-grid">
              <label className="cb-field">
                <span>Ad</span>
                <input value={profile.firstName} onChange={(e) => setProfile({ ...profile, firstName: e.target.value })} required />
              </label>
              <label className="cb-field">
                <span>Soyad</span>
                <input value={profile.lastName} onChange={(e) => setProfile({ ...profile, lastName: e.target.value })} />
              </label>
            </div>
            <label className="cb-field">
              <span>Ata adı</span>
              <input value={profile.fatherName} onChange={(e) => setProfile({ ...profile, fatherName: e.target.value })} />
            </label>
            <label className="cb-field">
              <span>Nömrə</span>
              <input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} required inputMode="tel" />
            </label>
            {profile.email ? (
              <label className="cb-field">
                <span>E-poçt</span>
                <input type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} />
              </label>
            ) : null}
            {profileErr ? <p className="cb-error">{profileErr}</p> : null}
            {profileMsg ? <p className="cb-msg">{profileMsg}</p> : null}
            <button type="submit" className="cb-save" disabled={savingProfile}>
              {savingProfile ? 'Yoxlanır...' : 'Yadda saxla'}
            </button>
          </form>
          <div className="cb-form">
            <h2>{t('common.settings')}</h2>
            <div className="sc-set">
              <Globe size={18} />
              <span>{t('account.language')}</span>
              <LanguageSwitch compact />
            </div>
            <button type="button" className="sc-set" onClick={toggle}>
              <Moon size={18} />
              <span>{dark ? t('common.darkTheme') : t('common.lightTheme')}</span>
            </button>
            <Link className="sc-set" to={PRIVACY_PATH}><Shield size={18} /><span>Məxfilik</span><ChevronRight size={16} /></Link>
            <Link className="sc-set" to="/terms"><Gavel size={18} /><span>İstifadə şərtləri</span><ChevronRight size={16} /></Link>
            <Link className="sc-set bad" to={ACCOUNT_DELETE_PATH}><Trash2 size={18} /><span>Hesabı sil</span><ChevronRight size={16} /></Link>
          </div>
          <button type="button" className="cb-logout" onClick={signOut}>
            <LogOut size={16} /> Hesabdan çıx
          </button>
        </section>
      ) : null}

      <PaymentCheckoutModal
        open={topupOpen}
        busy={topupBusy}
        plan={{
          id: 'wallet',
          title: 'Hesabı artır',
          price: pick,
          hint: 'Kartla ExamPulse hesabınız doldurulur. Sonra ödənişlər bu balansdan keçir.',
        }}
        onClose={() => setTopupOpen(false)}
        onConfirm={() => {
          setTopupOpen(false);
          setTopupMsg('Balans artırma tezliklə açılacaq.');
        }}
      />
    </AppShell>
  );
}
