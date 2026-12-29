import { escapeHtml as e } from '../../../lib/html.js';
import { translatorShell } from '../../../lib/translator-layout.js';

export default function translatorSettings(req, res) {
    const { user, languages } = req.translator;
    const body = `<section class="trn-panel"><p>These settings are saved in this browser for your account.</p>
        <form class="trn-form trn-settings" data-translator-settings>
            <fieldset><legend>Appearance</legend>
                <label>Theme<select name="theme"><option value="light">Light</option><option value="dark">Dark</option><option value="eyecare">Eye care</option><option value="contrast">High contrast</option></select></label>
                <label>Workspace density<select name="density"><option value="compact">Compact</option><option value="comfortable">Comfortable</option></select></label>
                <label>Text size<select name="panelSize"><option value="normal">Normal</option><option value="large">Large</option><option value="xlarge">Extra large</option></select></label>
                <label>Panel labels<select name="locale"><option value="en">English</option><option value="si">සිංහල</option></select></label>
                <label>Editor font<select name="font"><option value="system">System default</option><option value="sinhala">Sinhala</option><option value="tamil">Tamil</option></select></label>
                <label>Editor font size<select name="editorSize"><option value="normal">Normal</option><option value="large">Large</option><option value="xlarge">Extra large</option></select></label>
                <label>Editor layout<select name="layout"><option value="side">Side by side</option><option value="stack">Stacked</option></select></label>
                <label><input type="checkbox" name="focus"> Focus mode</label>
            </fieldset>
            <fieldset><legend>Editing</legend>
                <label>Default language<select name="language"><option value="">Workspace default</option>${languages.map(language => `<option value="${e(language.code)}">${e(language.name)}</option>`).join('')}</select></label>
                <label>Default filter<select name="status"><option value="all">All phrases</option><option value="missing">Needs translation</option><option value="translated">Translated</option></select></label>
                <label><input type="checkbox" name="advance"> Open the next phrase after saving</label>
                <label><input type="checkbox" name="shortcuts"> Enable keyboard shortcuts</label>
                <p><kbd>Ctrl</kbd> / <kbd>Cmd</kbd> + <kbd>Enter</kbd> saves a draft or translation. <kbd>Alt</kbd> + <kbd>↑</kbd> / <kbd>↓</kbd> moves through an assigned task.</p>
            </fieldset>
            ${user.role === 'admin' ? '' : `<fieldset><legend>Notifications</legend>
                <label><input type="checkbox" name="assignment"> New assignments</label>
                <label><input type="checkbox" name="changes_requested"> Reviewer corrections</label>
                <label><input type="checkbox" name="published"> Published translations</label>
                <label>Daily word goal<input type="number" name="goal" min="1" max="10000" placeholder="Optional"></label>
            </fieldset>`}
            <button class="trn-primary" type="submit">Save settings</button><p role="status" data-settings-status></p>
        </form></section>`;
    return res.send(translatorShell({ title: 'Settings', user, active: 'settings', body }));
}
