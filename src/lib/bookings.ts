/**
 * מה זו "הזמנה תקפה" ב-Cal — מקום אחד (28.12, סבב 3 של סריקת הכפילויות).
 *
 * עד היום היו שש גרסאות: חלק סיננו רק את שורת הביטול (ושורת הקביעה של אותה פגישה נשארה,
 * ופגישה שבוטלה הוצגה במאנדיי כ"פגישה הבאה"), חלק לא סיננו את המועד הישן של פגישה שהוזזה,
 * וחלק השוו uid לפי סדר אחר. כל מי שקורא את cal_bookings ושואל "איזו פגישה קיימת" — מכאן.
 *
 * הזמנה תקפה = לא שורת ביטול · לא פגישה שבוטלה (שורת הקביעה שלה) · לא המועד הישן של פגישה
 * שהוזזה · לא פגישה שהרכז/ת סימן/ה "בוטלה". ⚠️ "לא הגיע/ה" **כן** תקפה — היא נקבעה ולא בוטלה;
 * מי שסופר "התקיימו" מסנן אותה בנפרד (heldBooking).
 *
 * כדי שהסינון יעבוד, הקריאה חייבת לכלול את שורות הביטול ואת השדות ב-BOOKING_UID_COLS.
 */
export const BOOKING_UID_COLS = "uid:raw->>uid, puid:raw->payload->>uid, movedFrom:raw->payload->>rescheduleUid";

export type BookingLike = {
  trigger?: string | null;
  outcome?: string | null;
  uid?: string | null;
  puid?: string | null;
  movedFrom?: string | null;
};

const uidOf = (b: BookingLike) => b.puid ?? b.uid ?? null;

export function liveBookings<T extends BookingLike>(rows: T[]): T[] {
  const cancelled = new Set(rows.filter(b => b.trigger === "BOOKING_CANCELLED").map(uidOf).filter(Boolean));
  const moved = new Set(rows.map(b => b.movedFrom).filter(Boolean));
  return rows.filter(b => {
    if (b.trigger === "BOOKING_CANCELLED" || b.outcome === "cancelled") return false;
    const u = uidOf(b);
    return !u || (!cancelled.has(u) && !moved.has(u));
  });
}

/** פגישה שהתקיימה, לצורך ספירה: תקפה, ולא סומנה "לא הגיע/ה" */
export function heldBooking(b: BookingLike): boolean {
  return b.outcome !== "no_show";
}
