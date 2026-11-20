-- =====================================================================================================
-- UoVT Handle  -  quick import of BST resources  (lecture videos + past papers + lecture notes)
-- Target: Supabase / PostgreSQL, table public.portal_resources (+ portal_resource_departments).
--
-- * Safe to run more than once: rows that already exist (same category + semester + subject + link) are skipped.
-- * Every row is shown to the "Building Service(s) Technology" department only (visible_to_all_departments = FALSE).
--   If the department cannot be found (or found twice) the script stops with a clear message and changes nothing.
-- * Run supabase/schema.sql first (it creates the tables, categories and the UoVT departments).
-- =====================================================================================================

BEGIN;

CREATE TEMP TABLE uovt_import_target (department_id BIGINT) ON COMMIT DROP;

-- Finds the Building Services department of UoVT. To force one, replace the SELECT with:  VALUES (<department id>)
INSERT INTO uovt_import_target (department_id)
SELECT department.id
FROM public.portal_departments AS department
JOIN public.portal_faculties AS faculty ON faculty.id = department.faculty_id
JOIN public.portal_universities AS university ON university.id = faculty.university_id
WHERE university.is_uovt = TRUE
  AND department.active = TRUE
  AND (department.name ILIKE '%building service%' OR UPPER(BTRIM(department.name)) = 'BST');

DO $$
DECLARE found INTEGER;
BEGIN
    SELECT COUNT(*) INTO found FROM uovt_import_target;
    IF found <> 1 THEN
        RAISE EXCEPTION 'Expected exactly 1 Building Services department under UoVT, found %. Edit the INSERT INTO uovt_import_target above.', found;
    END IF;
END
$$;

CREATE TEMP TABLE uovt_import_seed (
    category TEXT NOT NULL,
    semester SMALLINT NOT NULL,
    subject_title TEXT NOT NULL,
    link_type TEXT NOT NULL,
    link_label TEXT NOT NULL,
    link_url TEXT NOT NULL
) ON COMMIT DROP;

