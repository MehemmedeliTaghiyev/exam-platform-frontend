import API from '../api/axios';
import { isPractice } from './practice';
import { unwrapList, unwrapItem, errorMessage } from './utils';
import { parseQuestionImage } from './questionImage';

const FAST = { timeout: 20000 };
const PRACTICE_KEY = 'admin_bank_cards';

const SAMPLE_CARDS = [
  {
    id: 9001,
    qnum: 'P0001',
    mainTopic: 'Üçbucaqlar',
    text: 'ABC üçbucağında $\\angle A = 40^\\circ$, $\\angle B = 70^\\circ$. $\\angle C$ neçə dərəcədir?',
    inputKind: 'Choice',
    type: 'SingleChoice',
    difficultyLevel: 'asan',
    grade: '9',
    figureUrl: '',
    approved: false,
    options: [
      { id: 1, text: '$50^\\circ$', isCorrect: false },
      { id: 2, text: '$70^\\circ$', isCorrect: true },
      { id: 3, text: '$80^\\circ$', isCorrect: false },
      { id: 4, text: '$110^\\circ$', isCorrect: false },
      { id: 5, text: '$140^\\circ$', isCorrect: false },
    ],
  },
  {
    id: 9002,
    qnum: 'P0002',
    mainTopic: 'Üçbucaqlar',
    text: 'Düzbucaqlı üçbucaqda katetlər $3$ və $4$-dür. Hipotenuz nə qədərdir?',
    inputKind: 'Choice',
    type: 'SingleChoice',
    difficultyLevel: 'orta',
    grade: '9',
    figureUrl: '',
    approved: false,
    options: [
      { id: 1, text: '$5$', isCorrect: true },
      { id: 2, text: '$6$', isCorrect: false },
      { id: 3, text: '$7$', isCorrect: false },
      { id: 4, text: '$12$', isCorrect: false },
      { id: 5, text: '$25$', isCorrect: false },
    ],
  },
  {
    id: 9003,
    qnum: 'P0003',
    mainTopic: 'Həqiqi ədədlər',
    text: '$\\sqrt{49} + \\dfrac{1}{2}$ ifadəsinin qiyməti hansıdır?',
    inputKind: 'Choice',
    type: 'SingleChoice',
    difficultyLevel: 'asan',
    grade: '9',
    figureUrl: '',
    approved: false,
    options: [
      { id: 1, text: '$7{,}5$', isCorrect: true },
      { id: 2, text: '$7$', isCorrect: false },
      { id: 3, text: '$14$', isCorrect: false },
      { id: 4, text: '$24{,}5$', isCorrect: false },
      { id: 5, text: '$\\dfrac{1}{7}$', isCorrect: false },
    ],
  },
];

function normalizeCard(raw) {
  if (!raw) return null;
  const options = unwrapList(raw.options || raw.Options).map((opt, index) => ({
    id: opt.id ?? opt.Id ?? index + 1,
    text: String(opt.text ?? opt.Text ?? opt.optionText ?? opt.OptionText ?? ''),
    isCorrect: Boolean(opt.isCorrect ?? opt.IsCorrect),
  }));
  return {
    id: raw.id ?? raw.Id,
    qnum: raw.qnum || raw.Qnum || '',
    text: raw.text ?? raw.Text ?? '',
    inputKind: raw.inputKind || raw.InputKind || 'Choice',
    type: raw.type || raw.Type || 'SingleChoice',
    correctText: raw.correctText ?? raw.CorrectText ?? '',
    difficultyLevel: raw.difficultyLevel || raw.DifficultyLevel || '',
    grade: raw.grade || raw.Grade || '',
    mainTopic: raw.mainTopic || raw.MainTopic || '',
    figureUrl: raw.figureUrl || raw.FigureUrl || '',
    approved: Boolean(raw.approved ?? raw.Approved),
    options,
  };
}

