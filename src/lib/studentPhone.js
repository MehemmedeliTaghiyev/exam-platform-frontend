export const PHONE_ACCOUNT_DOMAIN = 'phone.exampulse.az';

export function phoneDigits(value) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 10) digits = `994${digits.slice(1)}`;
  else if (digits.length === 9) digits = `994${digits}`;
  return digits;
}

export function isPhoneNumber(value) {
  return phoneDigits(value).length >= 11;
}

export function isPhoneAccountEmail(email) {
  return String(email || '').trim().toLowerCase().endsWith(`@${PHONE_ACCOUNT_DOMAIN}`);
}

export function visibleStudentEmail(email) {
  return isPhoneAccountEmail(email) ? '' : String(email || '').trim();
}
