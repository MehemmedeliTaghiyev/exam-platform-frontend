import { useContext, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Lock, LogOut, Moon, Plus, UserPlus, X } from 'lucide-react';
import AppShell from '../components/AppShell';
import { AuthContext } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { LanguageSwitch, useLocale } from '../context/LocaleContext';
import {
  createGroup,
  fetchGroups,
  fetchOwnProfile,
  fetchStudents,
  groupInviteSlug,
  groupsShareName,
  updateOwnProfile,
  DUPLICATE_GROUP_MESSAGE,
} from '../lib/examApi';
import { localDb } from '../lib/localDb';
import { PREFERENCE_OPTIONS, teacherSubjectOf } from '../lib/storageCatalog';
import { errorMessage } from '../lib/utils';
import { groupNeedsApproval } from '../lib/groupApproval';
import { groupSubscriberCount, publishGroupCatalog } from '../lib/groupSubscriptions';
import TokenPaymentCard from '../components/TokenPaymentCard';
import TeacherSyllabusPanel from '../components/TeacherSyllabusPanel';

function inGroup(student, group) {
  if (!student || !group) return false;
  if (student.groupId != null && String(student.groupId) === String(group.id)) return true;
  const key = String(group.number || group.name || '').trim().toLowerCase();
  const name = String(group.name || '').trim().toLowerCase();
  const studentKey = String(student.groupName || '').trim().toLowerCase();
  return Boolean(key && studentKey && (studentKey === key || studentKey === name));
}

