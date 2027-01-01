export function renderStudentCardPreview(container, resource = {}) {
    if (!container) return;
    const { buildSubjectCard, buildResourceItem } = window.ullmsLibraryCard;
    const card = buildSubjectCard({
        title: String(resource.title || '').trim() || 'Your resource title',
        description: String(resource.description || '').trim(),
        image: resource.picture,
        links: [{
            id: 1,
            type: resource.linkType,
            label: String(resource.label || '').trim() || 'Link button preview',
            url: String(resource.url || '').trim(),
            batch: String(resource.batch || '').trim()
        }]
    }, link => buildResourceItem(link, { preview: true }).item, { includeInvalidLinks: true, category: resource.category || '' });
    container.replaceChildren(card);
}
