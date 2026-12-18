import { useContext, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import AuthFrame, { AuthRow } from '../components/auth/AuthFrame';
import { localDb } from '../lib/localDb';
import { PREFERENCE_OPTIONS } from '../lib/storageCatalog';
import { errorMessage } from '../lib/utils';
import { publicJoinPath } from '../lib/publicGroup';
import { wrapTrialMessage } from '../lib/driveLinks';
import { createTeacherDriveFolder } from '../lib/teacherDrive';
import { buildTeacherEmail, TEACHER_EMAIL_HINT, TEACHER_EMAIL_RE } from '../lib/studentEmail';

function TeacherForm() {
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    position: '',
    teachingSubject: '',
    phone: '',
    email: '',
    password: '',
  });
  const [emailEdited, setEmailEdited] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { register } = useContext(AuthContext);
  const navigate = useNavigate();
  const suggestedEmail = buildTeacherEmail(formData.firstName, formData.lastName);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'email') {
      setEmailEdited(value.trim() !== '' && value.trim().toLowerCase() !== suggestedEmail);
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const email = (emailEdited ? formData.email : suggestedEmail || formData.email).trim().toLowerCase();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const problems = [];
    if (!formData.firstName.trim() || !formData.lastName.trim()) problems.push('Ad və soyadı yazın.');
    if (!formData.position.trim()) problems.push('Konum yazın. Məsələn: Bakı, Nəsimi.');
    if (!formData.teachingSubject.trim()) problems.push('Hansı fənn müəllimi olduğunuzu seçin.');
    if (!/^\+?\d[\d\s()-]{6,}$/.test(formData.phone.trim())) problems.push('Əlaqə nömrəsini rəqəmlə yazın. Məsələn: 0501234567.');
    if (!TEACHER_EMAIL_RE.test(email)) problems.push(`E-poçt ${TEACHER_EMAIL_HINT} olmalıdır. Ad və soyad yazılanda ünvan özü yaranır.`);
    if (String(formData.password || '').length < 4) problems.push('Şifrə ən azı 4 simvol olmalıdır.');
    if (problems.length) {
      setError(problems.join('\n'));
      return;
    }
    setLoading(true);
    const fullName = [formData.firstName, formData.lastName].filter(Boolean).join(' ').trim();
    let driveFolderUrl = '';
    try {
      const folder = await createTeacherDriveFolder(fullName);
      driveFolderUrl = folder?.url || '';
    } catch {
      driveFolderUrl = '';
    }
    const trialMessage = wrapTrialMessage('Hesab aktivdir.', driveFolderUrl);
    const payload = {
      firstName: formData.firstName.trim(),
      lastName: formData.lastName.trim(),
      position: formData.position.trim(),
      phone: formData.phone.trim(),
      email,
      password: formData.password,
      role: 'Teacher',
      Role: 'Teacher',
      fullName,
      FullName: fullName,
      FirstName: formData.firstName.trim(),
      LastName: formData.lastName.trim(),
      Position: formData.position.trim(),
      Phone: formData.phone.trim(),
      Email: email,
      Password: formData.password,
      driveFolderUrl,
      DriveFolderUrl: driveFolderUrl,
      trialMessage,
      TrialMessage: trialMessage,
      isAccessEnabled: true,
      IsAccessEnabled: true,
      teachingSubject: formData.teachingSubject,
      TeachingSubject: formData.teachingSubject,
    };
    try {
      localDb.setTeacherSubject('', formData.teachingSubject, email);
      const signed = await register(payload);
      const createdId = signed?.id || signed?.userId || signed?.user?.id;
      if (createdId) localDb.setTeacherSubject(createdId, formData.teachingSubject, email);
      if (createdId && driveFolderUrl) localDb.setTeacherDriveFolder(createdId, driveFolderUrl);
      navigate('/teacher', { replace: true });
    } catch (err) {
      const taken = /artıq qeydiyyat/i.test(String(err?.response?.data?.message || ''));
      setError(errorMessage(
        err,
        taken
          ? 'Bu e-poçt artıq qeydiyyatdadır. E-poçt və şifrə ilə daxil olun.'
          : 'Qeydiyyat zamanı xəta baş verdi. Yazılan məlumatı yoxlayın.',
      ));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthFrame>
      <Link to="/register" className="af-back">Geri</Link>
      <h1>Qeydiyyat</h1>
      <p className="af-lead">Müəllim hesabı üçün aşağıdakı məlumatları yazın. Kabinet dərhal açılır.</p>
      {error ? <p className="af-error">{error}</p> : null}
      <form onSubmit={handleSubmit} noValidate>
        <AuthRow label="Ad" htmlFor="t-first">
          <input id="t-first" name="firstName" value={formData.firstName} onChange={handleChange} required />
        </AuthRow>
        <AuthRow label="Soyad" htmlFor="t-last">
          <input id="t-last" name="lastName" value={formData.lastName} onChange={handleChange} required />
        </AuthRow>
        <AuthRow label="Konum" htmlFor="t-pos">
          <input id="t-pos" name="position" value={formData.position} onChange={handleChange} required placeholder="Bakı, Nəsimi" />
        </AuthRow>
        <AuthRow label="Fənn" htmlFor="t-sub">
          <select id="t-sub" name="teachingSubject" value={formData.teachingSubject} onChange={handleChange} required>
            <option value="">Fənni seçin</option>
            {PREFERENCE_OPTIONS.subjects.map((subject) => (
              <option key={subject} value={subject}>{subject}</option>
            ))}
          </select>
        </AuthRow>
        <AuthRow label="Əlaqə nömrəsi" htmlFor="t-phone">
          <input id="t-phone" name="phone" value={formData.phone} onChange={handleChange} required placeholder="0501234567" />
        </AuthRow>
        <AuthRow label="E-poçt" htmlFor="t-email">
          <input
            id="t-email"
            type="text"
            inputMode="email"
            autoComplete="off"
            name="email"
            value={emailEdited ? formData.email : suggestedEmail || formData.email}
            onChange={handleChange}
            required
            placeholder={TEACHER_EMAIL_HINT}
          />
          <p className="af-hint">
            {suggestedEmail ? `Giriş ünvanı: ${suggestedEmail}` : 'Ad və soyad yazın. Ünvan belə yaranır: aysel_eliyeva@gmail.com'}
          </p>
        </AuthRow>
        <AuthRow label="Şifrə" htmlFor="t-pass">
          <input id="t-pass" type="password" name="password" value={formData.password} onChange={handleChange} required minLength={4} />
        </AuthRow>
        <div className="af-actions">
          <button type="submit" className="af-btn" disabled={loading}>
            {loading ? 'Gözləyin...' : 'Davam et'}
          </button>
        </div>
      </form>
      <p className="af-quiet">
        Hesabınız var? <Link to="/login">Daxil olun</Link>
      </p>
    </AuthFrame>
  );
}

