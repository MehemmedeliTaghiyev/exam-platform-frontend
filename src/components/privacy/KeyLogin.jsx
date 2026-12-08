import { useContext, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import BrandLogo from '../BrandLogo';
import { errorMessage, normalizeRole } from '../../lib/utils';

export default function KeyLogin() {
  const { user, login, logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const [ask, setAsk] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const onSubmit = async (event) => {
    event.preventDefault();
    setError('');
    if (normalizeRole(user?.role) === 'Admin' && !ask) {
      navigate('/admin');
      return;
    }
    if (!ask) {
      setAsk(true);
      return;
    }
    setBusy(true);
    try {
      const signed = await login({ email, password });
      if (normalizeRole(signed?.role) !== 'Admin') {
        logout();
        setError('ExamPulseKey yalnız inzibatçılar üçündür.');
        return;
      }
      navigate('/admin');
    } catch (err) {
      setError(errorMessage(err, 'Giriş uğursuz oldu. E-poçt və ya şifrə yanlışdır.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="priv-key">
      <div className="priv-key-stage">
        <form className="priv-key-card" onSubmit={onSubmit}>
          <p className="priv-key-mark">EXAMPULSE<b>KEY</b></p>
          <h1>Daxil ol</h1>
          <p className="priv-key-note">Yalnız inzibatçı ExamPulseKey ilə girə bilər.</p>
          {error ? <p className="priv-key-error">{error}</p> : null}
          {ask ? (
            <div className="priv-key-fields">
              <label htmlFor="key-email">E-poçt</label>
              <input
                id="key-email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
              <label htmlFor="key-password">Şifrə</label>
              <input
                id="key-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </div>
          ) : null}
          <button className="priv-key-btn" type="submit" disabled={busy}>
            {busy ? 'Yoxlanılır' : 'ExamPulseKey ilə daxil ol'}
            <span className="priv-key-orb" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M5 12h12M13 7l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
            </span>
          </button>
          <Link className="priv-key-support" to="/support">Dəstəklə əlaqə</Link>
        </form>
      </div>
      <footer className="priv-key-foot">
        <BrandLogo showName={false} size={36} />
        <span>EXAMPULSE</span>
      </footer>
    </div>
  );
}
