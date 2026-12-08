import { useEffect, useId, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import BrandLogo from '../BrandLogo';
import { goToHash, scrollToHash } from '../../lib/scrollToHash';
import './publicChrome.css';

const HOW = [
  { href: '/register/student', title: 'Sınaq həll et', text: 'Fənni seç və sınağı tamamla' },
  { href: '/#ferq', title: 'Nəticə hesabatı', text: 'Mövzular üzrə faizlə nəticə', hash: 'ferq' },
  { href: '/#ferq', title: 'Zəif mövzuları gör', text: 'Növbəti addımı müəyyən et', hash: 'ferq' },
];

const TEACHERS = [
  { href: '/teachers', title: 'Müəllim axtar', text: 'Fənnə görə müəllim seç' },
  { href: '/register/teacher', title: 'Müəllim kimi qoşul', text: 'Sınaq yarat, şagird nəticələrini izlə' },
];

function Chevron() {
  return (
    <svg className="epn-chev" viewBox="0 0 16 16" aria-hidden="true">
      <path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export default function Header({ hideAuth = false }) {
  const location = useLocation();
  const navigate = useNavigate();
  const onAuthPage = /^\/(login|register)(\/|$)/.test(location.pathname);
  const hideAccount = hideAuth || onAuthPage;
  const menuId = useId();
  const searchId = useId();
  const [solid, setSolid] = useState(false);
  const [openMenu, setOpenMenu] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const locked = menuOpen || searchOpen;
    document.body.classList.toggle('epn-lock', locked);
    return () => document.body.classList.remove('epn-lock');
  }, [menuOpen, searchOpen]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      setOpenMenu(null);
      setSearchOpen(false);
      setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const goHash = (hash) => (event) => {
    if (!hash) return;
    event.preventDefault();
    setOpenMenu(null);
    setMenuOpen(false);
    setSearchOpen(false);
    if (location.pathname !== '/') {
      goToHash(navigate, hash);
      return;
    }
    if (location.hash !== `#${hash}`) {
      navigate({ pathname: '/', hash: `#${hash}` }, { replace: true });
    }
    window.setTimeout(() => scrollToHash(hash), 30);
  };

  const submitSearch = (event) => {
    event.preventDefault();
    const q = query.trim();
    setSearchOpen(false);
    setMenuOpen(false);
    navigate(q ? `/teachers?q=${encodeURIComponent(q)}` : '/teachers');
  };

  const toggleDrop = (key) => {
    setOpenMenu((current) => (current === key ? null : key));
  };

  return (
    <>
      <header className={`epn-header ${solid ? 'is-solid' : ''}`}>
        <div className="epn-bar">
          <Link to="/" className="epn-brand" aria-label="ExamPulse ana səhifə" onClick={() => setMenuOpen(false)}>
            <BrandLogo showName={false} size={52} />
            <span className="epn-wm">
              <i />
              <span><b>Exam</b><b>Pulse</b></span>
            </span>
          </Link>

          <nav className="epn-main" aria-label="Əsas naviqasiya">
            <ul>
              <li
                className={`epn-item ${openMenu === 'how' ? 'is-open' : ''}`}
                onMouseEnter={() => setOpenMenu('how')}
                onMouseLeave={() => setOpenMenu((current) => (current === 'how' ? null : current))}
              >
                <button type="button" aria-expanded={openMenu === 'how'} aria-haspopup="true" onClick={() => toggleDrop('how')}>
                  Necə işləyir
                  <Chevron />
                </button>
                <div className="epn-drop">
                  {HOW.map((item) => (
                    <Link key={item.title} to={item.href} onClick={item.hash ? goHash(item.hash) : () => setOpenMenu(null)}>
                      <strong>{item.title}</strong>
                      <span>{item.text}</span>
                    </Link>
                  ))}
                </div>
              </li>
              <li
                className={`epn-item ${openMenu === 'teachers' ? 'is-open' : ''}`}
                onMouseEnter={() => setOpenMenu('teachers')}
                onMouseLeave={() => setOpenMenu((current) => (current === 'teachers' ? null : current))}
              >
                <button type="button" aria-expanded={openMenu === 'teachers'} aria-haspopup="true" onClick={() => toggleDrop('teachers')}>
                  Müəllim tap
                  <Chevron />
                </button>
                <div className="epn-drop">
                  {TEACHERS.map((item) => (
                    <Link key={item.title} to={item.href} onClick={() => setOpenMenu(null)}>
                      <strong>{item.title}</strong>
                      <span>{item.text}</span>
                    </Link>
                  ))}
                </div>
              </li>
              <li className="epn-item">
                <Link to="/#elaqe" onClick={goHash('elaqe')}>Əlaqə</Link>
              </li>
            </ul>
          </nav>

          <div className="epn-tools">
            <button
              type="button"
              className="epn-icon"
              aria-label="Axtarış"
              aria-expanded={searchOpen}
              aria-controls={searchId}
              onClick={() => {
                setSearchOpen((open) => !open);
                setOpenMenu(null);
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-4-4" />
              </svg>
            </button>
            {hideAccount ? null : <Link to="/login" className="epn-signin">Daxil ol</Link>}
            {hideAccount ? null : <Link to="/register" className="epn-cta">Qeydiyyat</Link>}
            <button
              type="button"
              className="epn-icon epn-burger"
              aria-label="Menyunu aç"
              aria-expanded={menuOpen}
              aria-controls={menuId}
              onClick={() => {
                setMenuOpen(true);
                setSearchOpen(false);
                setOpenMenu(null);
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      {searchOpen ? (
        <div className="epn-search" id={searchId}>
          <form onSubmit={submitSearch} role="search">
            <label className="epn-sr" htmlFor={`${searchId}-input`}>Axtarış</label>
            <div className="epn-search-field">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-4-4" />
              </svg>
              <input
                id={`${searchId}-input`}
                type="search"
                value={query}
                placeholder="Fənn, mövzu və ya müəllim axtar"
                autoFocus
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <button type="submit" className="epn-search-go">
              Nəticələrə bax
              <span aria-hidden="true">→</span>
            </button>
          </form>
          <button type="button" className="epn-search-close" onClick={() => setSearchOpen(false)}>Bağla</button>
        </div>
      ) : null}

      <div className={`epn-menu ${menuOpen ? 'is-open' : ''}`} id={menuId} role="dialog" aria-modal="true" aria-label="Menyu" hidden={!menuOpen}>
        <div className="epn-menu-top">
          <Link to="/" className="epn-brand" aria-label="ExamPulse" onClick={() => setMenuOpen(false)}>
            <BrandLogo showName={false} size={48} />
            <span className="epn-wm epn-wm-stay">
              <i />
              <span><b>Exam</b><b>Pulse</b></span>
            </span>
          </Link>
          <button type="button" className="epn-icon epn-close" aria-label="Menyunu bağla" onClick={() => setMenuOpen(false)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M5 5l14 14M19 5 5 19" />
            </svg>
          </button>
        </div>
        <div className="epn-menu-big">
          <div>
            <Link to="/#ferq" onClick={goHash('ferq')}>Necə işləyir</Link>
            <Link to="/teachers" onClick={() => setMenuOpen(false)}>Müəllim tap</Link>
            <Link to="/#imkanlar" onClick={goHash('imkanlar')}>Fənnlər</Link>
            <Link to="/#elaqe" onClick={goHash('elaqe')}>Əlaqə</Link>
          </div>
          <div className="epn-menu-side">
            {hideAccount ? null : <Link to="/login" onClick={() => setMenuOpen(false)}>Daxil ol</Link>}
            <Link to="/register/teacher" onClick={() => setMenuOpen(false)}>Müəllim kimi qoşul</Link>
            {hideAccount ? null : <Link to="/register" className="epn-cta" onClick={() => setMenuOpen(false)}>Qeydiyyat</Link>}
          </div>
        </div>
      </div>
    </>
  );
}
