import { bindResourceAccess } from './admin-resource-access.js';
import { bindTermLabels } from './admin-term-labels.js?studio=1';
import { bindResourceWizard } from './admin-resource-form.js?studio=1';
import { bindResourcePresets } from './admin-resource-audience-presets.js?studio=1';
import { bindResourceStudioCreate } from './admin-resource-studio-create.js';

// On the standalone pages admin-priority already attaches platform detection.
export function bindEntry(form, courses) {
    bindResourceAccess(form);
    bindTermLabels(form, courses);
    if (form.id === 'resourceForm') {
        if (form.hasAttribute('data-resource-studio-workspace')) bindResourceStudioCreate(form);
        else bindResourceWizard(form);
    }
    bindResourcePresets(form);
}

const map = document.querySelector('[data-term-map]');
const form = document.querySelector('#resourceForm, [data-bulk-import-form]');
if (map && form && !form.dataset.entryReady) {
    bindEntry(form, JSON.parse(map.dataset.termMap));
    form.dataset.entryReady = 'true';
}