-- ---- 1) LECTURE VIDEOS  (44 rows) ----
INSERT INTO uovt_import_seed (category, semester, subject_title, link_type, link_label, link_url) VALUES
    ('lectureVideo', 1, 'Building Construction', 'drive', 'Drive 1', 'https://drive.google.com/drive/folders/17iWwmC8o8fzcOTawutV2HCdObeS5ng99?usp=sharing'),
    ('lectureVideo', 1, 'Maths', 'drive', 'Drive 1', 'https://drive.google.com/drive/folders/17iWwmC8o8fzcOTawutV2HCdObeS5ng99?usp=sharing'),
    ('lectureVideo', 1, 'Fluid Mechanics', 'drive', 'Drive 2', 'https://drive.google.com/drive/folders/1-C1dd0b9pnl5bralMDWJZZHHPXeGW16i?usp=sharing'),
    ('lectureVideo', 1, 'Architecture', 'drive', 'Drive 3', 'https://drive.google.com/drive/folders/1JxtTTb1m9lJUABV3Knn7F8ZLdPYmeGna?usp=sharing'),
    ('lectureVideo', 1, 'Physics', 'drive', 'Drive 3 (Chamila madam)', 'https://drive.google.com/drive/folders/1JxtTTb1m9lJUABV3Knn7F8ZLdPYmeGna?usp=sharing'),
    ('lectureVideo', 1, 'Electricity', 'drive', 'Drive 3 (Chamila madam)', 'https://drive.google.com/drive/folders/1JxtTTb1m9lJUABV3Knn7F8ZLdPYmeGna?usp=sharing'),
    ('lectureVideo', 1, 'AutoCAD Drawing', 'drive', 'Drive 4', 'https://drive.google.com/drive/folders/1C_aOfD4OGDiW-bnXz3vGnVvdI7boHT6l?usp=sharing'),
    ('lectureVideo', 1, 'English Lecture', 'drive', 'Drive 4', 'https://drive.google.com/drive/folders/1C_aOfD4OGDiW-bnXz3vGnVvdI7boHT6l?usp=sharing'),
    ('lectureVideo', 1, 'Missing Lectures', 'drive', 'Drive 5 (other drive)', 'https://drive.google.com/drive/folders/1ARAnVHO2PdtDTKkKYo3wtqaIog4cWmtO?usp=sharing'),
    ('lectureVideo', 1, 'Kuppi Classes', 'drive', 'First Semester Kuppi Class', 'https://drive.google.com/drive/folders/1APwbC3KHUQHvhmc5W5phSwxxVzLcTqd0?usp=sharing'),
    ('lectureVideo', 2, 'Strength of Material', 'yt', 'Strength of Material Lecture', 'https://www.youtube.com/playlist?list=PLQbxmSLVWXxOG_yDaMuFTe1Ac0M-QrkBc'),
    ('lectureVideo', 2, 'Decision Making Technique', 'yt', 'Decision Making Technique', 'https://www.youtube.com/playlist?list=PLQbxmSLVWXxMnELbmg1J3OrZ9Xz_mKeIn'),
    ('lectureVideo', 2, 'Electrical Technology', 'yt', 'Electrical Technology', 'https://www.youtube.com/playlist?list=PLQbxmSLVWXxNn4BCe_4TIvTg2zeGLsIHv'),
    ('lectureVideo', 2, 'Thermodynamics', 'yt', 'Thermodynamics Lecture', 'https://www.youtube.com/playlist?list=PLQbxmSLVWXxMRMXc-pmTCuP8uwXvPD_F0'),
    ('lectureVideo', 2, 'Maths', 'yt', 'Maths Lecture', 'https://www.youtube.com/playlist?list=PLQbxmSLVWXxOL5aNKpw4488foltfnKWqg'),
    ('lectureVideo', 2, 'AutoCAD', 'yt', 'AutoCAD', 'https://www.youtube.com/playlist?list=PLQbxmSLVWXxPC0W7tOEyd7wYvExpUHBNJ'),
    ('lectureVideo', 2, 'English Lecture', 'yt', 'English Lecture', 'https://www.youtube.com/playlist?list=PLQbxmSLVWXxPw_g1gClf_C77zkyf29cLV'),
    ('lectureVideo', 2, 'Kuppi Classes', 'yt', 'Nena Horawa - Kuppi', 'https://www.youtube.com/playlist?list=PLQbxmSLVWXxMo0ZGVvI0frh6se9ZHYcyY'),
    ('lectureVideo', 2, 'Kuppi Classes', 'yt', '2nd Sem Kuppi - 2023/02', 'https://www.youtube.com/playlist?list=PLQbxmSLVWXxOjiLIiNk8vWFw1PbOW7SV6'),
    ('lectureVideo', 2, 'IEEE', 'yt', 'IEEE', 'https://www.youtube.com/playlist?list=PLQbxmSLVWXxPtUgfkO0hy5EnsJ9-ntqos'),
    ('lectureVideo', 2, 'C++ Lecture', 'yt', 'C++ Lecture (Madam)', 'https://www.youtube.com/playlist?list=PLWDGB7Zq_gb8qFy3PF_QNoMPpDD5vdHnI'),
    ('lectureVideo', 2, 'C++ Lecture', 'yt', 'C++ Lecture (Me)', 'https://www.youtube.com/playlist?list=PLQbxmSLVWXxMnoNF_tDVwxDL2xnM1Qasz'),
    ('lectureVideo', 3, 'HVAC System', 'yt', 'HVAC System', 'https://www.youtube.com/playlist?list=PL9SvODI712OIp_ZCaj48kJFZvFIHZzVN6'),
    ('lectureVideo', 3, 'Presentation of Engineering Information', 'yt', 'Presentation of Engineering Information', 'https://www.youtube.com/playlist?list=PL9SvODI712OK9rrcYx7ODy4U67PZJQAVg'),
    ('lectureVideo', 3, 'Building Acoustics', 'yt', 'Building Acoustics', 'https://www.youtube.com/playlist?list=PL9SvODI712OJNVUTylVZXtY0RyY0vAqW5'),
    ('lectureVideo', 3, 'Plumbing System', 'yt', 'Plumbing System', 'https://www.youtube.com/playlist?list=PL9SvODI712OJMsv8ZA-TDuseG-wU1gIXo'),
    ('lectureVideo', 3, 'Lighting System', 'yt', 'Lighting System', 'https://www.youtube.com/playlist?list=PL9SvODI712OKNpPiXlDuLBtQ2HndBypUV'),
    ('lectureVideo', 3, 'Electrical Installation Technology', 'yt', 'Electrical Installation Technology', 'https://www.youtube.com/playlist?list=PL9SvODI712OJAizDu9LwVDcJb3GPQoHS0'),
    ('lectureVideo', 3, 'Ancillary Service in Building', 'yt', 'Ancillary Service in Building', 'https://www.youtube.com/playlist?list=PL9SvODI712OLHZuEvzSnuE8MPtPzDGMjw'),
    ('lectureVideo', 3, 'Fire Safety System', 'yt', 'Fire Safety System', 'https://www.youtube.com/playlist?list=PL9SvODI712OIEn1zxgyPs6DvhYb_y0KM_'),
    ('lectureVideo', 3, 'Revit', 'yt', 'Revit', 'https://www.youtube.com/playlist?list=PL9SvODI712OKd-qugxDgV4KVSWfSaD1SO'),
    ('lectureVideo', 3, 'Kuppi Classes', 'yt', 'Third Semester kuppi Class', 'https://www.youtube.com/playlist?list=PL9SvODI712OKqJ12RS5Ns_eDpMFJ8D5R6'),
    ('lectureVideo', 4, 'Industrial Economics and Management', 'yt', 'Industrial Economics and Management', 'https://www.youtube.com/playlist?list=PLQXdHt4U0b8t0ghgWf9jgVA7U2Vm5Zrxn'),
    ('lectureVideo', 4, 'Research Method', 'yt', 'Research Method', 'https://www.youtube.com/playlist?list=PLQXdHt4U0b8s-Bu9pLrHLJawGY9Xt1MjN'),
    ('lectureVideo', 4, 'Occupational Health and Safety', 'yt', 'Occupational Health and Safety', 'https://www.youtube.com/playlist?list=PLQXdHt4U0b8vXxMuI7tSdPGJbnoLfG9Gw'),
    ('lectureVideo', 4, 'Construction Management', 'yt', 'Construction Management', 'https://www.youtube.com/playlist?list=PLQXdHt4U0b8tj6IhHvh9IYF5kNaTs1W2v'),
    ('lectureVideo', 4, 'Ancillary Services - II', 'yt', 'Ancillary Services - II', 'https://www.youtube.com/playlist?list=PLQXdHt4U0b8urAVhSkYAFozo1pV7cvXA4'),
    ('lectureVideo', 4, 'Senior Batch Lectures', 'telegram', 'Telegram - Senior Batch Lecture', 'https://t.me/+uC-pFyrQiTEzMTZl'),
    ('lectureVideo', 6, 'Building Control System', 'yt', 'Building Control System', 'https://www.youtube.com/playlist?list=PL0tSe0tgghtHY_lX8maz1U8zQRoWg4nGd'),
    ('lectureVideo', 6, 'Quality Management', 'yt', 'Quality Management', 'https://www.youtube.com/playlist?list=PL0tSe0tgghtHAnciCHSVY5-vcg3V4tTEF'),
    ('lectureVideo', 6, 'Waste Management', 'yt', 'Waste Management', 'https://www.youtube.com/playlist?list=PL0tSe0tgghtFGozwkV_1DKP1EHnriC1NB'),
    ('lectureVideo', 6, 'Measurement Practices', 'yt', 'Measurement Practices', 'https://www.youtube.com/playlist?list=PL0tSe0tgghtF5KElm9-E-WHE3dVLnWpHb'),
    ('lectureVideo', 6, 'Energy Management', 'yt', 'Energy Management', 'https://www.youtube.com/playlist?list=PL0tSe0tgghtGYN6OEuaWCgnQ_JYY4XooM'),
    ('lectureVideo', 6, 'Finishing & Personal Grooming', 'yt', 'Finishing & Personal Grooming', 'https://www.youtube.com/playlist?list=PL0tSe0tgghtGDA6Ur2v40PPX5yb-lkP2J');

