import { useContext, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Clock, Copy, Link2, Pencil, Plus, Trash2, X } from 'lucide-react';
import AppShell from '../components/AppShell';
import { AuthContext } from '../context/AuthContext';
import { createStudentAccount, deleteGroup, deleteStudentAccount, ensureGroupOnServer, fetchGroup, fetchStudents, groupInviteSlug, groupInviteUrl, updateStudentProfile } from '../lib/examApi';
import { groupNeedsApproval } from '../lib/groupApproval';
import { groupSubscriberCount, publishGroupCatalog } from '../lib/groupSubscriptions';
import { fullNameOf, errorMessage } from '../lib/utils';

const emptyForm = {
  firstName: '',
  lastName: '',
  fatherName: '',
  email: '',
  userName: '',
  password: '',
  birthDate: '',
  contractStart: '',
  contractEnd: '',
  photo: '',
  contractPhoto: '',
  closeAccess: false,
  phone: '',
};

function belongsToGroup(student, group) {
  if (!student || !group) return false;
  if (student.groupId != null && String(student.groupId) === String(group.id)) return true;
  const keys = [group.number, group.name].map((v) => String(v || '').trim().toLowerCase()).filter(Boolean);
  const studentKey = String(student.groupName || '').trim().toLowerCase();
  return keys.includes(studentKey);
}

