// Savings goal form rules, kept apart from the screen so they can be tested.
import { parseAmount } from './CurrencyContext';

/** 'DD/MM/YYYY' → ISO date, '' → null, anything else → undefined (not a real date). */
export function parseDeadline(text) {
  const value = String(text || '').trim();
  if (!value) return null;
  const m = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return undefined;
  const [day, month, year] = m.slice(1).map(Number);
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return undefined;
  return d.toISOString();
}

export function formatDeadline(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

/** Check the form. Returns { error: [title, message] } or { fields }. */
export function readGoalForm({ name, target, saved, deadline }) {
  if (!name.trim()) return { error: ['Name required', 'Enter a goal name.'] };
  const t = parseAmount(target);
  if (!Number.isFinite(t) || t <= 0) return { error: ['Invalid target', 'Enter a valid amount.'] };
  const s = saved.trim() ? parseAmount(saved) : 0;
  if (!Number.isFinite(s) || s < 0) return { error: ['Invalid saved amount', 'Enter a valid amount, or leave it blank.'] };
  const d = parseDeadline(deadline);
  if (d === undefined) return { error: ['Check the deadline', 'Enter a date as DD/MM/YYYY, or leave it blank.'] };
  return { fields: { name: name.trim(), target: t, savedAmount: s, deadline: d } };
}

/** Apply an edit. A goal that is no longer reached can be celebrated again later. */
export function applyGoalEdit(goal, fields) {
  const next = { ...goal, ...fields };
  if (next.savedAmount < next.target) delete next.celebratedAt;
  return next;
}
