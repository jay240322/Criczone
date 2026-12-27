const ALLOWED_TAGS = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'H3', 'H4', 'SPAN', 'A']);

export function sanitizeHtml(input = '') {
    if (!input || typeof input !== 'string') return '';
    if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
        return input.replace(/<[^>]*>/g, '');
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(input, 'text/html');

    const cleanNode = (node) => {
        if (node.nodeType === Node.TEXT_NODE) {
            return node.textContent
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;');
        }
        if (node.nodeType !== Node.ELEMENT_NODE) {
            return '';
        }
        const tag = node.tagName.toUpperCase();
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'IFRAME' || tag === 'OBJECT' || tag === 'EMBED') {
            return '';
        }

        const inner = Array.from(node.childNodes).map(cleanNode).join('');
        if (!ALLOWED_TAGS.has(tag)) {
            return inner;
        }

        const lower = tag.toLowerCase();
        if (tag === 'BR') return '<br />';
        if (tag === 'A') {
            const href = (node.getAttribute('href') || '').trim();
            if (/^https?:\/\//i.test(href)) {
                const safeHref = href.replace(/"/g, '&quot;');
                return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${inner}</a>`;
            }
            return inner;
        }
        return `<${lower}>${inner}</${lower}>`;
    };

    return Array.from(doc.body.childNodes).map(cleanNode).join('');
}
