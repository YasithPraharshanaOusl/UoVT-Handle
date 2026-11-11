// LOAD-12: tells the browser which links it may fetch ahead of time (Speculation Rules, "prefetch", eagerness "moderate":
// only when the pointer rests on a link or is pressed on, never for every link on the page). Browsers without support ignore the tag.
// Only student and public pages get it. A staff page can change something when it is opened (a conversation page marks
// messages as seen), so staff pages are never fetched ahead.
// The skip list: API answers, anything that signs out, downloads and exports, and links marked download / nofollow / new tab.
export const SPECULATION_SKIP_PATHS = ['/api/*', '/*logout*', '/*signout*', '/*export*', '/*download*', '/*backup*', '/team/*'];

export const SPECULATION_RULES = {
    prefetch: [{
        where: {
            and: [
                { href_matches: { pathname: '/*' } },
                ...SPECULATION_SKIP_PATHS.map(pathname => ({ not: { href_matches: { pathname } } })),
                { not: { selector_matches: '[download], [rel~="nofollow"], [target="_blank"]' } }
            ]
        },
        eagerness: 'moderate'
    }]
};

export const SPECULATION_RULES_TAG = `<script type="speculationrules">${JSON.stringify(SPECULATION_RULES)}</script>`;
