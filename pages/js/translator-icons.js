(() => {
    const paths = {
        close:'M6 6l12 12M18 6L6 18',
        simple:'M3 4h18v16H3z',
        standard:'M3 4h18v16H3zM9 4v16',
        advanced:'M2 4h20v16H2zM8 4v16M16 4v16',
        scratch:'M14 4H4v16h16V10M9 15l1-4 9-9 3 3-9 9-4 1z',
        load:'M4 3v6h9a7 7 0 0 1 7 7v4M10 3L4 9l6 6',
        insert:'M4 4v4a7 7 0 0 0 7 7h9M14 9l6 6-6 6',
        spell:'M3 14l4-10 4 10M5 10h4M14 5h6l-6 8h6M8 18l3 3 5-5',
        stop:'M6 6h12v12H6z',
        alerts:'M12 7v6M12 17v.1M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
        guide:'M5 3h14v18H5zM8 7h8M8 11h8M8 15h6',
        help:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M9 9a3 3 0 1 1 4 2.8q-1 .4-1 2.2M12 16v.2',
        remove:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
        select:'M4 4h16v16H4zM8 12l3 3 6-7',
        symbols:'M3 5h18v14H3zM6 9h1m4 0h1m4 0h1M6 12h1m4 0h1m4 0h1M9 15h6',
        sound:'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 5q6 7 0 14',
        mic:'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 10a7 7 0 0 0 14 0M12 17v4M9 21h6',
        prev:'M15 5l-7 7 7 7', next:'M9 5l7 7-7 7',
        copy:'M8 8h12v13H8zM4 16H3V3h12v1',
        bookmark:'M6 3h12v18l-6-4-6 4z',
        queue:'M3 4h18v16H3zM10 4v16M6 9h1M6 13h1',
        feed:'M3 4h18v16H3zM14 4v16M17 9h1M17 13h1',
        suggestions:'M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z',
        search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
        preview:'M2 12Q12-3 22 12Q12 27 2 12zM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
        history:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2',
        add:'M12 4v16M4 12h16', file:'M5 3h10l4 4v14H5zM9 11h6M9 15h6',
        view:'M3 7h5m4 0h9M3 17h9m4 0h5M8 5h4v4H8zM12 15h4v4h-4z',
        check:'M4 12l5 5L20 6', missing:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
        technical:'M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16'
    };
    function icon(el, name, label, keepText = false) {
        if (!el || !paths[name]) return;
        const text = label || el.textContent.trim();
        el.title = keepText && el.title ? text + ' — ' + el.title : text;
        el.setAttribute('aria-label', text);
        el.dataset.glyph = name;
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const path = document.createElementNS(svg.namespaceURI, 'path');
        svg.setAttribute('viewBox','0 0 24 24');
        svg.setAttribute('aria-hidden','true');
        path.setAttribute('d', paths[name]);
        svg.append(path);
        el.replaceChildren(svg);
        if (keepText) {
            const caption = document.createElement('span');
            caption.textContent = text;
            el.append(caption);
        }
    }
    window.ullmsTranslatorIcon = icon;
})();
