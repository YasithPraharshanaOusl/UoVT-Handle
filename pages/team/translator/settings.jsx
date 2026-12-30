import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';

export default function translatorSettings(req, res) {
    const { user, languages } = req.translator;
    const body = `<section class="trn-panel trn-settings-panel"><p>Theme follows your ULLMS display preference. Other workspace settings are saved in this browser for your account.</p>
        <form class="trn-form trn-settings" data-translator-settings>
            <fieldset><legend>Appearance</legend>
                <label>Website theme<select name="theme"><option value="auto">Auto</option></select></label>
                <label class="trn-check-label"><input type="checkbox" name="highContrast"> <span>High contrast in this workspace</span></label>
                <label>Workspace density<select name="density"><option value="compact">Compact</option><option value="comfortable">Comfortable</option></select></label>
                <label>Text size<select name="panelSize"><option value="normal">Normal</option><option value="large">Large</option><option value="xlarge">Extra large</option></select></label>
                <label>Panel labels<select name="locale"><option value="en">English</option><option value="si">සිංහල</option></select></label>
            </fieldset>
            <fieldset><legend>Editing</legend>
                <label>Default language<select name="language"><option value="">Workspace default</option>${languages.map(language => `<option value="${e(language.code)}">${e(language.name)}</option>`).join('')}</select></label>
                <label>Default filter<select name="status"><option value="all">All phrases</option><option value="missing">Needs translation</option><option value="translated">Translated</option></select></label>
                <label>Editor font<select name="font"><option value="system">System default</option><option value="sinhala">Sinhala</option><option value="tamil">Tamil</option></select></label>
                <label>Editor font size<select name="editorSize"><option value="normal">Normal</option><option value="large">Large</option><option value="xlarge">Extra large</option></select></label>
                <label>Editor layout<select name="layout"><option value="side">Side by side</option><option value="stack">Stacked</option></select></label>
                <label class="trn-check-label"><input type="checkbox" name="focus"> <span>Focus mode</span></label>
                <label class="trn-check-label"><input type="checkbox" name="advance"> <span>Open the next phrase after saving</span></label>
                <label class="trn-check-label"><input type="checkbox" name="shortcuts"> <span>Enable keyboard shortcuts</span></label>
                <p><kbd>Ctrl</kbd> / <kbd>Cmd</kbd> + <kbd>Enter</kbd> saves a translator draft or publishes a reviewer translation. <kbd>Alt</kbd> + <kbd>↑</kbd> / <kbd>↓</kbd> moves through the Phrase library or an assigned task.</p>
            </fieldset>
            ${user.role === 'admin' ? '' : `<fieldset><legend>Notifications</legend>
                <label class="trn-check-label"><input type="checkbox" name="assignment"> <span>New assignments</span></label>
                <label class="trn-check-label"><input type="checkbox" name="changes_requested"> <span>Reviewer corrections</span></label>
                <label class="trn-check-label"><input type="checkbox" name="published"> <span>Published translations</span></label>
                <label>Daily word goal<input type="number" name="goal" min="1" max="10000" placeholder="Optional"></label>
            </fieldset>`}
            <div class="trn-settings-actions"><button class="trn-primary" type="submit">Save settings</button><p role="status" data-settings-status></p></div>
        </form></section>`;
    return res.send(translatorShell({ title: 'Settings', user, active: 'settings', body }));
}
