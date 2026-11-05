export function shouldShowNavigationLoading({
    defaultPrevented = false,
    button = 0,
    metaKey = false,
    ctrlKey = false,
    shiftKey = false,
    altKey = false,
    target = '',
    download = false,
    currentUrl = '',
    nextUrl = ''
} = {}) {
    if (defaultPrevented || button !== 0 || metaKey || ctrlKey || shiftKey || altKey || target === '_blank' || download) {
        return false;
    }
    try {
        const next = new URL(nextUrl, currentUrl);
        const current = new URL(currentUrl);
        if (next.origin !== current.origin || next.protocol === 'mailto:' || next.protocol === 'tel:') return false;
        if (next.pathname === current.pathname && next.search === current.search && next.hash !== current.hash) return false;
        return next.href !== current.href;
    } catch {
        return false;
    }
}
