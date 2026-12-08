import { Link } from 'react-router-dom';
import Header from '../home/Header';
import { CONTACT_MAILTO } from '../../lib/contact';
import './authFrame.css';

export function AuthRow({ label, htmlFor, children }) {
  return (
    <div className="af-row">
      {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}
      <div className="af-control">{children}</div>
    </div>
  );
}

export default function AuthFrame({ children }) {
  return (
    <div className="af-page">
      <Header />
      <main className="af-main">{children}</main>
      <footer className="af-foot">
        <p>© 2026 ExamPulse</p>
        <nav aria-label="Hüquqi">
          <Link to="/privacy">Məxfilik</Link>
          <Link to="/terms">Şərtlər</Link>
          <Link to="/support">Dəstək</Link>
        </nav>
        <a href={CONTACT_MAILTO} aria-label="E-poçt">exampulse.az@gmail.com</a>
      </footer>
    </div>
  );
}