-- ---- 2) PAST PAPERS  (30 rows) ----
INSERT INTO uovt_import_seed (category, semester, subject_title, link_type, link_label, link_url) VALUES
    ('pastPaper', 1, 'All Subjects', 'drive', '1st Semester - all past papers', 'https://drive.google.com/drive/folders/1AXZgcbs_W54Cfsc4deQS-_XJP2G-53Cb?usp=share_link'),
    ('pastPaper', 1, 'Architectural Aspects of the Building Services', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1e7LB2eRSnB0VeGLCBBewZzNjF0fYqY0M?usp=share_link'),
    ('pastPaper', 1, 'Engineering Mathematics', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/12eR82u8PjsPCPsB-BE_VD2SzqtaqXPn6?usp=share_link'),
    ('pastPaper', 1, 'Fluid Mechanics', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/13soXBdrwi4izBCkVgiRBJvfzJwdEnCYD?usp=share_link'),
    ('pastPaper', 1, 'Engineering Physics', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1FJGTp2RkZppewSOLxhJRLRaudqtcPHBY?usp=share_link'),
    ('pastPaper', 1, 'Theory of Electricity', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1a4oaZySvX2zYH56mzrYvmfuvsyvICQtA?usp=share_link'),
    ('pastPaper', 1, 'Construction Technology', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1mNCvggvk_WipMa9cxV0nGDTyy-F1sSz6?usp=share_link'),
    ('pastPaper', 1, 'Communication Skills', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1DarmUeO0fEi0JMgNNcq-N9Xhdf66jMOL?usp=share_link'),
    ('pastPaper', 1, 'Building Services Drawing', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1FG98uJt44xW3euElu8Jt7VuKB47omgWy?usp=share_link'),
    ('pastPaper', 2, 'All Subjects', 'drive', '2nd Semester - all past papers', 'https://drive.google.com/drive/folders/1n7AA2iq5qnlc-1l_j3Hv3RxxukXe3l56?usp=share_link'),
    ('pastPaper', 2, 'Communication Skills - II', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1yE7DTnPd0UH4TYwBa5nSWdeqYdcNJMsX?usp=share_link'),
    ('pastPaper', 2, 'Decision Making Techniques', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1BazWQAhtdLecpwziismsLpsXRgtdEAej?usp=share_link'),
    ('pastPaper', 2, 'Electrical Technology', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1TgQCuc2u1mxIITKmNs03rk6aFm8ZyybT?usp=share_link'),
    ('pastPaper', 2, 'Engineering Mathematics II', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1gFPx8vymNkYX0cyJSNAiCOtSnMVQ9I_c?usp=share_link'),
    ('pastPaper', 2, 'Strength of Material', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/10Dg9lGhJ-OHZJuvFkTLHp7yjhwmkn4u2?usp=share_link'),
    ('pastPaper', 2, 'Thermodynamics', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1nP44b7bWeqh3wPVHJC_2hMcWSp3Z7Nmc?usp=share_link'),
    ('pastPaper', 3, 'All Subjects', 'drive', '3rd Semester - all past papers', 'https://drive.google.com/drive/folders/1I86ot-lzblu1USALzdPPWrdK5pI70Upe?usp=drive_link'),
    ('pastPaper', 3, 'Lighting System in Buildings', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/175mL5xBTkFNdS6TmZBcc2lqBYrDj5dLZ?usp=drive_link'),
    ('pastPaper', 3, 'HVAC System I', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1xnXHht9GHbx6Uh2cGq3jk-esylTyyOUV?usp=drive_link'),
    ('pastPaper', 3, 'Building Acoustics', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1KBI-z7SkvCdYW3GU9SQr8gj5NV6tW11t?usp=drive_link'),
    ('pastPaper', 3, 'Electrical Installation Technology', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1zT9jANBVE9slGGFIR6ksx2942MHFIMB5?usp=drive_link'),
    ('pastPaper', 3, 'Ancillary Services in Buildings - I', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1NxdATEdS0ul9AG37Hc0tQYQlrPhr4OiE?usp=drive_link'),
    ('pastPaper', 3, 'Plumbing Technology', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1XD7oSPB-z_6RbgUkgFNAXIKiVjDUwa2O?usp=drive_link'),
    ('pastPaper', 4, 'All Subjects', 'drive', '4th Semester - all past papers', 'https://drive.google.com/drive/folders/1wRJBmd2WlDacWjz9j3BYes3XMeZvlEK8?usp=drive_link'),
    ('pastPaper', 4, 'Industrial Economics and Management', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1J4Ffm39bmkuf2S0LqZHvKKkJNw3Jdvfm?usp=drive_link'),
    ('pastPaper', 4, 'Construction Management', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1p412ByW6bebTi9PFqL5fS0qktmAMXwE6?usp=drive_link'),
    ('pastPaper', 4, 'Ancillary Services in Buildings - II', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1c4OVlrcJLQirLiy8DouJJAeeS3YN4o-V?usp=drive_link'),
    ('pastPaper', 4, 'Occupational Health and Safety', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1wlXcolt4nWCZSNmG9J2-YIdGYtsYdYy7?usp=drive_link'),
    ('pastPaper', 4, 'HVAC System II', 'drive', 'Past papers', 'https://drive.google.com/drive/folders/1aVGwYyjGXkljkHFeTeFg_wblMBjiVJtB?usp=drive_link'),
    ('pastPaper', 6, 'All Subjects', 'drive', '6th Semester - all past papers', 'https://drive.google.com/drive/folders/1hcLfHMWBAspbGdKUwEU6gRX26KN8WZQp?usp=drive_link');

-- ---- 3) LECTURE NOTES  (7 rows) ----
INSERT INTO uovt_import_seed (category, semester, subject_title, link_type, link_label, link_url) VALUES
    ('lecturePresenNote', 1, 'All Subjects', 'drive', 'Lecture Notes', 'https://drive.google.com/drive/folders/1eIX1FEpbmTM1uWxPOoh73gltcPHIEQLp?usp=sharing'),
    ('lecturePresenNote', 1, 'All Subjects', 'drive', 'Supportive Notes, Papers & Past Papers', 'https://drive.google.com/drive/folders/1NjA8JOacb3VTsWsEt1ch-zQP0qPa-ZAK?usp=sharing'),
    ('lecturePresenNote', 2, 'All Subjects', 'drive', '2nd Semester Notes', 'https://drive.google.com/drive/folders/1VlG7o7Its9JEBfuYMyQkBtijleKdLtA1'),
    ('lecturePresenNote', 3, 'All Subjects', 'drive', 'Lecture Notes', 'https://drive.google.com/drive/folders/1L07xkL_VK1Lq5SxLoNb0pLwucE3yCfN5?usp=sharing'),
    ('lecturePresenNote', 3, 'All Subjects', 'drive', 'Past Papers - Sem 03', 'https://drive.google.com/drive/folders/1ZnGGCdLxKF3wJtmebUNCBs7I43mkXWv6?usp=sharing'),
    ('lecturePresenNote', 3, 'All Subjects', 'drive', 'Notes', 'https://drive.google.com/drive/folders/13e4lHfwHBZdflUCp1kz4HxRsUpX98pVj?usp=sharing'),
    ('lecturePresenNote', 2, 'All Subjects', 'drive', 'Second Semester Lecture Notes', 'https://drive.google.com/drive/folders/1OWxBqj4b1wok2K6PDkTV41qwSDz9koIV');

-- ---- write to the real tables ----
INSERT INTO public.portal_resources
    (category, semester, subject_title, link_type, link_label, link_url, visible_to_all_departments)
SELECT seed.category, seed.semester, seed.subject_title, seed.link_type, seed.link_label, seed.link_url, FALSE
FROM uovt_import_seed AS seed
ON CONFLICT (category, semester, (LOWER(subject_title)), link_url) DO NOTHING;

-- Give the department access to every imported row (new or already there).
INSERT INTO public.portal_resource_departments (resource_id, department_id)
SELECT resource.id, target.department_id
FROM uovt_import_seed AS seed
JOIN public.portal_resources AS resource
  ON resource.category = seed.category
 AND resource.semester = seed.semester
 AND LOWER(resource.subject_title) = LOWER(seed.subject_title)
 AND resource.link_url = seed.link_url
CROSS JOIN uovt_import_target AS target
ON CONFLICT DO NOTHING;

-- Check: rows per category and semester for that department
SELECT resource.category, resource.semester, COUNT(*) AS links
FROM public.portal_resources AS resource
JOIN public.portal_resource_departments AS access ON access.resource_id = resource.id
JOIN uovt_import_target AS target ON target.department_id = access.department_id
GROUP BY resource.category, resource.semester
ORDER BY resource.category, resource.semester;

COMMIT;
