const PAIRS: Record<string, string> = {
    hover: ':is(:hover, .is-hover)',
    active: ':is(:active, .is-pressed)',
};

const ALREADY_PAIRED = /\.is-(?:hover|pressed)(?![\w-])/;

function isIdentChar(ch: string | undefined): boolean {

    return ch !== undefined && /[\w\-\\\u0080-\uffff]/.test(ch);

}

/**
 * `:hover` → `:is(:hover, .is-hover)` and `:active` → `:is(:active, .is-pressed)`,
 * for whole pseudo-class tokens outside strings, attribute selectors, and
 * escapes. Selectors that already pair either class come back unchanged.
 */
export function rewriteHoverSelector(selector: string): string {

    if (ALREADY_PAIRED.test(selector)) return selector;

    let out = '';
    let quote: string | null = null;
    let bracketDepth = 0;

    for (let i = 0; i < selector.length; i += 1) {

        const ch = selector[i] ?? '';

        if (ch === '\\') {

            out += selector.slice(i, i + 2);
            i += 1;
            continue;

        }

        if (quote) {

            if (ch === quote) quote = null;
            out += ch;
            continue;

        }

        if (ch === '"' || ch === '\'') quote = ch;
        else if (ch === '[') bracketDepth += 1;
        else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
        else if (ch === ':' && bracketDepth === 0 && selector[i - 1] !== ':' && selector[i + 1] !== ':') {

            const name = Object.keys(PAIRS).find(
                (pseudo) => selector.startsWith(pseudo, i + 1) && !isIdentChar(selector[i + 1 + pseudo.length]) && selector[i + 1 + pseudo.length] !== '(',
            );

            if (name) {

                out += PAIRS[name];
                i += name.length;
                continue;

            }

        }

        out += ch;

    }

    return out;

}

/** Each sheet is rewritten once per page, however many shows mount. */
const rewrittenSheets = new WeakSet<CSSStyleSheet>();

function rewriteRules(rules: CSSRuleList): void {

    for (const rule of rules) {

        if (rule instanceof CSSStyleRule) {

            const next = rewriteHoverSelector(rule.selectorText);

            try {

                if (next !== rule.selectorText) rule.selectorText = next;

            } catch {
                // Engines without a selectorText setter keep the rule as written.
            }

        }
        if ('cssRules' in rule && rule.cssRules instanceof CSSRuleList) rewriteRules(rule.cssRules);

    }

}

/**
 * Make every `:hover` and `:active` rule on the page also match busker's demo
 * classes. Rules are edited in place, so cascade order and specificity hold.
 * Cross-origin sheets, sheets added later, and shadow DOM styles are not covered.
 */
export function rewriteDocumentHoverRules(doc: Document = document): void {

    for (const sheet of doc.styleSheets) {

        if (rewrittenSheets.has(sheet)) continue;

        let rules: CSSRuleList;

        try {

            rules = sheet.cssRules;

        } catch {

            continue;

        }
        rewrittenSheets.add(sheet);
        rewriteRules(rules);

    }

}
