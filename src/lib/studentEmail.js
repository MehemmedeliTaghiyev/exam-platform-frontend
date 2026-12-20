export const EMAIL_HINT = 'ad@email.com';
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isNormalEmail(value) {
  return EMAIL_RE.test(String(value || '').trim());
}
