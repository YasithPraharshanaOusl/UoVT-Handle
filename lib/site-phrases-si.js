// Built-in Sinhala for the study-period words and the texts built from them (v2.3).
// The translator keeps its translations in the database, where an admin edits them in Admin -> Translator. These are only the starting point:
// /api/translations puts a saved database translation over the one here, so an admin's own wording always wins.
// The English keys are also registered as translator phrases (lib/site-phrases.js), so the admin sees them in the list.
//
// A degree may call its periods Semester, Trimester, Quarter ... so the texts that mention one are written once with a placeholder:
//   {term}    one study-period word        "Current {term}"            <- "Current trimester", "Current quarter"
//   {period}  a numbered period            "Your {period} library"     <- "Your Trimester 3 library"
// pages/js/site-translator.js masks the word or the numbered period in the page text, finds the template here, and puts the translated
// word back. Keep the placeholders in the Sinhala text. The words are stems ("සෙමෙස්ටර") so they read well in both "{term}" and "{term}s".

// The names a degree can give its study periods (the stored value on the left); "Sem" is the short form of Semester used in small spaces.
export const TERM_WORDS = Object.freeze({
    Semester: 'සෙමෙස්ටර',
    Sem: 'සෙම්',
    Trimester: 'ත්‍රිමාස',
    Quarter: 'කාර්තු',
    Term: 'වාර',
    Year: 'වසර',
    Session: 'සැසි',
    Block: 'බ්ලොක්',
    Period: 'කාල පරිච්ඡේද'
});

const TEMPLATES = Object.freeze({
    // Library, dashboard and the "current period" field
    'Choose a period:': 'කාල පරිච්ඡේදයක් තෝරන්න:',
    'Choose a collection and {term} to explore your study resources.': 'ඔබේ අධ්‍යයන සම්පත් බැලීමට එකතුවක් සහ {term} තෝරන්න.',
    'Subjects available per {term}': '{term} අනුව ඇති විෂයන්',
    'Only {term}s with material': 'ද්‍රව්‍ය ඇති {term} පමණක්',
    'Your {period} library': 'ඔබේ {period} පුස්තකාලය',
    '{period} subjects': '{period} විෂයන්',
    'Pre-academic subjects': 'පූර්ව අධ්‍යයන විෂයන්',
    'Common (all {term}s)': 'පොදු (සියලු {term})',
    'Common (all {term}s) subjects': 'පොදු (සියලු {term}) විෂයන්',
    'No resources have been added for this {term} yet.': 'මෙම {term} සඳහා තවමත් සම්පත් එක් කර නැත.',
    'No material has been added for any {term} yet.': 'කිසිදු {term} සඳහා තවමත් ද්‍රව්‍ය එක් කර නැත.',
    'Current {term}': 'වත්මන් {term}',
    'Choose the {term} you are currently studying, or Pre-academic if you have not started {period}.':
        'ඔබ දැනට හදාරන {term} තෝරන්න, නැතහොත් {period} ආරම්භ කර නොමැති නම් පූර්ව අධ්‍යයන තෝරන්න.',
    'Pre-academic (before {period})': 'පූර්ව අධ්‍යයන ({period} ට පෙර)',
    // Degree set-up (sign-up and settings)
    'Academic period type': 'අධ්‍යයන කාල පරිච්ඡේද වර්ගය',
    'Custom period name': 'අභිරුචි කාල පරිච්ඡේදයේ නම',
    'Custom...': 'අභිරුචි...',
    'Phase, Stage, Cycle': 'අදියර, පියවර, චක්‍රය',
    'Year / Level': 'වසර / මට්ටම',
    'Block / Module': 'බ්ලොක් / මොඩියුලය',
    'Program years': 'වැඩසටහනේ වසර ගණන',
    'Periods per year': 'වසරකට කාල පරිච්ඡේද ගණන',
    'Pre-academic': 'පූර්ව අධ්‍යයන',
    'Pre-acd': 'පූර්ව',
    'Common': 'පොදු',
    'Your library will include:': 'ඔබේ පුස්තකාලයට ඇතුළත් වන්නේ:',
    'and': 'සහ'
});

/** Every built-in Sinhala text, English on the left. */
export const BUILT_IN_SINHALA = Object.freeze({ ...TERM_WORDS, ...TEMPLATES,
    'Other Session': 'වෙනත් සැසි',
    'Nothing added yet': 'තවම කිසිවක් එක් කර නැත',
    'CA & CAT Past Paper': 'CA සහ CAT පසුගිය ප්‍රශ්න පත්‍ර',
    'Timetable': 'කාලසටහන',
    'Kuppi Sessions': 'කුප්පි සැසි'
});

/** The built-in translations of a language (only Sinhala has any); an empty object for the others. */
export const builtInTranslations = locale => (locale === 'si' ? BUILT_IN_SINHALA : {});