export default function Register() {
  const path = useLocation().pathname;
  const navigate = useNavigate();
  const [who, setWho] = useState('teacher');
  const kind = path.endsWith('/student') ? 'student' : path.endsWith('/teacher') ? 'teacher' : 'hub';

  if (kind === 'student') {
    return <Navigate to={publicJoinPath()} replace />;
  }

  if (kind === 'teacher') return <TeacherForm />;

  const continueSignup = (event) => {
    event.preventDefault();
    if (who === 'student') navigate(publicJoinPath());
    else navigate('/register/teacher');
  };

  return (
    <AuthFrame>
      <h1>Qeydiyyat</h1>
      <p className="af-lead">Hesab yaratmaq üçün aşağıdakı məlumatı seçin.</p>
      <form onSubmit={continueSignup}>
        <AuthRow label="Kimsiniz">
          <div className="af-choices">
            <label>
              <input type="radio" name="who" value="teacher" checked={who === 'teacher'} onChange={() => setWho('teacher')} />
              Müəlliməm
            </label>
            <label>
              <input type="radio" name="who" value="student" checked={who === 'student'} onChange={() => setWho('student')} />
              Şagirdəm, repetitorum yoxdur
            </label>
          </div>
          <p className="af-hint">Repetitorun ExamPulse istifadə edirsə, burada yazılma. Müəllimin qrup linkini aç.</p>
        </AuthRow>
        <div className="af-actions">
          <button type="submit" className="af-btn">Davam et</button>
        </div>
      </form>
      <p className="af-quiet">
        Hesabınız var? <Link to="/login">Daxil olun</Link>
      </p>
    </AuthFrame>
  );
}
