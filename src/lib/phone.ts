export function normalizeSudanPhone(raw: string): string {
  const value = raw.trim().replace(/[\\s()-]/g, '');
  if (/^\\+[1-9]\\d{7,14}$/.test(value)) return value;

  const digits = value.replace(/\\D/g, '');
  if (digits.startsWith('00249')) return `+${digits.slice(2)}`;
  if (digits.startsWith('249')) return `+${digits}`;
  if (digits.startsWith('0') && digits.length === 10) return `+249${digits.slice(1)}`;
  if (/^9\\d{8}$/.test(digits)) return `+249${digits}`;

  throw new Error('أدخل رقم هاتف سوداني صحيح، مثال: 0912345678');
}
