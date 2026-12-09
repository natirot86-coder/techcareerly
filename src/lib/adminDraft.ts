/**
 * טיוטות של לוחות הניהול (מוסדות, תארים) — שומרים **רק את העריכות**, והקוד הוא הבסיס.
 *
 * 🐛 למה זה קיים (9.12): הלוחות שמרו בכל עריכה את **כל הרשימה** ב-localStorage, ובטעינה
 * הרשימה השמורה גברה על הקוד לכל פריט. התיקון של 20.8 ("מיזוג, לא החלפה") טיפל רק
 * בפריטים **חדשים** בקוד — שינוי בפריט קיים נבלע. כך תיקון "הנדסת חשמל ⇐ חומרה" בקוד
 * לא היה נראה למי שערך פעם תואר כלשהו, ומטריצת הכיסוי בכלל החליפה את הקוד בטיוטה.
 *
 * עכשיו: נשמר רק מה ששונה מהקוד (או חדש), ורשימת מה שנמחק. כל השאר — מהקוד הטרי.
 * ⚠️ טיוטה בפורמט הישן (מערך מלא) אי אפשר לפענח לאחור: אין דרך לדעת אם פריט שונה כי
 * ערכו אותו או כי הקוד השתנה מאז. היא נטענת כמו קודם ומסומנת `legacy` — "שחזור"
 * מנקה אותה (אחרי ייצוא JSON, אם היו בה עריכות אמיתיות).
 */
type WithId = { id: string };
type Stored<T> = { v: 2; edited: T[]; removed: string[] };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function saveDraft<T extends WithId>(key: string, items: T[], base: T[]): number {
  const byId = new Map(base.map(b => [b.id, b]));
  const ids = new Set(items.map(i => i.id));
  const edited = items.filter(i => { const b = byId.get(i.id); return !b || !same(b, i); });
  const removed = base.filter(b => !ids.has(b.id)).map(b => b.id);
  try {
    if (edited.length || removed.length) localStorage.setItem(key, JSON.stringify({ v: 2, edited, removed } satisfies Stored<T>));
    else localStorage.removeItem(key);
  } catch { /* ignore */ }
  return edited.length + removed.length;
}

export function loadDraft<T extends WithId>(key: string, base: T[]): { items: T[]; changes: number; legacy: boolean } | null {
  let raw: unknown;
  try { const s = localStorage.getItem(key); if (!s) return null; raw = JSON.parse(s); } catch { return null; }
  const legacy = Array.isArray(raw);
  const stored: Stored<T> = legacy ? { v: 2, edited: raw as T[], removed: [] } : (raw as Stored<T>);
  const editedById = new Map((stored.edited ?? []).map(e => [e.id, e]));
  const removed = new Set(stored.removed ?? []);
  const baseIds = new Set(base.map(b => b.id));
  const items = [
    ...base.filter(b => !removed.has(b.id)).map(b => editedById.get(b.id) ?? b),
    ...(stored.edited ?? []).filter(e => !baseIds.has(e.id)),
  ];
  /* כמה באמת שונה מהקוד — בטיוטה ישנה רוב "העריכות" הן העתק זהה של הקוד */
  const byId = new Map(base.map(b => [b.id, b]));
  const changes = items.filter(i => { const b = byId.get(i.id); return !b || !same(b, i); }).length + removed.size;
  return { items, changes, legacy };
}