function savePractice(list) {
  try {
    localStorage.setItem(`exampulse_${PRACTICE_KEY}`, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

function readPractice() {
  try {
    const raw = localStorage.getItem(`exampulse_${PRACTICE_KEY}`);
    if (!raw) return SAMPLE_CARDS.map((row) => ({ ...row, options: row.options.map((opt) => ({ ...opt })) }));
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length) return parsed.map(normalizeCard).filter(Boolean);
  } catch {
    /* ignore */
  }
  return SAMPLE_CARDS.map((row) => ({ ...row, options: row.options.map((opt) => ({ ...opt })) }));
}

function topicsFromCards(cards) {
  const map = new Map();
  cards.forEach((card) => {
    const topic = card.mainTopic || 'Mövzu yoxdur';
    if (!map.has(topic)) map.set(topic, { topic, count: 0, pending: 0, approved: 0 });
    const row = map.get(topic);
    row.count += 1;
    if (card.approved) row.approved += 1;
    else row.pending += 1;
  });
  return [...map.values()].sort((a, b) => a.topic.localeCompare(b.topic, 'az'));
}

export function bankFigureSrc(card) {
  const direct = String(card?.figureUrl || card?.FigureUrl || '').trim();
  if (direct.startsWith('data:image')) return direct;
  if (direct.startsWith('/figures/')) return direct;
  if (/^https?:\/\//i.test(direct)) return direct;
  return parseQuestionImage(card) || '';
}

export async function fetchBankTopics() {
  if (isPractice()) return topicsFromCards(readPractice());
  const res = await API.get('/question-bank/topics', FAST);
  return unwrapList(res.data).map((row) => ({
    topic: row.topic || row.Topic || '',
    count: Number(row.count ?? row.Count ?? 0) || 0,
    pending: Number(row.pending ?? row.Pending ?? 0) || 0,
    approved: Number(row.approved ?? row.Approved ?? 0) || 0,
  })).filter((row) => row.topic);
}

export async function fetchBankCards(topic, { skipApproved = true } = {}) {
  if (isPractice()) {
    return readPractice().filter((card) => {
      if (topic && card.mainTopic !== topic) return false;
      if (skipApproved && card.approved) return false;
      return true;
    });
  }
  const res = await API.get('/question-bank/cards', {
    ...FAST,
    params: { topic, skipApproved },
  });
  return unwrapList(res.data).map(normalizeCard).filter(Boolean);
}

export async function createBankCard(payload) {
  if (isPractice()) {
    const list = readPractice();
    const maxId = list.reduce((max, row) => Math.max(max, Number(row.id) || 0), 9000);
    const next = {
      id: maxId + 1,
      qnum: `P${String(maxId + 1).slice(-4)}`,
      mainTopic: payload.mainTopic || 'Mövzu yoxdur',
      text: payload.text || '',
      inputKind: payload.inputKind || 'Choice',
      type: payload.inputKind === 'Text' ? 'OpenEnded' : 'SingleChoice',
      difficultyLevel: payload.difficultyLevel || 'orta',
      grade: payload.grade || '9',
      figureUrl: '',
      approved: false,
      correctText: payload.correctText || '',
      options: Array.isArray(payload.options)
        ? payload.options.map((opt, index) => ({
          id: index + 1,
          text: opt.text || '',
          isCorrect: Boolean(opt.isCorrect),
        }))
        : [],
    };
    list.push(next);
    savePractice(list);
    return next;
  }
  const body = {
    mainTopic: payload.mainTopic,
    text: payload.text,
    inputKind: payload.inputKind,
    correctText: payload.correctText,
    difficultyLevel: payload.difficultyLevel,
    grade: payload.grade,
    options: Array.isArray(payload.options)
      ? payload.options.map((opt) => ({
        text: opt.text || opt.Text || '',
        isCorrect: Boolean(opt.isCorrect ?? opt.IsCorrect),
      }))
      : payload.options,
  };
  Object.keys(body).forEach((key) => {
    if (body[key] === undefined) delete body[key];
  });
  const res = await API.post('/question-bank/cards', body, FAST);
  return normalizeCard(unwrapItem(res.data) || res.data);
}

export async function saveBankCard(id, payload) {
  if (isPractice()) {
    const list = readPractice();
    const index = list.findIndex((row) => String(row.id) === String(id));
    if (index < 0) throw new Error('Bank sualı tapılmadı.');
    const next = {
      ...list[index],
      text: payload.text ?? list[index].text,
      correctText: payload.correctText ?? list[index].correctText,
      figureUrl: payload.clearFigure ? '' : (payload.figureUrl ?? list[index].figureUrl),
      options: Array.isArray(payload.options) ? payload.options : list[index].options,
    };
    list[index] = next;
    savePractice(list);
    return next;
  }
  const body = {
    text: payload.text,
    correctText: payload.correctText,
    figureUrl: payload.figureUrl,
    clearFigure: payload.clearFigure === true ? true : undefined,
    options: payload.options,
  };
  Object.keys(body).forEach((key) => {
    if (body[key] === undefined) delete body[key];
  });
  const res = await API.put(`/question-bank/${id}`, body, FAST);
  return normalizeCard(unwrapItem(res.data) || res.data);
}

export async function approveBankCard(id) {
  if (isPractice()) {
    const list = readPractice();
    const index = list.findIndex((row) => String(row.id) === String(id));
    if (index < 0) throw new Error('Bank sualı tapılmadı.');
    list[index] = { ...list[index], approved: true };
    savePractice(list);
    return list[index];
  }
  const res = await API.post(`/question-bank/${id}/approve`, {}, FAST);
  return normalizeCard(unwrapItem(res.data) || res.data);
}

export async function uploadBankFigure(id, file) {
  if (!file) throw new Error('Fiqur seçilmədi.');
  if (isPractice()) {
    const dataUrl = await fileToDataUrl(file);
    const list = readPractice();
    const index = list.findIndex((row) => String(row.id) === String(id));
    if (index < 0) throw new Error('Bank sualı tapılmadı.');
    list[index] = { ...list[index], figureUrl: dataUrl };
    savePractice(list);
    return list[index];
  }
  const body = new FormData();
  body.append('file', file);
  const res = await API.post(`/question-bank/${id}/figure`, body, { timeout: 30000 });
  return normalizeCard(unwrapItem(res.data) || res.data);
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Şəkil oxunmadı.'));
    reader.readAsDataURL(file);
  });
}

export function bankCardError(err, fallback = 'Bank kartları açılmadı.') {
  return errorMessage(err, fallback);
}
