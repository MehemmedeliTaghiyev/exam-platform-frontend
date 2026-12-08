import { Link } from 'react-router-dom';
import { CONTACT_EMAIL, CONTACT_MAILTO } from '../../lib/contact';

const LEGAL = [
  { to: '/privacy', label: 'Məxfilik' },
  { to: '/terms', label: 'Şərtlər' },
  { to: '/support', label: 'Dəstək' },
  { to: '/delete-account', label: 'Hesabı sil' },
];

export default function Footer() {
  return (
    <footer id="elaqe">
      <Link to="/register" className="ep-gift">
        <span>Qeydiyyat</span>
        <span>Çünki təhsil millətimizin gələcəyidir.</span>
        <span className="ep-gift-arrow" aria-hidden="true">→</span>
      </Link>
      <div className="ep-footer">
        <div className="ep-footer-grid">
          <p className="ep-footer-brand">Exam<br />Pulse</p>
          <div>
            <p className="ep-footer-label">ExamPulse</p>
            <p>exampulse.az</p>
            <p>Azərbaycan</p>
          </div>
          <div>
            <p className="ep-footer-label">Əlaqə</p>
            <a href={CONTACT_MAILTO}>{CONTACT_EMAIL}</a>
            <Link to="/support">Dəstək</Link>
          </div>
          <div className="ep-social" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path fill="currentColor" d="M14 9h3V6h-3c-2.2 0-4 1.8-4 4v2H8v3h2v7h3v-7h2.6l.4-3H13v-2c0-.6.4-1 1-1z" /></svg>
            <svg viewBox="0 0 24 24"><path fill="currentColor" d="M6.5 9H4V20h2.5V9zM5.2 4A1.6 1.6 0 1 0 5.2 7.2 1.6 1.6 0 0 0 5.2 4zM20 20h-2.5v-5.6c0-1.6-.6-2.6-2-2.6-1 0-1.6.7-1.9 1.4-.1.2-.1.6-.1.9V20H11V9h2.4v1.5c.4-.7 1.3-1.8 3.2-1.8 2.3 0 4 1.5 4 4.8V20z" /></svg>
            <svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" strokeWidth="1.6" d="M8 4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z" /><circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" strokeWidth="1.6" /><circle cx="17.2" cy="6.8" r="0.8" fill="currentColor" /></svg>
            <svg viewBox="0 0 24 24"><path fill="currentColor" d="M22 12.2s0-3.2-.4-4.6c-.2-.9-.9-1.6-1.8-1.8C18.2 5.4 12 5.4 12 5.4s-6.2 0-7.8.4c-.9.2-1.6.9-1.8 1.8C2 9 2 12.2 2 12.2s0 3.2.4 4.6c.2.9.9 1.6 1.8 1.8 1.6.4 7.8.4 7.8.4s6.2 0 7.8-.4c.9-.2 1.6-.9 1.8-1.8.4-1.4.4-4.6.4-4.6zM10 15.5v-6.6l5.2 3.3-5.2 3.3z" /></svg>
            <svg viewBox="0 0 24 24"><path fill="currentColor" d="M14.7 10.3 22.4 2h-1.8l-6.7 7.2L8.2 2H2l8.1 11.2L2 22h1.8l7.1-7.6L15.6 22H22l-7.3-11.7zm-2.5 2.7-.8-1.1L4.5 3.3h2.8l5.2 7 .8 1.1 6.7 9.3h-2.8l-5.5-7.7z" /></svg>
          </div>
        </div>
        <div className="ep-footer-legal">
          <p>© 2026 ExamPulse</p>
          <nav aria-label="Hüquqi">
            {LEGAL.map((item) => (
              <Link key={item.to} to={item.to}>{item.label}</Link>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
}
