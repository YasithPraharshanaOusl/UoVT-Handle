// Help is separate from the team's editable style guide. No draft or account data goes here.
export const helpButton = `<button type="button" class="trn-secondary lr-help-button" data-open-lr-help hidden aria-haspopup="dialog" aria-controls="lr-help">
    <svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 2.8q-1 .4-1 2.2m0 2v1"/></svg>Quick guide</button>`;

export function translatorHelp(admin) {
    return `<dialog id="lr-help" class="trn-command-dialog lr-help" aria-labelledby="lr-title">
        <div class="trn-dialog-head"><h2 id="lr-title">Quick guide</h2>
            <button type="button" class="trn-icon-btn" data-close-help aria-label="Close quick guide" autofocus>×</button></div>
        <div class="lr-languages" role="group" aria-label="Guide language">
            <button type="button" lang="si" data-help-lang="si" aria-pressed="true">සිංහල</button>
            <button type="button" lang="en" data-help-lang="en" aria-pressed="false">English</button></div>
        <section lang="si" data-help-copy>
            <h3>පරිවර්තනයක් කරන්නේ කොහොමද?</h3>
            <p><b lang="en">Phrase library</b> එකේ <b lang="en">Standard</b> තෝරන්න. ලැයිස්තුවෙන් වාක්‍යයක් තෝරලා <b lang="en">Translation</b> කොටුවේ පරිවර්තනය ලියන්න.</p>
            <div class="lr-example"><b>උදාහරණයක්</b><p><b lang="en">Glossary</b> එකෙන් වචනයකට ගැළපෙන යෙදුම බලන්න.</p>
            <strong><span lang="en">Save</span> → සුරකින්න</strong>
            <p><b lang="en">Style guide</b> එකේ ලියන විදිහ ගැන උපදෙස් තියෙනවා. උදාහරණයක් ලෙස බොත්තමක ක්‍රියාව කෙටියෙන් දක්වන්න.</p>
            <strong><span lang="en">Save changes</span> → වෙනස්කම් සුරකින්න</strong></div>
            <p>මේ දෙකම හිස් වුණත් පරිවර්තනය කරන්න පුළුවන්. උදව් අවශ්‍ය නම් <b lang="en">Advanced → Similar translations</b> සහ <b lang="en">Glossary</b> යටතේ ගැළපෙන වචන බලන්න. උපදෙස් කියවන්න උදව් තීරුවේ පහළින් ඇති <b lang="en">Style guide</b> තෝරන්න.</p>
            ${admin ? '<p><b>ඔබ ඉන්නේ Reviewer ලෙසයි.</b> <span lang="en">Save and publish</span> කළ විට පරිවර්තනය වෙබ් අඩවියේ පළ වෙනවා. අනිත් අය එවූ පරිවර්තන බලන්න <b lang="en">Review &amp; publish</b> වෙත යන්න.</p><p>කණ්ඩායමට වචනයක් එක් කරන්න <b lang="en">Glossary → Add term</b> තෝරන්න. ලිවීමේ උපදෙස් වෙනස් කරලා <b lang="en">Save guide</b> ඔබන්න. මේ වෙනස්කම්වලින් කලින් පළ කළ වාක්‍ය වෙනස් වෙන්නේ නැහැ.</p>' : '<p><b lang="en">Save draft</b> ඔබලා කෙටුම්පත සුරකින්න. අවසන් කළ විට <b lang="en">Submit for review</b> ඔබන්න. සමාලෝචකයා පරීක්ෂා කරලා අනුමත කළ පසුව පරිවර්තනය පළ වෙනවා.</p>'}
        </section>
        <section lang="en" data-help-copy hidden>
            <h3>Translate your first phrase</h3>
            <p>Open <b>Phrase library → Standard</b>. Select a phrase from the list and type in <b>Translation</b>. You can start even if both resources are empty.</p>
            <div class="lr-example"><b>Sinhala example</b><p>The <b>Glossary</b> suggests a preferred term.</p><strong>Save → <span lang="si">සුරකින්න</span></strong>
            <p>The <b>Style guide</b> explains how to write. For example, keep button labels short and use a verb.</p><strong>Save changes → <span lang="si">වෙනස්කම් සුරකින්න</span></strong></div>
            <p>In <b>Advanced</b>, check <b>Glossary</b> and <b>Similar translations</b> for matching terms. Choose <b>Style guide</b> at the bottom of the help column to read the team’s rules.</p>
            ${admin ? '<p><b>You are a reviewer.</b> Save and publish makes your translation live. Use <b>Review &amp; publish</b> to approve other people’s drafts or request changes.</p><p>Use <b>Glossary → Add term</b> for a preferred word, or edit the rules and select <b>Save guide</b>. Neither changes published phrases.</p>' : '<p>Choose <b>Save draft</b>, then <b>Submit for review</b> when ready. A reviewer checks the draft before publishing it.</p>'}
        </section>
    </dialog>`;
}
