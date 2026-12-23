"use client";

/**
 * כפתור העתקה אחד לכל ההודעה (23.12).
 * העתקה מתוך המייל עצרה אחרי שלוש שורות — כל שורה שם היא בלוק נפרד, ובחירה
 * בטלפון נעצרת בגבול של בלוק. כאן הטקסט הוא מחרוזת אחת, והכפתור מעתיק את כולה.
 * ה-textarea הוא רשת ביטחון: אם ההעתקה האוטומטית נחסמת, בוחרים בו "בחר הכל".
 */
import { useState } from "react";

const NAVY = "#023e8a";
const GREEN = "#15803d";

export default function CopyBox({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "ok" | "fail">("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("ok");
    } catch {
      setState("fail");
    }
    setTimeout(() => setState("idle"), 4000);
  };

  return (
    <div className="flex flex-col gap-3">
      <button type="button" onClick={copy}
        className="w-full py-[14px] rounded-[14px] text-white text-[16px] font-black active:scale-[0.98] transition-transform"
        style={{ background: state === "ok" ? GREEN : NAVY }}>
        {state === "ok" ? "✓ הועתק — עכשיו להדביק בקבוצה" : "📋 להעתיק את כל ההודעה"}
      </button>
      {state === "fail" && (
        <p className="text-[13.5px] font-bold" style={{ color: "#b45309" }}>
          ההעתקה האוטומטית לא עבדה בדפדפן הזה. לחיצה ארוכה על התיבה למטה ← ״בחר הכל״ ← ״העתק״.
        </p>
      )}
      <textarea readOnly value={text} dir="rtl" rows={18}
        onFocus={e => e.currentTarget.select()}
        className="w-full rounded-[12px] p-3 text-[14px] leading-[1.55] border"
        style={{ borderColor: "#d5e0d8", background: "#f3f6f4", color: "#1b1f27", resize: "vertical" }} />
    </div>
  );
}
