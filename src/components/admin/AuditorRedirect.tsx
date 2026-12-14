"use client";
/**
 * גורם בקרה חיצוני (תפקיד auditor, 14.12) שנוחת בבית אזור הניהול — ישר לדף הבקרה.
 * הבית הוא Server Component ולא יודע מי מחובר; הרכיב הזה קורא את הזהות בדפדפן ומפנה.
 * השרת ממילא חוסם לו כל API אחר — זה רק כדי שלא יראה כרטיסים שמחזירים 403.
 */
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { isAuditorIdentity } from "@/lib/coordinatorAuth";

export default function AuditorRedirect() {
  const router = useRouter();
  useEffect(() => { if (isAuditorIdentity()) router.replace("/admin/audit"); }, [router]);
  return null;
}
