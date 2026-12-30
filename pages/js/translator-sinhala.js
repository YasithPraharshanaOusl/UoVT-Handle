(() => {
    const shell = document.querySelector('[data-translator-owner]');
    if (!shell) return;
    const labels = new Map(Object.entries({
        'Workspace': 'වැඩ අවකාශය', 'Reference': 'යොමු', 'Team': 'කණ්ඩායම', 'Personal': 'පෞද්ගලික',
        'Simple': 'සරල', 'Standard': 'සාමාන්‍ය', 'Advanced': 'උසස්', 'Scratchpad': 'පෙරහුරු පුවරුව',
        'Library': 'එකතුව', 'Missing': 'අතපසු වූ', 'Spelling': 'අක්ෂර වින්‍යාසය', 'Use current phrase': 'දැනට තෝරා ඇති පෙළ ගන්න',
        'Insert translation': 'පරිවර්තනය ඇතුළත් කරන්න', 'Publish & next': 'පළ කර ඊළඟට යන්න', 'Save draft & next': 'කෙටුම්පත සුරැකීමෙන් පසු ඊළඟට යන්න',
        'Publish only': 'පළ කරන්න', 'Save draft only': 'කෙටුම්පත පමණක් සුරකින්න', 'Previous / next phrase': 'පෙර / ඊළඟ වාක්‍ය ඛණ්ඩය',
        'Publish translation': 'පරිවර්තනය පළ කරන්න', 'Overview': 'දළ විශ්ලේෂණය', 'Missing translations': 'අතපසු වූ පරිවර්තන', 'Quick search': 'ක්ෂණික සෙවීම', 'Compact': 'සංක්ෂිප්ත', 'Comfortable': 'පහසු', 'High contrast': 'ඉහළ විභේදනය', 'Workspace density': 'වැඩ අවකාශයේ ඝනත්වය',  'Phrase library': 'වාක්‍ය ඛණ්ඩ එකතුව', 'Translation tasks': 'පරිවර්තන කාර්යයන්',
        'Correction inbox': 'නිවැරදි කිරීම්', 'Reviewer messages': 'සමාලෝචක පණිවිඩ', 'Glossary': 'පාරිභාෂික ශබ්දකෝෂය',
        'Style guide': 'රචනා මාර්ගෝපදේශය', 'My progress': 'මගේ ප්‍රගතිය', 'Language toolkit': 'භාෂා මෙවලම්',
        'My account': 'මගේ ගිණුම', 'Settings': 'සැකසුම්', 'Help': 'උදව්', 'Sign out': 'ඉවත් වන්න',
        'Focus mode': 'අවධානය යොමු කිරීමේ ප්‍රකාරය', 'Notifications': 'දැනුම්දීම්', 'Mark all as read': 'සියල්ල කියවූ ලෙස සලකුණු කරන්න',
        'Language': 'භාෂාව', 'Search': 'සොයන්න', 'Status': 'තත්ත්වය', 'Sort': 'පිළිවෙළ', 'Per page': 'පිටුවකට',
        'Apply': 'යොදන්න', 'Completion': 'සම්පූර්ණත්වය', 'All phrases': 'සියලු වාක්‍ය ඛණ්ඩ',
        'Needs translation': 'පරිවර්තනය අවශ්‍යයි', 'Translated': 'පරිවර්තනය කර ඇත', 'Alphabetical': 'අකාරාදී පිළිවෙළ',
        'Recently updated': 'මෑතදී යාවත්කාලීන කළ', 'Oldest first': 'පැරණි ඒවා මුලින්', 'Previous': 'පෙර', 'Next': 'ඊළඟ',
        'Phrase editor': 'වාක්‍ය ඛණ්ඩ සංස්කාරකය', 'English source': 'මුල් ඉංග්‍රීසි පෙළ', 'Translation': 'පරිවර්තනය',
        'Copy source': 'මුල් පෙළ පිටපත් කරන්න', 'Copy translation': 'පරිවර්තනය පිටපත් කරන්න', 'Currently published': 'දැනට ප්‍රකාශිත පෙළ',
        'Save draft': 'කෙටුම්පත සුරකින්න', 'Submit for review': 'සමාලෝචනයට යවන්න', 'Draft saved': 'කෙටුම්පත සුරැකිණි',
        'Under review': 'සමාලෝචනය වෙමින් පවතී', 'Correction requested': 'නිවැරදි කිරීමක් ඉල්ලා ඇත', 'Published': 'ප්‍රකාශිතයි',
        'Assigned': 'පවරා ඇත', 'Draft': 'කෙටුම්පත', 'Reviewer correction request': 'සමාලෝචකයාගේ නිවැරදි කිරීමේ ඉල්ලීම',
        'Translation memory and glossary': 'පරිවර්තන මතකය සහ පාරිභාෂික ශබ්දකෝෂය', 'Translation memory': 'පරිවර්තන මතකය',
        'Glossary / terms': 'ශබ්දකෝෂය / පද', 'Similar translations': 'සමාන පරිවර්තන', 'Find matches': 'ගැළපීම් සොයන්න',
        'Lookup type': 'සෙවුම් වර්ගය', 'Search published translations': 'ප්‍රකාශිත පරිවර්තන සොයන්න',
        'Placeholder and quality checks': 'ස්ථානධාරක සහ ගුණාත්මකභාවය පරීක්ෂා කිරීම',
        'Version history': 'අනුවාද ඉතිහාසය', 'Earlier version': 'පෙර අනුවාදය', 'Current saved text': 'දැනට සුරැකි පෙළ',
        'Load as draft': 'කෙටුම්පතක් ලෙස ගන්න', 'Ask Reviewer': 'සමාලෝචකයාගෙන් අසන්න', 'Reviewer reply': 'සමාලෝචක පිළිතුර',
        'Private note': 'පෞද්ගලික සටහන', 'Note': 'සටහන', 'Save note': 'සටහන සුරකින්න', 'Bookmark': 'පිටු සලකුණක් එක් කරන්න',
        'Remove bookmark': 'පිටු සලකුණ ඉවත් කරන්න', 'Bookmarked phrases': 'සලකුණු කළ වාක්‍ය ඛණ්ඩ',
        'Restore browser copy': 'බ්‍රව්සරයේ පිටපත ලබාගන්න', 'Discard browser copy': 'බ්‍රව්සරයේ පිටපත ඉවත දමන්න',
        'Input and reading tools': 'ටයිප් කිරීමේ සහ කියවීමේ මෙවලම්', 'Voice typing': 'කටහඬින් ටයිප් කිරීම', 'Read aloud': 'හඬ නඟා කියවන්න',
        'Phone-width preview': 'දුරකථන පළලින් පෙරදසුන', 'Sinhala spelling': 'සිංහල අක්ෂර වින්‍යාසය',
        'Sinhala word list': 'සිංහල වචන ලැයිස්තුව', 'Check spelling': 'අක්ෂර වින්‍යාසය පරීක්ෂා කරන්න',
        'English dictionary': 'ඉංග්‍රීසි ශබ්දකෝෂය', 'English word': 'ඉංග්‍රීසි වචනය', 'Look up': 'අර්ථය සොයන්න',
        'Offline CSV': 'අන්තර්ජාලය රහිතව CSV භාවිතය', 'Export visible phrases': 'පෙනෙන වාක්‍ය ඛණ්ඩ අපනයනය කරන්න',
        'Choose CSV file': 'CSV ගොනුව තෝරන්න', 'CSV contents': 'CSV අන්තර්ගතය', 'Import drafts': 'කෙටුම්පත් ආයාත කරන්න',
        'Find and replace draft text': 'කෙටුම්පත් පෙළ සොයා ප්‍රතිස්ථාපනය කරන්න', 'Find exact text': 'නිශ්චිත පෙළ සොයන්න',
        'Replace with': 'ප්‍රතිස්ථාපන පෙළ', 'Preview': 'පෙරදසුන', 'Update selected drafts': 'තෝරාගත් කෙටුම්පත් යාවත්කාලීන කරන්න',
        'Appearance': 'පෙනුම', 'Theme': 'තේමාව', 'Light': 'ආලෝක', 'Dark': 'අඳුරු', 'Eye care': 'ඇස්වලට පහසු',
        'Text size': 'අකුරු ප්‍රමාණය', 'Normal': 'සාමාන්‍ය', 'Large': 'විශාල', 'Extra large': 'ඉතා විශාල',
        'Panel labels': 'පැනල ලේබල', 'Editor font': 'සංස්කාරක අකුරු වර්ගය', 'Editor font size': 'සංස්කාරක අකුරු ප්‍රමාණය',
        'Editor layout': 'සංස්කාරක සැකැස්ම', 'System default': 'පද්ධතියේ පෙරනිමිය', 'Side by side': 'පැත්තෙන් පැත්ත', 'Stacked': 'උඩින් යට',
        'Editing': 'සංස්කරණය', 'Default language': 'පෙරනිමි භාෂාව', 'Default filter': 'පෙරනිමි පෙරහන',
        'Workspace default': 'වැඩබිමේ පෙරනිමිය', 'Open the next phrase after saving': 'සුරැකීමෙන් පසු ඊළඟ වාක්‍ය ඛණ්ඩය විවෘත කරන්න',
        'Enable keyboard shortcuts': 'යතුරුපුවරු කෙටිමං සක්‍රිය කරන්න', 'New assignments': 'නව පැවරුම්',
        'Reviewer corrections': 'සමාලෝචක නිවැරදි කිරීම්', 'Published translations': 'ප්‍රකාශිත පරිවර්තන',
        'Daily word goal': 'දෛනික වචන ඉලක්කය', 'Save settings': 'සැකසුම් සුරකින්න', 'Active sessions': 'සක්‍රිය සැසි',
        'Sign out other devices': 'අනෙකුත් උපාංගවලින් ඉවත් වන්න', 'Change password': 'මුරපදය වෙනස් කරන්න',
        'Current password': 'වත්මන් මුරපදය', 'New password': 'නව මුරපදය', 'Confirm new password': 'නව මුරපදය තහවුරු කරන්න',
        'Display name': 'පෙන්වන නම', 'Username': 'පරිශීලක නාමය', 'Email': 'විද්‍යුත් තැපෑල', 'Assigned languages': 'පැවරූ භාෂා',
        'Request type': 'ඉල්ලීමේ වර්ගය', 'Phrase question': 'වාක්‍ය ඛණ්ඩය පිළිබඳ ප්‍රශ්නය', 'Request more work': 'තවත් වැඩ ඉල්ලන්න',
        'Request more time': 'තවත් කාලය ඉල්ලන්න', 'Message': 'පණිවිඩය', 'Send to Reviewer': 'සමාලෝචකයා වෙත යවන්න',
        'Messages and notices': 'පණිවිඩ සහ දැන්වීම්', 'Reviewer notice': 'සමාලෝචක දැන්වීම', 'Profile': 'පැතිකඩ',
        'Translation studio': 'පරිවර්තන සංස්කාරකය', 'Phrase queue': 'වාක්‍ය ඛණ්ඩ පෝලිම', 'Search phrases': 'වාක්‍ය ඛණ්ඩ සොයන්න',
        'My translation tasks': 'මගේ පරිවර්තන කාර්යයන්', 'Returned translations': 'ආපසු එවූ පරිවර්තන', 'Open task': 'කාර්යය විවෘත කරන්න',
        'Pin': 'අමුණන්න', 'Unpin': 'ඇමිණීම ඉවත් කරන්න', 'Deadline': 'අවසන් දිනය', 'Deadlines': 'අවසන් දින',
        'Date': 'දිනය', 'Words translated': 'පරිවර්තනය කළ වචන', 'Approvals': 'අනුමැති', 'My activity': 'මගේ ක්‍රියාකාරකම්',
        'English term': 'ඉංග්‍රීසි පදය', 'Preferred translation': 'නිර්දේශිත පරිවර්තනය', 'View guide': 'මාර්ගෝපදේශය බලන්න',
        'View': 'බලන්න', 'Language guidelines': 'භාෂා මාර්ගෝපදේශ', 'Save guide': 'මාර්ගෝපදේශය සුරකින්න', 'Get started': 'ආරම්භ කරන්න'
    }));
    const selector = 'button, label, legend, option, summary, .trn-nav-link > span:first-child, .trn-page-heading h1, .trn-column-label, .trn-side-note strong, .trn-panel h2, .trn-panel h3, .trn-notifications summary, .trn-editor-actions a, .trn-progress-table thead th, dt';
    const saved = new WeakMap();
    const title = document.title;
    function apply() {
        const sinhala = shell.dataset.uiLocale === 'si';
        for (const element of shell.querySelectorAll(selector)) {
            if (element.closest('.trn-task-card h2, .trn-queue-copy, [data-preview-text], [data-toolkit-results], [data-suggestions]')) continue;
            for (const node of element.childNodes) {
                if (node.nodeType !== Node.TEXT_NODE) continue;
                const previous = saved.get(node);
                const original = previous && node.nodeValue === previous.translation ? previous.original : node.nodeValue;
                const translated = labels.get(original.trim());
                if (!translated) continue;
                const localized = original.replace(original.trim(), translated);
                saved.set(node, { original, translation: localized });
                node.nodeValue = sinhala ? localized : original;
                if (sinhala) element.lang = 'si';
                else if (element.lang === 'si') element.removeAttribute('lang');
            }
        }
        const [first, ...rest] = title.split(' · ');
        document.title = [sinhala ? labels.get(first) || first : first, ...rest].join(' · ');
    }
    apply();
    window.addEventListener('translator-language-change', apply);
})();
