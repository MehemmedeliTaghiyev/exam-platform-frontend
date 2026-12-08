import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { renderRich } from './rich';

export default function PrivacyDoc({ doc }) {
  const { hash } = useLocation();
  const [open, setOpen] = useState(() => new Set(doc.sections[0] ? [doc.sections[0].id] : []));

  useEffect(() => {
    const id = String(hash || '').replace('#', '');
    const next = new Set(doc.sections[0] ? [doc.sections[0].id] : []);
    if (id && doc.sections.some((section) => section.id === id)) next.add(id);
    setOpen(next);
  }, [doc, hash]);

  useEffect(() => {
    const id = String(hash || '').replace('#', '');
    if (!id) return;
    const node = document.getElementById(id);
    if (node) node.scrollIntoView({ block: 'start' });
  }, [hash, doc]);

  const openAll = () => setOpen(new Set(doc.sections.map((section) => section.id)));
  const closeAll = () => setOpen(new Set());

  const toggle = (id) => {
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <article className="priv-doc">
      <h1>{doc.title}</h1>
      <p className="priv-updated">Yenilənib: {doc.updated}</p>
      <h2 id="giris">Giriş</h2>
      {doc.intro.map((paragraph) => (
        <p key={paragraph}>{renderRich(paragraph, paragraph.slice(0, 24))}</p>
      ))}
      <div className="priv-acc-actions">
        <button type="button" onClick={openAll}>Bölmələri aç</button>
        <button type="button" onClick={closeAll}>Bölmələri bağla</button>
      </div>
      <div className="priv-acc">
        {doc.sections.map((section) => {
          const expanded = open.has(section.id);
          return (
            <section key={section.id} id={section.id} className={expanded ? 'is-open' : ''}>
              <h3>
                <button type="button" aria-expanded={expanded} onClick={() => toggle(section.id)}>
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="m3 10 5-5 5 5" fill="none" stroke="currentColor" strokeWidth="1.7" />
                  </svg>
                  {section.title}
                </button>
              </h3>
              {expanded ? (
                <div>
                  {section.body.map((paragraph) => (
                    <p key={paragraph}>{renderRich(paragraph, `${section.id}-${paragraph.slice(0, 18)}`)}</p>
                  ))}
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
    </article>
  );
}
