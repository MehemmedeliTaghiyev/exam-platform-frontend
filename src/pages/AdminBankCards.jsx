import { useContext, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ImagePlus, Save } from 'lucide-react';
import AppShell from '../components/AppShell';
import LatexText from '../components/LatexText';
import { AuthContext } from '../context/AuthContext';
import { difficultyLabel } from '../lib/questionDifficulty';
import {
  approveBankCard,
  bankCardError,
  bankFigureSrc,
  fetchBankCards,
  fetchBankTopics,
  saveBankCard,
  uploadBankFigure,
} from '../lib/bankCards';
import '../components/adminBankCards.css';

function letter(index) {
  return String.fromCharCode(65 + index);
}

function draftFrom(card) {
  const options = (card?.options || []).map((opt) => ({ ...opt }));
  while (options.length < 5 && (card?.inputKind || 'Choice') === 'Choice') {
    options.push({ id: `new-${options.length}`, text: '', isCorrect: false });
  }
  return {
    text: card?.text || '',
    correctText: card?.correctText || '',
    options,
    figureUrl: card?.figureUrl || '',
  };
}

export default function AdminBankCards() {
  const { user } = useContext(AuthContext);
  const [topics, setTopics] = useState([]);
  const [topic, setTopic] = useState('');
  const [skipApproved, setSkipApproved] = useState(true);
  const [cards, setCards] = useState([]);
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState(draftFrom(null));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  const card = cards[index] || null;
  const openMode = Boolean(card && (card.inputKind === 'Text' || card.inputKind === 'Integer' || card.inputKind === 'Decimal' || /open/i.test(card.type)));
  const figureSrc = bankFigureSrc({ ...card, figureUrl: draft.figureUrl || card?.figureUrl });
  const currentTopic = topics.find((row) => row.topic === topic);

  const loadTopics = async () => {
    try {
      const list = await fetchBankTopics();
      setTopics(list);
      setTopic((current) => current || list.find((row) => row.pending > 0 || row.count > 0)?.topic || list[0]?.topic || '');
    } catch (err) {
      setError(bankCardError(err, 'Mövzular açılmadı.'));
    }
  };

  const loadCards = async (nextTopic = topic, hideApproved = skipApproved) => {
    if (!nextTopic) {
      setCards([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const list = await fetchBankCards(nextTopic, { skipApproved: hideApproved });
      setCards(list);
      setIndex(0);
      setDraft(draftFrom(list[0] || null));
    } catch (err) {
      setCards([]);
      setError(bankCardError(err, 'Bu mövzunun sualları açılmadı.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTopics();
  }, [user?.id]);

  useEffect(() => {
    if (!topic) return;
    loadCards(topic, skipApproved);
  }, [topic, skipApproved]);

  useEffect(() => {
    setDraft(draftFrom(card));
  }, [card?.id]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 2400);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const tag = String(event.target?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return;
      if (event.key === 'ArrowRight' && index < cards.length - 1) {
        event.preventDefault();
        setIndex((value) => value + 1);
      }
      if (event.key === 'ArrowLeft' && index > 0) {
        event.preventDefault();
        setIndex((value) => value - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, cards.length]);

  const patchOption = (optIndex, patch) => {
    setDraft((current) => {
      const options = current.options.map((opt, i) => {
        if (i !== optIndex) {
          return patch.isCorrect ? { ...opt, isCorrect: false } : opt;
        }
        return { ...opt, ...patch };
      });
      return { ...current, options };
    });
  };

  const onSave = async () => {
    if (!card) return;
    setBusy('save');
    setError('');
    try {
      const saved = await saveBankCard(card.id, {
        text: draft.text,
        correctText: openMode ? draft.correctText : card.correctText,
        figureUrl: draft.figureUrl,
        options: openMode ? [] : draft.options.filter((opt) => String(opt.text || '').trim()),
      });
      setCards((list) => list.map((row) => (String(row.id) === String(card.id) ? { ...row, ...saved } : row)));
      setDraft(draftFrom({ ...card, ...saved }));
      setToast('Kart saxlanıldı');
    } catch (err) {
      setError(bankCardError(err, 'Kart saxlanılmadı.'));
    } finally {
      setBusy('');
    }
  };

  const onApprove = async () => {
    if (!card) return;
    setBusy('approve');
    setError('');
    try {
      await saveBankCard(card.id, {
        text: draft.text,
        correctText: openMode ? draft.correctText : card.correctText,
        figureUrl: draft.figureUrl,
        options: openMode ? [] : draft.options.filter((opt) => String(opt.text || '').trim()),
      }).catch(() => null);
      await approveBankCard(card.id);
      const nextList = cards.filter((row) => String(row.id) !== String(card.id));
      const nextIndex = Math.min(index, Math.max(0, nextList.length - 1));
      setCards(nextList);
      setIndex(nextIndex);
      setDraft(draftFrom(nextList[nextIndex] || null));
      setTopics((list) => list.map((row) => {
        if (row.topic !== topic) return row;
        return {
          ...row,
          pending: Math.max(0, (row.pending || 0) - 1),
          approved: (row.approved || 0) + 1,
        };
      }));
      setToast('Təsdiqləndi — növbəti karta keçildi');
    } catch (err) {
      setError(bankCardError(err, 'Təsdiq alınmadı.'));
    } finally {
      setBusy('');
    }
  };

  const onFigure = async (file) => {
    if (!file || !card) return;
    setBusy('figure');
    setError('');
    try {
      const saved = await uploadBankFigure(card.id, file);
      setCards((list) => list.map((row) => (String(row.id) === String(card.id) ? { ...row, ...saved } : row)));
      setDraft((current) => ({ ...current, figureUrl: saved.figureUrl || current.figureUrl }));
      setToast('Fiqur karta yazıldı');
    } catch (err) {
      setError(bankCardError(err, 'Fiqur yazılmadı.'));
    } finally {
      setBusy('');
    }
  };

  const counts = useMemo(() => ({
    shown: cards.length,
    pending: currentTopic?.pending ?? cards.filter((row) => !row.approved).length,
    approved: currentTopic?.approved ?? 0,
    total: currentTopic?.count ?? cards.length,
  }), [cards, currentTopic]);

  return (
    <AppShell tone="paper" title="Sual kartları" mainClassName="abc-page">
      <p className="abc-lead">
        Mövzu seçin. Bankdakı suallar imtahan kartı kimi açılır — şərt, cavablar və varsa fiqur.
        Təsdiqlənənlər keçilir. Bu, generator deyil; aydınlığı yoxlamaq üçündür.
      </p>

      <div className="abc-toolbar">
        <label className="abc-field">
          <span>Mövzu</span>
          <select aria-label="Mövzu" value={topic} onChange={(e) => setTopic(e.target.value)}>
            {topics.length ? topics.map((row) => (
              <option key={row.topic} value={row.topic}>
                {row.topic} · {row.pending}/{row.count} gözləyir
              </option>
            )) : <option value="">Mövzu yoxdur</option>}
          </select>
        </label>
        <label className="abc-check">
          <input type="checkbox" checked={skipApproved} onChange={(e) => setSkipApproved(e.target.checked)} />
          Təsdiqlənənlər keçilsin
        </label>
      </div>

      <div className="abc-meta">
        <span className="abc-chip">{counts.shown} kart</span>
        <span className="abc-chip">{counts.pending} gözləyir</span>
        <span className="abc-chip ok">{counts.approved} təsdiqlənib</span>
        {card?.qnum ? <span className="abc-chip">{card.qnum}</span> : null}
        {card?.grade ? <span className="abc-chip">{card.grade}-ci sinif</span> : null}
        {difficultyLabel(card?.difficultyLevel) ? <span className="abc-chip">{difficultyLabel(card.difficultyLevel)}</span> : null}
      </div>

      {error ? <p className="abc-error">{error}</p> : null}

      {loading ? (
        <div className="abc-empty"><b>Yüklənir…</b>Bank kartları açılır.</div>
      ) : !card ? (
        <div className="abc-empty">
          <b>{skipApproved ? 'Bu mövzuda gözləyən kart yoxdur' : 'Bu mövzuda sual yoxdur'}</b>
          {skipApproved ? 'Təsdiqlənənlər keçilir. Hamısına baxmaq üçün işarəni götürün.' : 'Başqa mövzu seçin.'}
        </div>
      ) : (
        <div className="abc-layout">
          <section className="abc-card" aria-label={`Sual ${index + 1}`}>
            <p className="abc-qno">Sual {index + 1} / {cards.length}</p>

            <div className="abc-part">
              <p className="abc-kicker">1 · Şərt</p>
              <div className="abc-preview"><LatexText text={draft.text} /></div>
              <textarea
                aria-label="Sual şərti"
                value={draft.text}
                onChange={(e) => setDraft((current) => ({ ...current, text: e.target.value }))}
              />
            </div>

            <div className="abc-part">
              <p className="abc-kicker">2 · Cavablar</p>
              {openMode ? (
                <input
                  className="abc-open"
                  aria-label="Düzgün cavab"
                  value={draft.correctText}
                  onChange={(e) => setDraft((current) => ({ ...current, correctText: e.target.value }))}
                  placeholder="Açıq cavab"
                />
              ) : (
                <div className="abc-opts">
                  {draft.options.map((opt, optIndex) => (
                    <div key={opt.id || optIndex} className={`abc-opt${opt.isCorrect ? ' is-correct' : ''}`}>
                      <span className="abc-letter">{letter(optIndex)}</span>
                      <div className="abc-opt-side">
                        <input
                          aria-label={`${letter(optIndex)} variantı`}
                          value={opt.text}
                          onChange={(e) => patchOption(optIndex, { text: e.target.value })}
                        />
                        {opt.text ? <div className="abc-opt-preview"><LatexText text={opt.text} /></div> : null}
                        <label className="abc-mark">
                          <input
                            type="radio"
                            name="correct"
                            checked={opt.isCorrect}
                            onChange={() => patchOption(optIndex, { isCorrect: true })}
                          />
                          Düzgün cavab
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="abc-part">
              <p className="abc-kicker">3 · Fiqur · istəyə bağlı</p>
              {figureSrc ? <img className="abc-figure" src={figureSrc} alt="Sual fiquru" /> : (
                <p className="abc-opt-preview">Fiqur yoxdur. Varsa şəkli bu karta yazın — ayrıca mətn nüsxəsi yaranmır.</p>
              )}
              <div className="abc-figure-row">
                <label className="abc-file">
                  <ImagePlus size={16} /> Fiqur əlavə et
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif,.png,.jpg,.jpeg,.webp,.svg,.gif"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      onFigure(file);
                    }}
                  />
                </label>
                {draft.figureUrl ? (
                  <button
                    type="button"
                    className="abc-btn abc-btn-outline"
                    disabled={Boolean(busy)}
                    onClick={async () => {
                      setDraft((current) => ({ ...current, figureUrl: '' }));
                      try {
                        const saved = await saveBankCard(card.id, { clearFigure: true });
                        setCards((list) => list.map((row) => (String(row.id) === String(card.id) ? { ...row, ...saved, figureUrl: '' } : row)));
                        setToast('Fiqur silindi');
                      } catch (err) {
                        setError(bankCardError(err, 'Fiqur silinmədi.'));
                      }
                    }}
                  >
                    Fiquru sil
                  </button>
                ) : null}
              </div>
            </div>

            <div className="abc-actions">
              <button type="button" className="abc-btn abc-btn-outline" disabled={index <= 0} onClick={() => setIndex((value) => Math.max(0, value - 1))}>
                <ChevronLeft size={18} /> Əvvəlki
              </button>
              <button type="button" className="abc-btn abc-btn-dark" disabled={index >= cards.length - 1} onClick={() => setIndex((value) => Math.min(cards.length - 1, value + 1))}>
                Növbəti <ChevronRight size={18} />
              </button>
              <button type="button" className="abc-btn abc-btn-outline" disabled={Boolean(busy)} onClick={onSave}>
                <Save size={16} /> {busy === 'save' ? 'Saxlanır…' : 'Saxla'}
              </button>
              <button type="button" className="abc-btn abc-btn-red" disabled={Boolean(busy) || card.approved} onClick={onApprove}>
                {busy === 'approve' ? 'Təsdiqlənir…' : 'Təsdiqlə və keç'}
              </button>
            </div>
          </section>

          <aside className="abc-side" aria-label="Kartlar">
            <h2>Kartlar</h2>
            <p>{skipApproved ? 'Təsdiqlənənlər gizlidir' : 'Hamısı görünür'}</p>
            <div className="abc-jump">
              {cards.map((row, qi) => (
                <button
                  key={row.id}
                  type="button"
                  className={`${qi === index ? 'is-on' : ''} ${row.approved ? 'is-ok' : ''}`}
                  onClick={() => setIndex(qi)}
                >
                  {qi + 1}
                </button>
              ))}
            </div>
          </aside>
        </div>
      )}
      <p className={`an-toast${toast ? ' show' : ''}`} role="status">{toast}</p>
    </AppShell>
  );
}