export default function GroupDetail() {
  const { id } = useParams();
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const [group, setGroup] = useState(null);
  const [ask, setAsk] = useState(null);
  const askConfirm = (text, note) => new Promise((resolve) => setAsk({ text, note, resolve }));
  const [students, setStudents] = useState([]);
  const [all, setAll] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [removingId, setRemovingId] = useState(null);
  const [deletingGroup, setDeletingGroup] = useState(false);
  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState({ firstName: '', lastName: '', fatherName: '' });
  const [shareUrl, setShareUrl] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);
  const [toast, setToast] = useState('');

  const groupLabel = group?.number || group?.name || '';

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const g = await fetchGroup(id);
      setGroup(g);
      try {
        const list = await fetchStudents();
        setAll(list);
        setStudents(list.filter((s) => belongsToGroup(s, g) && s.isAccessEnabled !== false));
      } catch (err) {
        setAll([]);
        setStudents([]);
        setError(errorMessage(err, 'Tələbələr yüklənmədi.'));
      }
    } catch (err) {
      setGroup(null);
      setError(errorMessage(err, 'Qrup yüklənmədi.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [id, user?.id]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const addStudent = async (e) => {
    e.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      const email = form.email.trim().toLowerCase();
      const userName = form.userName.trim().toLowerCase();
      const duplicate = all.find(
        (s) =>
          (s.email && s.email.toLowerCase() === email) ||
          (s.userName && s.userName.toLowerCase() === userName),
      );
      if (duplicate) {
        setError('Bu tələbə artıq əlavə olunub. Təkrarlananı qrupdan silə bilərsiniz.');
        setSaving(false);
        return;
      }
      const fullName = [form.firstName, form.lastName, form.fatherName].filter(Boolean).join(' ').trim();
      await createStudentAccount({
        fullName,
        firstName: form.firstName,
        lastName: form.lastName,
        fatherName: form.fatherName,
        email: form.email.trim(),
        userName: form.userName.trim(),
        password: form.password,
        groupName: groupLabel,
        groupId: Number(id) || undefined,
        birthDate: form.birthDate || null,
        contractStart: form.contractStart || null,
        contractEnd: form.contractEnd || null,
        photo: form.photo || null,
        contractPhoto: form.contractPhoto || null,
        closeAccess: form.closeAccess,
        phone: form.phone.trim(),
      });
      setOpen(false);
      setForm(emptyForm);
      setToast('Tələbə əlavə edildi');
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Tələbə saxlanılmadı. E-poçt və istifadəçi adı unikal olmalıdır.'));
    } finally {
      setSaving(false);
    }
  };

  const removeStudent = async (student, e) => {
    e.preventDefault();
    e.stopPropagation();
    if (removingId) return;
    if (!(await askConfirm(`${fullNameOf(student)} qrupdan silinsin?`, 'Bu əməliyyat bir dəfəlikdir.'))) return;
    setRemovingId(student.id);
    setError('');
    try {
      if (Number(student.id) > 0) {
        await deleteStudentAccount(student.id);
      }
      setToast('Tələbə qrupdan çıxarıldı');
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Tələbə silinmədi.'));
    } finally {
      setRemovingId(null);
    }
  };

  const openEdit = (student, e) => {
    e.preventDefault();
    e.stopPropagation();
    setError('');
    setEditing(student);
    setEditForm({
      firstName: student.firstName || '',
      lastName: student.lastName || '',
      fatherName: student.fatherName || '',
      phone: student.phone || '',
    });
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    if (!editing || saving) return;
    setError('');
    setSaving(true);
    try {
      await updateStudentProfile(editing.id, editForm);
      setEditing(null);
      setToast('Məlumatlar yadda saxlanıldı');
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Ad soyad saxlanılmadı.'));
    } finally {
      setSaving(false);
    }
  };

  const createLink = async () => {
    if (linkBusy) return;
    setLinkBusy(true);
    setError('');
    try {
      const saved = await ensureGroupOnServer(group);
      if (String(saved.id) !== String(group.id)) {
        setGroup(saved);
        navigate(`/teacher/groups/${saved.id}`, { replace: true });
      }
      const slug = groupInviteSlug(saved);
      const url = groupInviteUrl(slug, saved.name || saved.number || groupLabel, groupNeedsApproval(saved));
      if (!url) {
        setError('Qrup serverə yazılmadı. Bir az sonra yenidən yoxlayın.');
        return;
      }
      publishGroupCatalog({
        id: saved.id,
        groupId: saved.id,
        name: saved.name || saved.number || groupLabel,
        number: saved.number,
        inviteCode: slug,
        teacherId: user?.id,
        teacherName: user?.fullName || user?.email || '',
      });
      setShareUrl(url);
      setLinkOpen(true);
    } catch (err) {
      setError(errorMessage(err, 'Qrup linki yaradılmadı. Qrupu yenidən saxlayın.'));
    } finally {
      setLinkBusy(false);
    }
  };

  const copyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setToast('Link kopyalandı');
    } catch {
      setError('Link kopyalanmadı. Mətni özünüz seçib kopyalayın.');
    }
  };

  const removeGroup = async () => {
    if (deletingGroup || saving) return;
    const label = groupLabel || 'qrup';
    if (!(await askConfirm(`${label} silinsin?`, 'Tələbələr silinməyəcək, qrup siyahıdan çıxacaq.'))) return;
    setDeletingGroup(true);
    setError('');
    try {
      await deleteGroup(id);
      navigate('/teacher/cabinet');
    } catch (err) {
      setError(errorMessage(err, 'Qrup silinmədi.'));
      setDeletingGroup(false);
    }
  };

  const pageTitle = group
    ? [group.number, group.name && group.name !== group.number ? group.name : ''].filter(Boolean).join(' · ') || 'Qrup'
    : 'Qrup';
  const scheduleLines = String(group?.schedule || '').split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const needsApproval = group ? groupNeedsApproval(group) : true;
  const subscriberCount = group ? groupSubscriberCount({
    id: group.id,
    groupId: group.id,
    name: group.name || group.number,
    inviteCode: groupInviteSlug(group),
    teacherId: user?.id,
  }) : 0;
  const initials = (student) => {
    const name = fullNameOf(student) || '?';
    return name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join('').toUpperCase() || '?';
  };
  const joinedLabel = (student) => {
    const raw = student.createdAt || student.CreatedAt || student.joinedAt;
    const date = raw ? new Date(raw) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `Qoşulub: ${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
  };

  return (
    <AppShell tone="paper" title={loading ? 'Qrup' : pageTitle}>
      {loading ? <p className="gp-sub">Yüklənir...</p> : null}
      {!loading && !group ? <p className="gp-sub">{error || 'Qrup tapılmadı.'}</p> : null}
      {!loading && group ? (
        <>
          <div className="gp-tb">
            <button type="button" className="gp-back" onClick={() => navigate('/teacher/cabinet')}>
              <ArrowLeft size={18} /> Kabinet
            </button>
            <button type="button" className="gp-dlt" disabled={deletingGroup} onClick={removeGroup}>
              <Trash2 size={18} /> Qrupu sil
            </button>
          </div>
          <section className="gp-card" aria-label="Qrup məlumatı">
            <div>
              <ul className="gp-sch">
                {(scheduleLines.length ? scheduleLines : ['Dərs cədvəli əlavə edilməyib']).map((line) => (
                  <li key={line}><Clock size={18} /> {line}</li>
                ))}
              </ul>
              <div className="gp-tg">
                <span className={needsApproval ? 'ap' : ''}>{needsApproval ? 'Şagird üçün icazə lazımdır' : 'Açıq qeydiyyat'}</span>
                <span>{subscriberCount} abunə</span>
              </div>
            </div>
            <div className="gp-actions">
              <button type="button" className="gp-add" onClick={() => { setError(''); setOpen(true); }}>
                <Plus size={18} /> Tələbə əlavə et
              </button>
              <button type="button" className="gp-link" disabled={linkBusy} onClick={createLink}>
                <Link2 size={18} /> {linkBusy ? 'Link hazırlanır...' : 'Qrup linki yarat'}
              </button>
            </div>
          </section>
          {error && !open && !editing && !linkOpen ? <p className="an-error">{error}</p> : null}
          <div className="gp-lh">
            <h2>Tələbələr</h2>
            <span>{students.length} nəfər</span>
          </div>
          <section className="gp-panel" aria-live="polite">
            {students.length ? (
              <ul className="gp-rows">
                {students.map((student) => (
                  <li key={student.id} className="gp-row">
                    <span className="gp-av" aria-hidden="true">{initials(student)}</span>
                    <div className="gp-who">
                      <h3>{fullNameOf(student)}</h3>
                      <p>{student.email || student.userName || '—'}</p>
                    </div>
                    {joinedLabel(student) ? <time>{joinedLabel(student)}</time> : null}
                    <div className="gp-btns">
                      {Number(student.id) > 0 ? (
                        <button type="button" className="gp-sm" disabled={removingId === student.id || saving} onClick={(e) => openEdit(student, e)}>
                          <Pencil size={16} /> Düzəliş
                        </button>
                      ) : null}
                      <button type="button" className="gp-sm" disabled={removingId === student.id} onClick={(e) => removeStudent(student, e)}>
                        Qrupdan çıxar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="gp-empty">
                <span className="ns-ring"><Plus size={32} /></span>
                <h3>Tələbə yoxdur</h3>
                <p>Bu qrupa tələbə əlavə edin.</p>
                <button type="button" className="gp-add" onClick={() => { setError(''); setOpen(true); }}>
                  <Plus size={18} /> Tələbə əlavə et
                </button>
              </div>
            )}
          </section>
        </>
      ) : null}

      {open ? (
        <div className="cb-dlg" onClick={(e) => { if (e.target === e.currentTarget && !saving) setOpen(false); }}>
          <form onSubmit={addStudent}>
            <div className="cb-dlg-h">
              <h2>Tələbə əlavə et</h2>
              <button type="button" className="cb-dlg-x" disabled={saving} onClick={() => setOpen(false)}><X size={16} /> Bağla</button>
            </div>
            <div className="cb-dlg-b gp-form">
              <label className="cb-field"><span>Ad</span><input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} /></label>
              <label className="cb-field"><span>Soyad</span><input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} /></label>
              <label className="cb-field"><span>Ata adı</span><input value={form.fatherName} onChange={(e) => setForm({ ...form, fatherName: e.target.value })} /></label>
              <label className="cb-field"><span>E-poçt</span><input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="məs. aysel@mail.az" /></label>
              <label className="cb-field"><span>İstifadəçi adı</span><input required value={form.userName} onChange={(e) => setForm({ ...form, userName: e.target.value })} /></label>
              <label className="cb-field"><span>Şifrə</span><input type="password" required minLength={4} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
              <label className="cb-field"><span>WhatsApp</span><input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="0501234567" /></label>
              <label className="cb-field"><span>Doğum tarixi</span><input type="date" value={form.birthDate} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} /></label>
              {error ? <p className="an-error">{error}</p> : null}
            </div>
            <div className="cb-dlg-f">
              <button type="button" className="cb-no" disabled={saving} onClick={() => setOpen(false)}>Ləğv et</button>
              <button type="submit" className="cb-go" disabled={saving || !form.firstName.trim()}>{saving ? 'Saxlanılır...' : 'Əlavə et'}</button>
            </div>
          </form>
        </div>
      ) : null}

      {editing ? (
        <div className="cb-dlg" onClick={(e) => { if (e.target === e.currentTarget && !saving) setEditing(null); }}>
          <form onSubmit={saveEdit}>
            <div className="cb-dlg-h">
              <h2>Şəxsi məlumatlar</h2>
              <button type="button" className="cb-dlg-x" disabled={saving} onClick={() => setEditing(null)}><X size={16} /> Bağla</button>
            </div>
            <div className="cb-dlg-b gp-form">
              <label className="cb-field"><span>Ad</span><input required value={editForm.firstName} onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })} /></label>
              <label className="cb-field"><span>Soyad</span><input required value={editForm.lastName} onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })} /></label>
              <label className="cb-field"><span>Ata adı</span><input value={editForm.fatherName} onChange={(e) => setEditForm({ ...editForm, fatherName: e.target.value })} /></label>
              <label className="cb-field"><span>WhatsApp</span><input value={editForm.phone || ''} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} placeholder="0501234567" /></label>
              {error ? <p className="an-error">{error}</p> : null}
            </div>
            <div className="cb-dlg-f">
              <button type="button" className="cb-no" disabled={saving} onClick={() => setEditing(null)}>Ləğv et</button>
              <button type="submit" className="cb-go" disabled={saving}>{saving ? 'Saxlanılır...' : 'Saxla'}</button>
            </div>
          </form>
        </div>
      ) : null}

      {linkOpen ? (
        <div className="cb-dlg" onClick={(e) => { if (e.target === e.currentTarget) setLinkOpen(false); }}>
          <div className="gp-sheet">
          <div className="cb-dlg-h">
            <h2>Qrup linki</h2>
            <button type="button" className="cb-dlg-x" onClick={() => setLinkOpen(false)}><X size={16} /> Bağla</button>
          </div>
          <p className="gp-hint">
            {needsApproval
              ? 'Link ilə qeydiyyatdan keçən şagird sizin icazənizi gözləyəcək.'
              : 'Link ilə qeydiyyatdan keçən şagird birbaşa qrupa daxil olacaq.'}
          </p>
          <div className="cb-dlg-b">
            <label className="cb-field"><span>Link</span><input readOnly value={shareUrl} onFocus={(e) => e.target.select()} /></label>
          </div>
          <div className="cb-dlg-f">
            <button type="button" className="cb-no" onClick={() => setLinkOpen(false)}>Bağla</button>
            <button type="button" className="cb-go" onClick={copyLink}><Copy size={16} /> Kopyala</button>
          </div>
          </div>
        </div>
      ) : null}

      {ask ? (
        <div className="cb-dlg" onClick={(e) => { if (e.target === e.currentTarget) { ask.resolve(false); setAsk(null); } }}>
          <div className="gp-sheet">
          <div className="cb-dlg-h"><h2>Təsdiq</h2></div>
          <p className="gp-hint">{ask.text}{ask.note ? ` ${ask.note}` : ''}</p>
          <div className="cb-dlg-f">
            <button type="button" className="cb-no" onClick={() => { ask.resolve(false); setAsk(null); }}>Ləğv et</button>
            <button type="button" className="cb-go" onClick={() => { ask.resolve(true); setAsk(null); }}>Sil</button>
          </div>
          </div>
        </div>
      ) : null}
      <p className={`an-toast${toast ? ' show' : ''}`} role="status">{toast}</p>
    </AppShell>
  );
}
