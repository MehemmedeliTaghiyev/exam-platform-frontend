import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import BrandLogo from '../BrandLogo';
import { CONTACT_MAILTO } from '../../lib/contact';

const POLICY_PATHS = ['/privacy', '/terms', '/delete-account'];

function Chevron() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="m3.5 6 4.5 4.5L12.5 6" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="m15.5 15.5 5 5" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export default function PrivacyChrome({ banner, crumb, children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') || '');
  const [openMenu, setOpenMenu] = useState(null);

  useEffect(() => {
    setQuery(params.get('q') || '');
  }, [params]);

  useEffect(() => {
    setOpenMenu(null);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    const close = (event) => {
      if (!event.target.closest('.priv-nav')) setOpenMenu(null);
    };
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, []);

  const submitSearch = (event) => {
    event.preventDefault();
    const next = new URLSearchParams();
    const text = query.trim();
    if (text) next.set('q', text);
    navigate(`/privacy/search${next.toString() ? `?${next}` : ''}`);
  };

  const policiesOn = POLICY_PATHS.includes(location.pathname) || location.pathname.startsWith('/privacy/');
  const helpOn = location.pathname === '/support';

  const menus = [
    {
      id: 'policies',
      label: 'Siyasətlər',
      active: policiesOn,
      items: [
        { to: '/privacy', label: 'Məxfilik bəyanatı' },
        { to: '/terms', label: 'İstifadə şərtləri' },
      ],
    },
    {
      id: 'roles',
      label: 'Rollar',
      active: false,
      items: [
        { to: '/privacy#sagird', label: 'Şagird' },
        { to: '/privacy#muellim', label: 'Müəllim' },
      ],
    },
    {
      id: 'help',
      label: 'Kömək',
      active: helpOn,
      items: [
        { to: '/support', label: 'Dəstək' },
        { to: '/delete-account', label: 'Hesabı sil' },
        { to: '/privacy/login', label: 'ExamPulseKey' },
        { href: CONTACT_MAILTO, label: 'E-poçt yazın' },
      ],
    },
  ];

  return (
    <div className="priv-site">
      <div className="priv-top">EXAMPULSE</div>
      <header className="priv-head">
        <Link to="/privacy" className="priv-brand">
          <BrandLogo showName={false} size={46} />
          <span>
            <strong>EXAMPULSE</strong>
            <em>Məlumat təhlükəsizliyi və məxfilik</em>
          </span>
        </Link>
        <div className="priv-head-search">
          <form onSubmit={submitSearch}>
            <label className="sr-only" htmlFor="priv-head-q">Axtarış</label>
            <input
              id="priv-head-q"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              type="search"
            />
            <button type="submit">
              Axtar
              <SearchIcon />
            </button>
          </form>
          <Link to="/privacy/search">Axtarış</Link>
        </div>
      </header>
      <nav className="priv-nav" aria-label="Məxfilik bölməsi">
        <Link to="/privacy#giris">Haqqında</Link>
        {menus.slice(0, 2).map((menu) => (
          <Menu key={menu.id} menu={menu} open={openMenu === menu.id} onToggle={() => setOpenMenu(openMenu === menu.id ? null : menu.id)} />
        ))}
        <Link to="/privacy#prinsipler">Maarifləndirmə</Link>
        <Menu menu={menus[2]} open={openMenu === 'help'} onToggle={() => setOpenMenu(openMenu === 'help' ? null : 'help')} />
      </nav>
      {crumb?.length ? (
        <div className="priv-crumb">
          {crumb.map((item, index) => (
            <span key={`${item.label}-${index}`}>
              {index > 0 ? <span className="priv-crumb-sep"> &gt; </span> : null}
              {item.to ? <Link to={item.to}>{item.label}</Link> : <span>{item.label}</span>}
            </span>
          ))}
        </div>
      ) : null}
      {banner ? (
        <div className="priv-banner">
          <h1>{banner}</h1>
        </div>
      ) : null}
      {children}
    </div>
  );
}

function Menu({ menu, open, onToggle }) {
  return (
    <div className={`priv-drop ${menu.active ? 'is-active' : ''}`}>
      <button type="button" aria-expanded={open} onClick={onToggle}>
        {menu.label}
        <Chevron />
      </button>
      {open ? (
        <div className="priv-drop-panel" role="menu">
          {menu.items.map((item) => (
            item.href ? (
              <a key={item.label} href={item.href} role="menuitem">{item.label}</a>
            ) : (
              <Link key={item.label} to={item.to} role="menuitem">{item.label}</Link>
            )
          ))}
        </div>
      ) : null}
    </div>
  );
}
