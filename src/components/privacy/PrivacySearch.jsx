import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DOCS, KINDS, docHaystack, plainText } from './content';

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="m15.5 15.5 5 5" fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

function snippet(doc, query) {
  const hay = docHaystack(doc);
  const folded = hay.toLocaleLowerCase('az');
  const needle = query.toLocaleLowerCase('az');
  const at = folded.indexOf(needle);
  if (at < 0) return plainText(doc.intro[0] || '');
  const start = Math.max(0, at - 70);
  const end = Math.min(hay.length, at + needle.length + 110);
  const slice = hay.slice(start, end).replace(/\s+/g, ' ').trim();
  return `${start > 0 ? '…' : ''}${slice}${end < hay.length ? '…' : ''}`;
}

export default function PrivacySearch() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const sort = params.get('sort') === 'title' ? 'title' : 'relevance';
  const view = params.get('view') === 'list' ? 'list' : 'grid';
  const typeKey = params.get('type') || '';
  const applied = typeKey.split(',').filter(Boolean);
  const [draft, setDraft] = useState(q);
  const [picked, setPicked] = useState(() => new Set(applied));

  useEffect(() => {
    setDraft(q);
  }, [q]);

  useEffect(() => {
    setPicked(new Set(typeKey.split(',').filter(Boolean)));
  }, [typeKey]);

  const results = useMemo(() => {
    const needle = q.trim().toLocaleLowerCase('az');
    const allowed = new Set(applied);
    const rows = DOCS.filter((doc) => !allowed.size || allowed.has(doc.kind)).map((doc) => {
      const hay = docHaystack(doc).toLocaleLowerCase('az');
      const title = doc.title.toLocaleLowerCase('az');
      let score = 0;
      if (!needle) score = 1;
      else if (title.includes(needle)) score = 5;
      else if (hay.includes(needle)) score = 2;
      return { doc, score };
    }).filter((row) => row.score > 0);

    rows.sort((a, b) => {
      if (sort === 'title') return a.doc.title.localeCompare(b.doc.title, 'az');
      return b.score - a.score || a.doc.title.localeCompare(b.doc.title, 'az');
    });
    return rows;
  }, [q, sort, typeKey]);

  const write = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries(patch).forEach(([key, value]) => {
      if (!value) next.delete(key);
      else next.set(key, value);
    });
    setParams(next);
  };

  const onSearch = (event) => {
    event.preventDefault();
    write({ q: draft.trim() });
  };

  const applyFilters = () => {
    write({ type: [...picked].join(',') });
  };

  const clearFilters = () => {
    setPicked(new Set());
    write({ type: '' });
  };

  const toggleKind = (id) => {
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const searched = q.trim().length > 0;

  return (
    <div className="priv-search">
      <aside className="priv-filters">
        <h2>Filtrlər</h2>
        <ul>
          {KINDS.map((kind) => (
            <li key={kind.id}>
              <label>
                <input
                  type="checkbox"
                  checked={picked.has(kind.id)}
                  onChange={() => toggleKind(kind.id)}
                />
                {kind.label}
              </label>
            </li>
          ))}
        </ul>
        <button type="button" className="priv-apply" onClick={applyFilters}>Tətbiq et</button>
        <button type="button" className="priv-clear" onClick={clearFilters}>Filtrləri təmizlə</button>
      </aside>
      <div className="priv-search-main">
        <form className="priv-search-bar" onSubmit={onSearch}>
          <label className="sr-only" htmlFor="priv-page-q">Axtarış sözü</label>
          <input
            id="priv-page-q"
            type="search"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button type="submit">
            Axtar
            <SearchIcon />
          </button>
        </form>
        {searched ? (
          <div className="priv-meta">
            <p>{results.length} nəticə “{q.trim()}” üçün</p>
            <div className="priv-tools">
              <span>Sırala</span>
              <button type="button" className="priv-sort" onClick={() => write({ sort: sort === 'title' ? '' : 'title' })}>
                {sort === 'title' ? 'Ad' : 'Uyğunluq'}
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M7 7h10M4 12h16M8 17h8" fill="none" stroke="currentColor" strokeWidth="1.8" />
                </svg>
              </button>
              <button
                type="button"
                className={`priv-view ${view === 'list' ? 'is-on' : ''}`}
                aria-label="Siyahı"
                onClick={() => write({ view: 'list' })}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 7h14M5 12h14M5 17h14" fill="none" stroke="currentColor" strokeWidth="2" />
                </svg>
              </button>
              <button
                type="button"
                className={`priv-view ${view === 'grid' ? 'is-on' : ''}`}
                aria-label="Tor"
                onClick={() => write({ view: '' })}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 5h6v6H5zM13 5h6v6h-6zM5 13h6v6H5zM13 13h6v6h-6z" fill="none" stroke="currentColor" strokeWidth="1.8" />
                </svg>
              </button>
            </div>
          </div>
        ) : (
          <p className="priv-hint">Sorğunu yazıb Axtar düyməsini basın.</p>
        )}
        {searched && results.length === 0 ? (
          <div className="priv-empty">
            <p>Axtarış meyarlarına uyğun nəticə yoxdur.</p>
            <p>Başqa axtarış yoxlayın.</p>
          </div>
        ) : null}
        {searched && results.length > 0 ? (
          <div className={`priv-hits ${view === 'list' ? 'is-list' : 'is-grid'}`}>
            {results.map(({ doc }) => (
              <article key={doc.path} className="priv-hit">
                <small>{KINDS.find((kind) => kind.id === doc.kind)?.label}</small>
                <h3><Link to={doc.path}>{doc.title}</Link></h3>
                <p>{snippet(doc, q.trim())}</p>
              </article>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
