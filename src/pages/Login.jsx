import { useContext, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AuthFrame, { AuthRow } from '../components/auth/AuthFrame';
import { AuthContext } from '../context/AuthContext';
import { readBrowserCredential, readRemembered, saveRemembered } from '../lib/rememberLogin';
import { errorMessage } from '../lib/utils';

export default function Login() {
  const saved = readRemembered();
  const [email, setEmail] = useState(saved.email);
  const [password, setPassword] = useState(saved.password);
  const [remember, setRemember] = useState(saved.rememberEmail || saved.rememberPassword);
  const [rememberPassword, setRememberPassword] = useState(saved.rememberPassword);
  const [showPassword, setShowPassword] = useState(false);
  const location = useLocation();
  const [error, setError] = useState(() => location.state?.notice || sessionStorage.getItem('login_notice') || '');

  useEffect(() => {
    const id = window.setTimeout(() => sessionStorage.removeItem('login_notice'), 1500);
    return () => window.clearTimeout(id);
  }, []);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { login } = useContext(AuthContext);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    readBrowserCredential().then((cred) => {
      if (cancelled || !cred?.email || !cred?.password) return;
      setEmail((value) => value || cred.email);
      setPassword((value) => value || cred.password);
      setRemember(true);
      setRememberPassword(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      const userData = await login({ email, password });
      saveRemembered({
        email,
        password,
        rememberEmail: remember || rememberPassword,
        rememberPassword,
      });
      const next = new URLSearchParams(location.search).get('next') || '';
      const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '';
      if (safeNext && userData?.role === 'Student' && safeNext.startsWith('/student')) navigate(safeNext);
      else if (userData?.role === 'Admin') navigate(safeNext.startsWith('/admin') ? safeNext : '/admin');
      else if (userData?.role === 'Teacher') navigate(safeNext.startsWith('/teacher') ? safeNext : '/teacher');
      else navigate('/student');
    } catch (err) {
      if (!remember && !rememberPassword) {
        saveRemembered({ email: '', password: '', rememberEmail: false, rememberPassword: false });
      }
      if (err?.response?.data?.code === 'ACCESS_CLOSED') {
        const apiMsg = String(err.response.data.message || '');
        if (/müəllim təsdiq/i.test(apiMsg)) setError(apiMsg);
        else if (/admin təsdiq/i.test(apiMsg)) setError('Qeydiyyatdan sonra kabinet dərhal açılır. E-poçt və şifrəni yoxlayıb yenidən daxil olun.');
        else setError(apiMsg || 'Giriş hazırda bağlıdır. Məlumatları yoxlayıb yenidən cəhd edin.');
      } else {
        setError(errorMessage(err, 'Giriş uğursuz oldu. Nömrə, e-poçt və ya şifrə yanlışdır.'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthFrame>
      <h1>Daxil ol</h1>
      <p className="af-note">
        Daxil olmaq üçün <a href="#login-email">e-poçtunuzu və ya nömrənizi</a> və <a href="#login-password">şifrənizi</a> yazın.
      </p>
      {error ? <p className="af-error">{error}</p> : null}
      <form onSubmit={handleSubmit}>
        <AuthRow label="E-poçt və ya nömrə" htmlFor="login-email">
          <input
            id="login-email"
            type="text"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
            required
          />
        </AuthRow>
        <AuthRow label="Şifrə" htmlFor="login-password">
          <div className="af-inline">
            <span className="af-pass">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
              >
                {showPassword ? 'Gizlət' : 'Göstər'}
              </button>
            </span>
            <Link to="/forgot-password">Şifrəni unutmusunuz?</Link>
          </div>
        </AuthRow>
        <AuthRow label="">
          <div className="af-checks">
            <label htmlFor="login-remember">
              <input
                id="login-remember"
                type="checkbox"
                checked={remember || rememberPassword}
                onChange={(e) => {
                  const on = e.target.checked;
                  setRemember(on);
                  if (!on) setRememberPassword(false);
                }}
              />
              Məni xatırla
            </label>
            <label htmlFor="login-remember-password">
              <input
                id="login-remember-password"
                type="checkbox"
                checked={rememberPassword}
                onChange={(e) => {
                  const on = e.target.checked;
                  setRememberPassword(on);
                  if (on) setRemember(true);
                }}
              />
              Şifrəni xatırla
            </label>
            {rememberPassword ? <p className="af-hint">Şifrə yalnız bu cihazda saxlanır.</p> : null}
          </div>
        </AuthRow>
        <div className="af-actions">
          <button type="submit" className="af-btn" disabled={isSubmitting}>
            {isSubmitting ? 'Gözləyin...' : 'Daxil ol'}
          </button>
        </div>
      </form>
      <p className="af-quiet">
        Hesabınız yoxdur? <Link to="/register">Qeydiyyat</Link>
      </p>
    </AuthFrame>
  );
}
