import { useContext, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import AuthFrame, { AuthRow } from '../components/auth/AuthFrame';
import { AZERBAIJAN_UNIVERSITIES, universityById } from '../lib/azerbaijanUniversities';
import { fetchGroupInvite, registerStudentInvite } from '../lib/examApi';
import { errorMessage } from '../lib/utils';
import { isPublicGroupCode, isPublicGroupName, PUBLIC_GROUP_CODE, PUBLIC_GROUP_NAME } from '../lib/publicGroup';
import { groupNeedsApproval } from '../lib/groupApproval';
import { buildStudentEmail, STUDENT_EMAIL_HINT, STUDENT_EMAIL_RE } from '../lib/studentEmail';
import { localDb } from '../lib/localDb';
import { persistStudentGrade } from '../lib/gradeSyllabus';
import { PREFERENCE_OPTIONS, gradeLabel } from '../lib/storageCatalog';
import { subscribeToGroup } from '../lib/groupSubscriptions';

function subscriptionFromInvite({ inviteCode, preview, namedGroup, publicGroup }) {
  const numeric = String(inviteCode || '').replace(/^g/i, '');
  const fromCode = Number.isFinite(Number(numeric)) ? Number(numeric) : null;
  return {
    groupId: preview?.groupId ?? preview?.GroupId ?? fromCode,
    groupName: preview?.groupName || namedGroup || (publicGroup ? PUBLIC_GROUP_NAME : 'Qrup'),
    teacherName: preview?.teacherName || '',
    teacherId: preview?.teacherId ?? preview?.TeacherId ?? null,
    inviteCode: preview?.inviteCode || inviteCode,
  };
}

export default function JoinStudent() {
  const { code } = useParams();
  const [params] = useSearchParams();
  const namedGroup = String(params.get('group') || '').trim();
  const icaze = String(params.get('icaze') || '').trim().toLowerCase();
  const { user, login, completeLogin } = useContext(AuthContext);
  const navigate = useNavigate();
  const [preview, setPreview] = useState(null);
  const publicFromLink = isPublicGroupCode(code) || isPublicGroupName(namedGroup);
  const publicGroup = publicFromLink
    || isPublicGroupName(preview?.groupName)
    || isPublicGroupName(preview?.groupNumber || preview?.number)
    || isPublicGroupCode(preview?.inviteCode);
  const inviteCode = publicFromLink ? PUBLIC_GROUP_CODE : String(code || '').trim();
  const previewOpen = preview
    ? !groupNeedsApproval({
      name: preview.groupName,
      number: preview.groupNumber || preview.number,
      inviteCode: preview.inviteCode || inviteCode,
      approvalRequired: preview.approvalRequired,
    })
    : false;
  const openJoin = publicGroup || previewOpen || icaze === 'yox' || icaze === '0';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const [emailEdited, setEmailEdited] = useState(false);
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    fatherName: '',
    phone: '',
    email: '',
    password: '',
    grade: '11',
    dreamUniversity: '',
    dreamMajor: '',
  });
  const suggestedEmail = buildStudentEmail(form.firstName, form.lastName, form.fatherName);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      setPreview({
        inviteCode: code,
        groupName: namedGroup || (publicGroup ? PUBLIC_GROUP_NAME : 'Qrup'),
        teacherName: '',
      });
      setLoading(false);
      try {
        const data = await fetchGroupInvite(inviteCode);
        if (!cancelled && data?.groupName) {
          setPreview({ ...data, groupName: data.groupName || namedGroup || (publicGroup ? PUBLIC_GROUP_NAME : 'Qrup') });
        }
      } catch {
        /* forma açıq qalır */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, namedGroup, publicGroup, inviteCode]);

  useEffect(() => {
    if (!user || user.practice || user.role !== 'Student' || !preview) return;
    const row = subscribeToGroup(user, subscriptionFromInvite({
      inviteCode,
      preview,
      namedGroup,
      publicGroup,
    }));
    navigate('/student', { replace: true });
  }, [user, preview, inviteCode, namedGroup, publicGroup, navigate]);

  const onChange = (e) => {
    const { name, value } = e.target;
    if (name === 'email') setEmailEdited(value.trim() !== '' && value.trim().toLowerCase() !== suggestedEmail);
    setForm((f) => ({ ...f, [name]: value }));
  };

  const email = (emailEdited ? form.email : suggestedEmail || form.email).trim().toLowerCase();

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setError('');
    const problems = [];
    if (!form.firstName.trim() || !form.lastName.trim() || !form.fatherName.trim()) {
      problems.push('Ad, soyad və ata adını yazın.');
    }
    if (!/^\+?\d[\d\s()-]{6,}$/.test(form.phone.trim())) {
      problems.push('Valideynin WhatsApp nömrəsini rəqəmlə yazın. Məsələn: 0501234567.');
    }
    if (!STUDENT_EMAIL_RE.test(email)) {
      problems.push(`E-poçt ${STUDENT_EMAIL_HINT} olmalıdır. Ad, soyad və ata adı yazılanda ünvan özü yaranır. Adi Gmail qəbul olunmur.`);
    }
    if (String(form.password || '').length < 4) problems.push('Şifrə ən azı 4 simvol olmalıdır.');
    if (problems.length) {
      setError(problems.join('\n'));
      return;
    }
    setSaving(true);
    try {
      if (form.dreamUniversity.trim() || form.dreamMajor.trim()) {
        const uni = universityById(form.dreamUniversity.trim());
        if (form.dreamUniversity.trim() && !uni) {
          setError('Universiteti siyahıdan seçin.');
          setSaving(false);
          return;
        }
        localDb.saveDreamPending(email, {
          universityId: uni?.id || '',
          university: uni?.name || '',
          major: form.dreamMajor.trim(),
          image: uni?.image || '',
        });
      }
      const result = await registerStudentInvite({
        inviteCode,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        fatherName: form.fatherName.trim(),
        phone: form.phone.trim(),
        email,
        password: form.password,
        grade: form.grade,
        independent: openJoin,
      });
      persistStudentGrade({ id: result?.id || result?.userId, email }, form.grade);
      if (openJoin) {
        try {
          const token = result?.token || result?.Token || result?.accessToken;
          let signed = null;
          if (token) {
            signed = completeLogin({
              ...result,
              token,
              email: result.email || result.Email || email,
              role: result.role || result.Role || 'Student',
            });
          } else {
            signed = await login({ email, password: form.password });
          }
          const signedUser = signed || { id: result?.id, role: 'Student', email };
          persistStudentGrade(signedUser, form.grade);
          subscribeToGroup(signedUser, subscriptionFromInvite({
            inviteCode,
            preview,
            namedGroup,
            publicGroup,
          }));
          navigate('/student', { replace: true });
          return;
        } catch (err) {
          const apiMsg = err?.response?.data?.message;
          setDone({
            ...result,
            email,
            message: apiMsg
              ? `Hesab yaradıldı (${email}). Bu qrupda müəllim icazəsi tələb olunmur. Giriş hələ açılmayıbsa bir neçə saniyə sonra yenidən daxil olun.`
              : 'Hesabınız açıldı. E-poçt və şifrə ilə daxil ola bilərsiniz.',
          });
          return;
        }
      }
      setDone({
        ...result,
        email,
        message: 'Bu müəllimin qrupundasınız. «Yeni şagirdlər»də icazə verdikdən sonra daxil ola bilərsiniz.',
      });
    } catch (err) {
      setError(errorMessage(err, 'Qeydiyyat göndərilmədi.'));
    } finally {
      setSaving(false);
    }
  };

  if (user && !user.practice && user.role === 'Student') {
    return (
      <AuthFrame>
        <h1>Qeydiyyat</h1>
        <p className="af-lead">{preview?.groupName || 'Qrup'} abunələr siyahınıza əlavə edilir.</p>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame>
      <Link to="/register" className="af-back">Geri</Link>
      {loading ? (
        <p className="af-lead">Link yoxlanılır...</p>
      ) : done ? (
        <>
          <h1>Qeydiyyat</h1>
          <p className="af-lead">
            {done.message
              || (openJoin
                ? 'Hesabınız açıldı. E-poçt və şifrə ilə daxil ola bilərsiniz.'
                : 'Müəllim «Yeni şagirdlər»də icazə verdikdən sonra e-poçt və şifrə ilə daxil ola bilərsiniz. Şifrəni yadda saxlayın.')}
          </p>
          <p className="af-hint">{done.email}</p>
          <p className="af-quiet"><Link to="/login">Daxil olun</Link></p>
        </>
      ) : !preview ? (
        <>
          <h1>Qeydiyyat</h1>
          <p className="af-error">{error || 'Link etibarsızdır.'}</p>
        </>
      ) : (
        <>
          <h1>Qeydiyyat</h1>
          <p className="af-lead">
            {publicGroup
              ? 'Şagird hesabı üçün aşağıdakı məlumatları yazın. E-poçt ad.soyad_ataadi@gmail.com olur.'
              : openJoin
                ? 'Şagird hesabı üçün aşağıdakı məlumatları yazın. Bu qrupda müəllimin icazəsi tələb olunmur.'
                : 'Şagird hesabı üçün aşağıdakı məlumatları yazın. Yeni şagird yalnız bu müəllimin hesabına düşür.'}
          </p>
          {error ? <p className="af-error">{error}</p> : null}
          <form onSubmit={submit} noValidate>
            {publicGroup ? null : (
              <AuthRow label="Qrup" htmlFor="s-group">
                <input id="s-group" value={preview.groupName} readOnly disabled />
              </AuthRow>
            )}
            <AuthRow label="Ad" htmlFor="s-first">
              <input id="s-first" name="firstName" required value={form.firstName} onChange={onChange} />
            </AuthRow>
            <AuthRow label="Soyad" htmlFor="s-last">
              <input id="s-last" name="lastName" required value={form.lastName} onChange={onChange} />
            </AuthRow>
            <AuthRow label="Ata adı" htmlFor="s-father">
              <input id="s-father" name="fatherName" required value={form.fatherName} onChange={onChange} />
            </AuthRow>
            <AuthRow label="WhatsApp" htmlFor="s-phone">
              <input id="s-phone" name="phone" required value={form.phone} onChange={onChange} placeholder="0501234567" />
              <p className="af-hint">İmtahan bitəndə ətraflı nəticə bu nömrəyə açılır.</p>
            </AuthRow>
            <AuthRow label="E-poçt" htmlFor="s-email">
              <input
                id="s-email"
                type="text"
                inputMode="email"
                autoComplete="off"
                name="email"
                required
                value={emailEdited ? form.email : suggestedEmail || form.email}
                onChange={onChange}
                placeholder={STUDENT_EMAIL_HINT}
              />
              <p className="af-hint">
                {suggestedEmail
                  ? `Giriş ünvanı: ${suggestedEmail}`
                  : 'Ad, soyad və ata adı yazın. Ünvan belə yaranır: nigar.eliyeva_veli@gmail.com'}
              </p>
            </AuthRow>
            <AuthRow label="Universitet" htmlFor="s-uni">
              <select id="s-uni" name="dreamUniversity" value={form.dreamUniversity} onChange={onChange}>
                <option value="">Seçin</option>
                {AZERBAIJAN_UNIVERSITIES.map((row) => (
                  <option key={row.id} value={row.id}>{row.name}</option>
                ))}
              </select>
            </AuthRow>
            <AuthRow label="İxtisas" htmlFor="s-major">
              <input id="s-major" name="dreamMajor" value={form.dreamMajor} onChange={onChange} />
            </AuthRow>
            <AuthRow label="Sinif" htmlFor="s-grade">
              <select id="s-grade" name="grade" value={form.grade} onChange={onChange} required>
                {PREFERENCE_OPTIONS.grades.map((row) => (
                  <option key={row} value={row}>{gradeLabel(row)} sinif</option>
                ))}
              </select>
              <p className="af-hint">10-cu sinif bankda ayrıca test yoxdur — 9 və 11-ci sinifdən eyni mövzular açılır.</p>
            </AuthRow>
            <AuthRow label="Şifrə" htmlFor="s-pass">
              <input id="s-pass" type="password" name="password" required minLength={4} value={form.password} onChange={onChange} />
              <p className="af-hint">
                {openJoin
                  ? 'Şifrəni yadda saxlayın.'
                  : 'Şifrəni yadda saxlayın. Göndərdikdən sonra yalnız bu müəllimin «Yeni şagirdlər» siyahısına düşəcəksiniz.'}
              </p>
            </AuthRow>
            <div className="af-actions">
              <button type="submit" className="af-btn" disabled={saving}>
                {saving ? 'Göndərilir...' : 'Davam et'}
              </button>
            </div>
          </form>
          <p className="af-quiet">
            Hesabınız var? <Link to="/login">Daxil olun</Link>
          </p>
        </>
      )}
    </AuthFrame>
  );
}
