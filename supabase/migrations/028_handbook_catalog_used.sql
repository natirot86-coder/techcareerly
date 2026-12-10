-- 028 — הבוט עונה גם מהקטלוג של האפליקציה (10.12.2026, נתי).
-- אילו פריטי קטלוג (מלגה / תואר / קורס / מוסד / שוברים) התשובה נשענה עליהם — לצד
-- sources (פרקי התיק) ו-updates_used (עדכוני ההנהלה). מזהים כטקסט ("funding:yeud44").
alter table handbook_questions add column if not exists catalog_used jsonb not null default '[]'::jsonb;
