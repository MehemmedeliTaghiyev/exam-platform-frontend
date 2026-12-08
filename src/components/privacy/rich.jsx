import { Link } from 'react-router-dom';

const LINK_RE = /\[([^\]]+)\]\(([^)]+)\)/g;

export function renderRich(text, key) {
  const parts = [];
  let last = 0;
  LINK_RE.lastIndex = 0;
  let match = LINK_RE.exec(text);
  while (match) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    const label = match[1];
    const href = match[2];
    if (href.startsWith('/')) {
      parts.push(<Link key={`${key}-${match.index}`} to={href}>{label}</Link>);
    } else {
      parts.push(<a key={`${key}-${match.index}`} href={href}>{label}</a>);
    }
    last = match.index + match[0].length;
    match = LINK_RE.exec(text);
  }
  LINK_RE.lastIndex = 0;
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}
