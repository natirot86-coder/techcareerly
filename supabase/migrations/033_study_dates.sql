-- 033: תאריכי הלימודים לדיווח למשרד העבודה (15.12.2026, נתי)
-- "תאריך הרשמה ללימודים" = התאריך שעל האישור שהמשתתף/ת מעלה, ואם אין — תאריך ההעלאה.
-- "תחילת לימודים" = דיווח עצמי בהעלאה, או מהאישור. הרכז/ת מתקן/ת ב"עריכת פרטים".
-- לא OCR: המשתתף/ת מקליד/ה בהעלאה, עם ברירת מחדל היום. משוקף לשתי עמודות תאריך בלוח אינטק.
alter table candidates add column if not exists enrollment_date date;
alter table candidates add column if not exists studies_start_date date;
alter table candidates add column if not exists enrollment_doc_at timestamptz;
