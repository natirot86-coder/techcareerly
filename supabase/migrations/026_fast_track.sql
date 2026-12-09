-- 026: מסלול מקוצר (9.12.2026, נתי)
-- מי שכבר סגור/ה על תחום: הרכז/ת מסמן/ת אחרי פגישה 1, ופגישה 2 נפתחת אחרי טעימה אחת
-- (במקום שתיים) — בדיקת מציאות של 20 דקות, לא חסם. null = המסלול הרגיל.
-- נספרים בנפרד באנליטיקות (כמו הבוגרים), כדי שלא יקלקלו את משפך הטעימות.
alter table candidates add column if not exists fast_track_domain text;
alter table candidates add column if not exists fast_track_at timestamptz;
alter table candidates add column if not exists fast_track_by text;
