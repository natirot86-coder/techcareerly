/**
 * "עודכן לאחרונה" על כל כרטיס (הצעת סיון, 9.12.2026) — כדי שרכז/ת ומשתתף/ת ידעו
 * איך להתייחס לנתון. שדה `verified` נכתב ידנית בכמה פורמטים ("13.8.2026 — מקורות
 * משניים", "2026-08-12", "8.2026", "לא אומת") — כאן מפענחים את כולם למקום אחד.
 *
 * הצבע אומר גיל: עד 3 חודשים רגיל · 3–6 כתום · מעל 6 אדום · בלי תאריך = "לא אומת".
 * ⚠️ התאריך הוא **מתי בדקנו**, לא מתי המוסד שינה — ולכן גם "עודכן" טרי לא מוכיח שהנתון נכון.
 */
const MONTHS = { fresh: 3, stale: 6 };

export type Freshness = { label: string; color: string; date: Date | null; stale: boolean };

export function parseVerified(v?: string | null): Date | null {
  if (!v) return null;
  const s = v.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  m = /^(\d{1,2})\.(\d{4})/.exec(s);
  if (m) return new Date(+m[2], +m[1] - 1, 1);
  return null;
}

export function freshness(v?: string | null, today = new Date()): Freshness {
  const date = parseVerified(v);
  if (!date) return { label: "לא אומת", color: "#b45309", date: null, stale: true };
  const months = (today.getTime() - date.getTime()) / (30.44 * 86400000);
  const color = months > MONTHS.stale ? "#b42318" : months > MONTHS.fresh ? "#b45309" : "rgba(0,0,0,0.4)";
  const label = `עודכן ${date.getDate()}.${date.getMonth() + 1}.${date.getFullYear()}`;
  return { label, color, date, stale: months > MONTHS.stale };
}