export default function TeacherCabinet() {
  const { user, logout } = useContext(AuthContext);
  const { dark, toggle } = useTheme();
  const { t } = useLocale();
  const navigate = useNavigate();
  const location = useLocation();
  const [groups, setGroups] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [schedule, setSchedule] = useState('');
  const [needsApproval, setNeedsApproval] = useState(true);
  const [profile, setProfile] = useState({
    firstName: '',
    lastName: '',
    fatherName: '',
    position: '',
    teachingSubject: '',
    phone: '',
    bio: '',
  });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [driveFolderUrl, setDriveFolderUrl] = useState('');
  const [periodUser, setPeriodUser] = useState(user);
  const [subjectLocked, setSubjectLocked] = useState(true);
  const [subjectDraft, setSubjectDraft] = useState('');
  const [tab, setTab] = useState(location.hash === '#odenis' ? 'profile' : 'syllabus');
  const canChangeSubject = localDb.canChangeTeacherSubject(user?.id, user?.email);

  const load = async () => {
    setLoading(true);
    try {
      const [groupList, studentList, me] = await Promise.all([
        fetchGroups(),
        fetchStudents().catch(() => []),
        fetchOwnProfile().catch(() => null),
      ]);
      setGroups(groupList);
      setStudents(studentList.filter((s) => s.isAccessEnabled !== false));
      groupList.forEach((g) => {
        publishGroupCatalog({
          id: g.id,
          groupId: g.id,
          name: g.name || g.number,
          number: g.number,
          inviteCode: groupInviteSlug(g),
          teacherId: user?.id,
          teacherName: user?.fullName || user?.email || '',
          teachingSubject: teacherSubjectOf(user) || localDb.getTeacherSubject(user?.id, user?.email) || '',
        });
      });
      if (me) {
        setPeriodUser({ ...user, ...me, role: user?.role || 'Teacher' });
        setDriveFolderUrl(me.driveFolderUrl || '');
        const subject = teacherSubjectOf(me) || localDb.getTeacherSubject(me.id || user?.id, me.email || user?.email) || '';
        setProfile({
          firstName: me.firstName || me.FirstName || '',
          lastName: me.lastName || me.LastName || '',
          fatherName: me.fatherName || me.FatherName || '',
          position: me.position || me.Position || '',
          teachingSubject: subject,
          phone: me.phone || me.Phone || '',
          bio: me.bio || me.Bio || me.about || localDb.getTeacherBio(me.id || user?.id) || '',
        });
        setSubjectDraft(subject);
        setSubjectLocked(true);
      }
    } catch (err) {
      setError(errorMessage(err, 'Qruplar yüklənmədi.'));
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

  useEffect(() => {
    if (location.hash !== '#odenis') return;
    setTab('profile');
    const node = document.getElementById('odenis');
    if (node) node.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [location.hash, loading]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    const payload = {
      name: name.trim() || number.trim(),
      number: number.trim() || name.trim(),
      schedule,
      approvalRequired: needsApproval,
    };
    if (findLocalDuplicate(groups, payload)) {
      setError(DUPLICATE_GROUP_MESSAGE);
      setSaving(false);
      return;
    }
    try {
      const group = await createGroup(payload);
      setGroups((prev) => [group, ...prev.filter((g) => String(g.id) !== String(group.id))]);
      setName('');
      setNumber('');
      setSchedule('');
      setNeedsApproval(true);
      setOpen(false);
      setToast('Qrup yaradıldı');
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Qrup saxlanılmadı.'));
    } finally {
      setSaving(false);
    }
  };

  const closeModal = () => {
    if (saving) return;
    setOpen(false);
    setError('');
  };

  const requestSubjectChange = () => {
    if (!canChangeSubject || profileSaving) return;
    setSubjectDraft(profile.teachingSubject);
    setSubjectLocked(false);
    setProfileMsg('');
    setError('');
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    if (profileSaving) return;
    const nextSubject = (subjectLocked ? profile.teachingSubject : subjectDraft).trim();
    const prevSubject = String(profile.teachingSubject || '').trim();
    const subjectChanged = nextSubject && nextSubject !== prevSubject;
    if (subjectChanged && !canChangeSubject) {
      setError('Fənn dəyişmək hüququnuz bitib.');
      setSubjectLocked(true);
      setSubjectDraft(prevSubject);
      return;
    }
    if (!subjectLocked && !nextSubject) {
      setError('Fənn boş ola bilməz.');
      return;
    }
    setProfileSaving(true);
    setProfileMsg('');
    setError('');
    try {
      const bio = String(profile.bio || '').trim();
      const payload = {
        firstName: profile.firstName.trim(),
        lastName: profile.lastName.trim(),
        fatherName: profile.fatherName.trim(),
        position: profile.position.trim(),
        teachingSubject: nextSubject,
        TeachingSubject: nextSubject,
        phone: profile.phone.trim(),
      };
      try {
        await updateOwnProfile({ ...payload, bio, Bio: bio, about: bio });
      } catch (err) {
        if (err?.response?.status === 400) await updateOwnProfile(payload);
        else throw err;
      }
      localDb.setTeacherSubject(user?.id, nextSubject, user?.email);
      if (user?.id) {
        localDb.setTeacherBio(user.id, bio);
        localDb.upsertPublicTeacher({
          id: user.id,
          fullName: [profile.firstName, profile.lastName].filter(Boolean).join(' ') || user.fullName,
          position: profile.position.trim() || user.position || 'Digər',
          email: user.email,
          subjects: nextSubject ? [nextSubject] : [],
          bio,
        });
      }
      if (subjectChanged) {
        localDb.markTeacherSubjectChangeUsed(user?.id, user?.email);
        setProfileMsg('Fənn dəyişdirildi. Şans istifadə olunub.');
        setToast('Fənn yeniləndi');
      } else {
        setProfileMsg('Məlumatlar yadda saxlanıldı');
        setToast('Məlumatlar yadda saxlanıldı');
      }
      setProfile((prev) => ({ ...prev, teachingSubject: nextSubject, bio }));
      setSubjectDraft(nextSubject);
      setSubjectLocked(true);
    } catch (err) {
      setError(errorMessage(err, 'Məlumat saxlanılmadı. Konum mütləqdir.'));
    } finally {
      setProfileSaving(false);
    }
  };

  const totalSubscribers = useMemo(
    () => groups.reduce((sum, g) => sum + groupSubscriberCount({
      id: g.id,
      groupId: g.id,
      name: g.name || g.number,
      inviteCode: groupInviteSlug(g),
      teacherId: user?.id,
    }), 0),
    [groups, user?.id],
  );

  const initial = twoInitials(user?.fullName || user?.email);

  return (
    <AppShell title="Müəllim kabineti" tone="paper">
      <section className="cb-profile" aria-label="Profil">
        <div className="cb-id">
          <span className="cb-avatar" aria-hidden="true">{initial}</span>
          <div className="cb-who">
            <p>{user?.fullName || user?.email}</p>
            <small>Müəllim</small>
          </div>
        </div>
        <div className="cb-stats">
          <div>
            <span>Abunəçilər</span>
            <strong>{totalSubscribers}</strong>
          </div>
          <div>
            <span>Qruplar</span>
            <strong>{groups.length}</strong>
          </div>
        </div>
      </section>

      <div className="ns-tabs cb-tabs" role="tablist">
        {[
          ['syllabus', 'Sillabus'],
          ['groups', 'Qruplar'],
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

      {tab === 'syllabus' ? <TeacherSyllabusPanel /> : null}

      {tab === 'groups' ? (
        <section className="cb-block">
          <div className="cb-head">
            <h2>Qruplar və tələbələr</h2>
            <span className="cb-badge">Ümumi abunə: {totalSubscribers}</span>
          </div>
          <div className="cb-panel">
          {groups.length === 0 ? (
            <div className="ns-empty">
              <span className="ns-ring"><UserPlus size={32} /></span>
              <h3>Qrup yoxdur</h3>
              <p>Dərs cədvəli və tələbə siyahısı üçün qrup əlavə edin.</p>
              <button type="button" className="cb-create" onClick={() => { setError(''); setOpen(true); }}>
                Qrup yarat
              </button>
            </div>
          ) : (
            <>
              <ul className="ns-rows">
                {groups.map((g) => {
                  const count = g.studentCount || students.filter((s) => inGroup(s, g)).length;
                  const lessons = String(g.schedule || '').split(/\n+/).map((line) => line.trim()).filter(Boolean).join(', ');
                  const label = g.number || g.name;
                  return (
                    <li key={g.id} className="ns-row cb-grow">
                      <button type="button" className="cb-gmain" onClick={() => navigate(`/teacher/groups/${g.id}`)}>
                        <span className="ns-av" aria-hidden="true" style={String(label).length > 3 ? { fontSize: 13 } : undefined}>{label}</span>
                        <span className="ns-who">
                          <strong>{g.name || `Qrup ${label}`}</strong>
                          <small>
                            Qrup {label} · {count} tələbə{lessons ? ` · ${lessons}` : ''}
                          </small>
                        </span>
                      </button>
                      <span className="cb-tag">{groupNeedsApproval(g) ? 'İcazə lazımdır' : 'Açıq qeydiyyat'}</span>
                    </li>
                  );
                })}
              </ul>
              <button type="button" className="cb-pill" onClick={() => { setError(''); setOpen(true); }}>
                <Plus size={16} /> Qrup yarat
              </button>
            </>
          )}
          </div>
        </section>
      ) : null}

      {tab === 'profile' ? (
        <section className="cb-block">
          <div className="cb-form">
            <h2>Şəxsi məlumatlar</h2>
            <p className="cb-sub">Konum (yer) hesabınızda qeyd olunmalıdır.</p>
            {driveFolderUrl ? (
              <p className="cb-drive">
                Drive qovluğu:{' '}
                <a href={driveFolderUrl} target="_blank" rel="noreferrer">qovluğu aç</a>
              </p>
            ) : null}
            <form onSubmit={saveProfile}>
              <div className="cb-grid">
                <label className="cb-field">
                  <span>Ad</span>
                  <input value={profile.firstName} onChange={(e) => setProfile({ ...profile, firstName: e.target.value })} required />
                </label>
                <label className="cb-field">
                  <span>Soyad</span>
                  <input value={profile.lastName} onChange={(e) => setProfile({ ...profile, lastName: e.target.value })} required />
                </label>
              </div>
              <label className="cb-field">
                <span>Konum</span>
                <input value={profile.position} onChange={(e) => setProfile({ ...profile, position: e.target.value })} required placeholder="məs. Bakı, Nəsimi" />
              </label>
              {subjectLocked ? (
                <div className="cb-subject">
                  <span>Fənn</span>
                  <div className="cb-lock">
                    <Lock size={15} />
                    <strong>{profile.teachingSubject || '—'}</strong>
                    <em>qeydiyyatdan</em>
                  </div>
                  <p>
                    {canChangeSubject
                      ? 'Qeydiyyatda seçilib. Dəyişmək üçün yalnız 1 şansınız var.'
                      : 'Fənn dəyişdirildi. Şans istifadə olunub.'}
                  </p>
                  <button type="button" className="cb-outline" disabled={!canChangeSubject} onClick={requestSubjectChange}>
                    {canChangeSubject ? 'Fənni dəyiş (1 şans)' : 'Şans istifadə olunub'}
                  </button>
                </div>
              ) : (
                <div className="cb-subject">
                  <label className="cb-field">
                    <span>Yeni fənn</span>
                    <select value={subjectDraft} onChange={(e) => setSubjectDraft(e.target.value)} required>
                      <option value="">Fənni seçin</option>
                      {PREFERENCE_OPTIONS.subjects.map((item) => (
                        <option key={item} value={item}>{item}</option>
                      ))}
                    </select>
                  </label>
                  <p>Diqqət: fənni yalnız 1 dəfə dəyişmək olar.</p>
                  <button type="button" className="cb-outline" disabled={profileSaving || !subjectDraft.trim()} onClick={saveProfile}>
                    Təsdiqlə
                  </button>
                </div>
              )}
              <label className="cb-field">
                <span>Əlaqə nömrəsi</span>
                <input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} placeholder="+994 …" />
              </label>
              <label className="cb-field">
                <span>Haqqında</span>
                <textarea
                  rows={4}
                  value={profile.bio}
                  onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
                  placeholder="Şagirdlər Müəllim tap səhifənizdə bunu oxuyacaq."
                />
              </label>
              <button type="submit" className="cb-save" disabled={profileSaving}>
                {profileSaving ? 'Saxlanılır...' : 'Yadda saxla'}
              </button>
              {profileMsg ? <p className="cb-msg">{profileMsg}</p> : null}
            </form>
          </div>
          <div className="cb-pay">
            <TokenPaymentCard user={periodUser || user} />
          </div>
          <button type="button" className="cb-theme" onClick={toggle}>
            <Moon size={18} />
            <span>{dark ? t('common.darkTheme') : t('common.lightTheme')}</span>
            <i className={dark ? 'on' : ''} aria-hidden="true" />
          </button>
          <div className="cb-lang">
            <span>{t('account.language')}</span>
            <LanguageSwitch />
          </div>
          <button
            type="button"
            className="cb-logout"
            onClick={() => {
              logout();
              navigate(user?.practice ? '/' : '/login');
            }}
          >
            <LogOut size={16} /> Hesabdan çıx
          </button>
        </section>
      ) : null}

      {error && !open ? <p className="cb-error">{error}</p> : null}
      {loading ? <p className="cb-sub">Yüklənir...</p> : null}

      {open ? (
        <div className="cb-dlg" onClick={(e) => { if (e.target === e.currentTarget) closeModal(); }}>
          <form onSubmit={handleCreate}>
            <div className="cb-dlg-h">
              <h2>Yeni qrup</h2>
              <button type="button" className="cb-dlg-x" onClick={closeModal}><X size={16} /> Bağla</button>
            </div>
            <div className="cb-dlg-b">
              <div className="cb-dlg-two">
                <label className="cb-field">
                  <span>Qrup nömrəsi</span>
                  <input value={number} onChange={(e) => setNumber(e.target.value)} placeholder="məs. 11A" maxLength={12} autoFocus />
                </label>
                <label className="cb-field">
                  <span>Qrup adı</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} placeholder="məs. 11A Riyaziyyat" />
                </label>
              </div>
              <label className="cb-field">
                <span>Dərs cədvəli</span>
                <textarea rows={4} value={schedule} onChange={(e) => setSchedule(e.target.value)} placeholder={'Bazar ertəsi 15:00\nÇərşənbə 17:00'} />
                <small>Hər sətirdə bir dərs yazın.</small>
              </label>
              <div>
                <span className="cb-field"><span>Şagird qeydiyyatı</span></span>
                <div className="cb-need" role="radiogroup" aria-label="Şagird qeydiyyatı">
                  <button type="button" className={needsApproval ? 'on' : ''} onClick={() => setNeedsApproval(true)}>İcazəm lazımdır</button>
                  <button type="button" className={needsApproval ? '' : 'on'} onClick={() => setNeedsApproval(false)}>İcazə lazım deyil</button>
                </div>
                <p className="cb-sub">
                  {needsApproval
                    ? 'Şagird qeydiyyatdan sonra «Yeni şagirdlər»də siz «İcazə ver» basandan sonra daxil olur.'
                    : 'Şagird qeydiyyatdan sonra birbaşa qrupa daxil olur.'}
                </p>
              </div>
              {error ? <p className="cb-error">{error}</p> : null}
            </div>
            <div className="cb-dlg-f">
              <button type="button" className="cb-no" disabled={saving} onClick={closeModal}>Ləğv et</button>
              <button type="submit" className="cb-go" disabled={saving || !number.trim()}>{saving ? 'Saxlanılır...' : 'Yarat'}</button>
            </div>
          </form>
        </div>
      ) : null}
      <p className={`an-toast${toast ? ' show' : ''}`} role="status">{toast}</p>
    </AppShell>
  );
}

function findLocalDuplicate(groups, payload) {
  return groups.some((g) => groupsShareName(g, payload));
}

function twoInitials(name) {
  const parts = String(name || 'M').trim().split(/\s+/).filter(Boolean);
  const letters = parts.slice(0, 2).map((part) => part.charAt(0)).join('');
  return (letters || 'M').toLocaleUpperCase('az');
}
