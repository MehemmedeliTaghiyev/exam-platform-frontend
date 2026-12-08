import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthFrame, { AuthRow } from '../components/auth/AuthFrame';
import { requestPasswordSms, resetPasswordWithSms } from '../lib/examApi';
import { errorMessage } from '../lib/utils';

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [step, setStep] = useState('ask');
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [masked, setMasked] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const payload = () => {
    const value = identifier.trim();
    if (value.includes('@')) return { email: value, phone: '' };
    return { email: '', phone: value };
  };

  const sendCode = async (e) => {
    e.preventDefault();
    setError('');
    if (!identifier.trim()) {
      setError('E-poçt və ya telefon nömrəsini yazın.');
      return;
    }
    setBusy(true);
    try {
      const res = await requestPasswordSms(payload());
      setMasked(res?.maskedPhone || res?.MaskedPhone || '');
      setStep('reset');
    } catch (err) {
      setError(errorMessage(err, 'SMS göndərilmədi.'));
    } finally {
      setBusy(false);
    }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    setError('');
    if (!/^\d{6}$/.test(code.trim())) {
      setError('SMS-dəki 6 rəqəmli kodu yazın.');
      return;
    }
    if (password.length < 4) {
      setError('Yeni şifrə ən azı 4 simvol olmalıdır.');
      return;
    }
    if (password !== confirm) {
      setError('Şifrələr eyni deyil.');
      return;
    }
    setBusy(true);
    try {
      await resetPasswordWithSms({ ...payload(), code: code.trim(), newPassword: password });
      navigate('/login', { state: { notice: 'Şifrə yeniləndi. Yeni şifrə ilə daxil olun.' } });
    } catch (err) {
      setError(errorMessage(err, 'Kod yanlışdır və ya vaxtı bitib.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame>
      <h1>Şifrə</h1>
      <p className="af-note">
        {step === 'ask'
          ? 'E-poçt və ya telefon yazın. Kod qeydiyyatdakı nömrənizə SMS ilə gələcək.'
          : `Kod ${masked || 'nömrənizə'} göndərildi. SMS-i yazıb yeni şifrə qoyun.`}
      </p>
      {error ? <p className="af-error">{error}</p> : null}
      {step === 'ask' ? (
        <form onSubmit={sendCode}>
          <AuthRow label="E-poçt və ya telefon" htmlFor="reset-id">
            <input
              id="reset-id"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="0501234567 və ya e-poçt"
              autoComplete="username"
              required
            />
          </AuthRow>
          <div className="af-actions">
            <button type="submit" className="af-btn" disabled={busy}>
              {busy ? 'Göndərilir...' : 'Davam et'}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={savePassword}>
          <AuthRow label="SMS kodu" htmlFor="reset-code">
            <input
              id="reset-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              required
            />
          </AuthRow>
          <AuthRow label="Yeni şifrə" htmlFor="reset-pass">
            <span className="af-pass">
              <input
                id="reset-pass"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                required
                minLength={4}
              />
              <button type="button" onClick={() => setShowPassword((v) => !v)}>
                {showPassword ? 'Gizlət' : 'Göstər'}
              </button>
            </span>
          </AuthRow>
          <AuthRow label="Təkrar" htmlFor="reset-confirm">
            <input
              id="reset-confirm"
              type={showPassword ? 'text' : 'password'}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              required
              minLength={4}
            />
          </AuthRow>
          <div className="af-actions">
            <button type="submit" className="af-btn" disabled={busy}>
              {busy ? 'Yenilənir...' : 'Şifrəni yenilə'}
            </button>
          </div>
          <p className="af-quiet">
            <button type="button" className="af-back" disabled={busy} onClick={sendCode}>Kodu yenidən göndər</button>
          </p>
        </form>
      )}
      <p className="af-quiet">
        <Link to="/login">Girişə qayıt</Link>
      </p>
    </AuthFrame>
  );
}
