(function (root) {
  const LF = root.LF;
  if (LF.dom && LF.dom.build === LF.BUILD) return;
  const dom = (LF.dom = { build: LF.BUILD });

  dom.qs = (selector, context) => {
    try {
      return (context || document).querySelector(selector);
    } catch {
      return null;
    }
  };

  dom.qsa = (selector, context) => {
    try {
      return Array.from((context || document).querySelectorAll(selector));
    } catch {
      return [];
    }
  };

  dom.countMatches = selector => {
    try {
      return document.querySelectorAll(selector).length;
    } catch {
      return -1;
    }
  };

  dom.isValidSelector = selector => {
    if (!LF.isSafeSelector(selector)) return false;
    try {
      document.createDocumentFragment().querySelector(selector);
      return true;
    } catch {
      return false;
    }
  };

  dom.matchesSafe = (element, selector) => {
    try {
      return element.matches(selector);
    } catch {
      return false;
    }
  };

  dom.h = (tag, attrs, ...children) => {
    const element = document.createElement(tag);
    const props = [];
    if (attrs) {
      for (const [key, value] of Object.entries(attrs)) {
        if (value === null || value === undefined || value === false) continue;
        if (key === 'class') element.className = value;
        else if (key === 'text') element.textContent = value;
        else if (key.startsWith('on') && typeof value === 'function') element.addEventListener(key.slice(2), value);
        else if (key === 'value' || key === 'checked' || key === 'disabled' || key === 'selected') props.push([key, value]);
        else element.setAttribute(key, value === true ? '' : String(value));
      }
    }
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false) continue;
      element.append(child.nodeType ? child : document.createTextNode(String(child)));
    }
    for (const [key, value] of props) element[key] = value;
    return element;
  };

  dom.shadowHost = cssText => {
    const host = document.createElement('livefly-root');
    host.style.cssText =
      'all:initial!important;position:fixed!important;left:0!important;top:0!important;right:0!important;bottom:0!important;' +
      'z-index:2147483647!important;pointer-events:none!important;display:block!important;contain:none!important;' +
      'transform:none!important;filter:none!important;opacity:1!important;visibility:visible!important';
    const shadow = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(cssText);
    shadow.adoptedStyleSheets = [sheet];
    return { host, shadow };
  };

  const STATE_WORDS = /^(active|open|opened|close|closed|show|shown|hide|hidden|visible|selected|current|focus|focused|hover|hovered|loading|loaded|disabled|enabled|checked|expanded|collapsed|collapsing|collapse|fade|in|out|sticky|stuck|fixed|scrolled|animate|animated|lazy|lazyload|lazyloaded|lazyloading|ready|init|initialized|dark|light|mobile|desktop|touch|first|last|odd|even|clearfix)$/i;
  const STATE_PREFIX = /^(is|has|ng|state)-/i;
  const FRAMEWORK_PREFIX = /^(css|sc|jsx|svelte|astro|emotion|jss|styled)-[A-Za-z0-9]{4,}$/;
  const TEST_ATTRS = ['data-testid', 'data-test-id', 'data-test', 'data-qa', 'data-cy', 'data-automation-id', 'data-component', 'data-role', 'data-section', 'data-id'];
  const SOFT_ATTRS = ['role', 'aria-label', 'name', 'type', 'alt', 'title', 'placeholder', 'itemprop', 'for', 'data-icon'];

  const randomSegment = segment =>
    segment.length >= 5 &&
    /\d/.test(segment) &&
    /[a-z]/i.test(segment) &&
    !/^\d+(px|em|rem|vw|vh|x|xl|xs|sm|md|lg)?$/i.test(segment);

  const mixedCaseNoise = segment => {
    if (!/^[A-Za-z]{5,10}$/.test(segment) || !/[a-z]/.test(segment) || !/[A-Z]/.test(segment)) return false;
    let changes = 0;
    for (let i = 1; i < segment.length; i++) {
      const prevUpper = segment[i - 1] === segment[i - 1].toUpperCase();
      const upper = segment[i] === segment[i].toUpperCase();
      if (prevUpper !== upper) changes++;
    }
    return changes >= 3;
  };

  const looksGenerated = token => {
    if (token.length > 40) return true;
    if (/\d{4,}/.test(token)) return true;
    if (FRAMEWORK_PREFIX.test(token)) return true;
    if (/^_[A-Za-z0-9]{5,}$/.test(token)) return true;
    return token.split(/[-_]/).some(segment => randomSegment(segment) || mixedCaseNoise(segment));
  };

  const ARBITRARY_VALUE = /\[.*\]/;

  const isStableClass = token =>
    token.length >= 2 && !ARBITRARY_VALUE.test(token) && !looksGenerated(token) && !/\d{3,}/.test(token) && !STATE_WORDS.test(token) && !STATE_PREFIX.test(token);

  const REACT_MARK_ID = /:[A-Za-z0-9]*[rR][0-9A-Za-z]+:|«[A-Za-z0-9]*[rR][0-9A-Za-z]+»/;
  const REACT_UNDERSCORE_ID = /(?:^|-)_[A-Za-z0-9]*[rR]_[0-9a-v]+(?:H[0-9a-v]+)?_(?:$|-)/;
  const CLOSURE_ID = /^[A-Za-z0-9]*:[0-9a-z]+$/;
  const RNW_ID = /^id__[a-z0-9]{6,}$/;
  const LIBRARY_COUNTER_ID = /^(?:radix|mui|ember|ui-id|react-aria\d*|downshift|headlessui-[a-z-]+|base-ui|v|chakra-[a-z-]+|mantine-[a-z0-9-]+|rc-[a-z-]+|floating-ui|tippy|popper|reach-[a-z-]+|ext-gen|ext-comp|gwt-uid|yui_[0-9_]*)[-_]?\d+(?:[-_]\d+)*$/i;
  const ANGULAR_COUNTER_ID = /^(?:mat|cdk)-[a-z-]+?-(?:a\d+-)?\d+$/;
  const DOWNSHIFT_ID = /^downshift-\d+-/;

  dom.idKind = id => {
    if (typeof id !== 'string' || !id || id.length > 60) return 'random';
    if (REACT_MARK_ID.test(id) || REACT_UNDERSCORE_ID.test(id)) return 'generated';
    if (CLOSURE_ID.test(id) || RNW_ID.test(id)) return 'generated';
    if (LIBRARY_COUNTER_ID.test(id) || ANGULAR_COUNTER_ID.test(id) || DOWNSHIFT_ID.test(id)) return 'generated';
    if (/[:\s]/.test(id)) return 'random';
    if (/^\d+$/.test(id)) return 'counter';
    if (looksGenerated(id)) return 'random';
    if (/\d$/.test(id)) return 'counter';
    return 'stable';
  };

  const HEX = /^[0-9a-fA-F]{1,6}/;

  const readName = (text, at, whole) => {
    let name = '';
    let i = at;
    while (i < text.length) {
      const c = text[i];
      if (c === '\\') {
        const hex = HEX.exec(text.slice(i + 1, i + 7));
        if (hex) {
          const code = Number.parseInt(hex[0], 16);
          name += String.fromCodePoint(code > 0 && code <= 0x10ffff ? code : 0xfffd);
          i += 1 + hex[0].length;
          if (text[i] === ' ') i++;
        } else {
          name += text[i + 1] || '';
          i += 2;
        }
      } else if (whole || /[\w-]/.test(c) || c > '\u007f') {
        name += c;
        i++;
      } else {
        break;
      }
    }
    return { name, end: i };
  };

  const POSITION_PSEUDO = /^:nth-(?:last-)?(?:child|of-type)\(/i;
  const ID_ATTR = /^\[\s*id\s*=\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^\]\s]+))\s*(?:[is]\s*)?\]/i;

  const selectorFacts = selector => {
    const text = LF.normalizeSelector(selector);
    const ids = [];
    let position = false;
    let quote = '';
    let bracket = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quote) {
        if (c === '\\') i++;
        else if (c === quote) quote = '';
      } else if (c === '\\') {
        i++;
      } else if (c === '"' || c === "'") {
        quote = c;
      } else if (bracket) {
        if (c === ']') bracket = false;
      } else if (c === '[') {
        bracket = true;
        const match = ID_ATTR.exec(text.slice(i));
        if (match) ids.push(readName(match[1] || match[2] || match[3] || '', 0, true).name);
      } else if (c === '#') {
        const read = readName(text, i + 1, false);
        ids.push(read.name);
        i = read.end - 1;
      } else if (c === ':' && POSITION_PSEUDO.test(text.slice(i, i + 24))) {
        position = true;
      }
    }
    return { ids, position };
  };

  const partAudit = part => {
    const facts = selectorFacts(part);
    const kinds = facts.ids.map(dom.idKind);
    if (kinds.includes('generated')) return 'dead';
    return facts.position || kinds.includes('counter') || kinds.includes('random') ? 'fragile' : 'ok';
  };

  const auditOf = selector => {
    const parts = LF.splitTopLevel(LF.normalizeSelector(selector), ',').map(part => part.trim()).filter(Boolean);
    const kinds = parts.map(partAudit);
    const live = parts.filter((part, index) => kinds[index] !== 'dead');
    const audit = parts.length && !live.length ? 'dead' : kinds.includes('fragile') ? 'fragile' : 'ok';
    return { audit, parts: parts.length, live: live.length === parts.length ? selector : live.join(', ') };
  };

  dom.auditSelector = selector => auditOf(selector).audit;

  const AUDIT_MEMO = 2000;
  const audits = new Map();

  const auditFor = rule => {
    let found = audits.get(rule.sel);
    if (!found) {
      if (audits.size >= AUDIT_MEMO) audits.clear();
      found = auditOf(rule.sel);
      audits.set(rule.sel, found);
    }
    return found;
  };

  const isOld = rule => Boolean(rule) && rule.v !== 2;

  dom.auditRule = rule => (isOld(rule) ? auditFor(rule).audit : '');

  dom.liveSelector = rule => (isOld(rule) ? auditFor(rule).live : rule.sel);

  dom.auditRules = rules => {
    const found = { dead: [], fragile: [], ok: [] };
    for (const rule of rules || []) {
      const audit = Object.keys(rule.d || {}).length ? dom.auditRule(rule) : '';
      if (audit) found[audit].push(rule);
    }
    return found;
  };

  const lastCompound = text => {
    let depth = 0;
    let quote = '';
    let start = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quote) {
        if (c === '\\') i++;
        else if (c === quote) quote = '';
      } else if (c === '\\') i++;
      else if (c === '"' || c === "'") quote = c;
      else if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
      else if (depth === 0 && /[\s>+~]/.test(c)) start = i + 1;
    }
    return text.slice(start);
  };

  const ownText = (compound, values) => {
    let own = '';
    let depth = 0;
    let quote = '';
    for (let i = 0; i < compound.length; i++) {
      const c = compound[i];
      const outside = depth === 0;
      const quoted = Boolean(quote);
      if (c === '\\') {
        if (outside && (values || !quoted)) own += c + (compound[i + 1] || '');
        i++;
        continue;
      }
      if (quoted) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '(') depth++;
      else if (c === ')') depth = Math.max(0, depth - 1);
      if (outside && depth === 0 && (values || (!quoted && !quote))) own += c;
    }
    return own;
  };

  const EXACT_ATTRS = [
    ['testid', new RegExp('\\[\\s*(?:' + TEST_ATTRS.join('|') + ')\\s*=', 'i')],
    ['href', /\[\s*href\s*=/i],
    ['data-label', /\[\s*data-label\s*=/i],
    ['aria-label', /\[\s*aria-label\s*=/i]
  ];

  const exactAnchor = selector => {
    const last = lastCompound(LF.normalizeSelector(selector));
    const names = ownText(last, false);
    const attr = EXACT_ATTRS.find(([, mark]) => mark.test(names));
    if (attr) return attr[0];
    const ids = selectorFacts(ownText(last, true)).ids;
    return ids.length > 0 && ids.every(id => dom.idKind(id) === 'stable') ? 'id' : '';
  };

  dom.adoptAnchor = rule => {
    if (!isOld(rule)) return '';
    const found = auditFor(rule);
    return found.audit === 'ok' && found.parts === 1 ? exactAnchor(rule.sel) : '';
  };

  const modulePrefix = token => {
    const match = /^(.{3,}?__)[A-Za-z0-9_-]{4,12}$/.exec(token);
    return match && looksGenerated(token) ? match[1] : '';
  };

  const classTokens = element => {
    const raw = element.getAttribute('class');
    return raw ? raw.split(/\s+/).filter(Boolean) : [];
  };

  const quoteAttr = value => '"' + String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ') + '"';

  const NAVLIKE = 'nav,[role="navigation"],[role="menu"],[role="menubar"]';
  const NAVLIKE_SCOPE = ':is(' + NAVLIKE + ') ';
  const LANDMARKS = [
    ['navlike', NAVLIKE],
    ['aside', 'aside,[role="complementary"]'],
    ['main', 'main,[role="main"]'],
    ['header', 'header,[role="banner"]'],
    ['footer', 'footer,[role="contentinfo"]']
  ];
  const LANDMARK_ANY = LANDMARKS.map(entry => entry[1]).join(',');
  const TIER_TESTID = 0;
  const TIER_HREF = 1;
  const TIER_LABEL = 2;
  const TIER_ID = 3;
  const TIER_SHAPE = 4;
  const TIER_WEAK = 5;

  const hrefPath = element => (element.getAttribute('href') || '').trim().replace(/[?#].*$/, '');

  const hrefMatch = (element, href) =>
    (element.getAttribute('href') || '').trim() === href
      ? 'a[href=' + quoteAttr(href) + ']'
      : 'a:is([href=' + quoteAttr(href) + '],[href^=' + quoteAttr(href + '?') + '],[href^=' + quoteAttr(href + '#') + '])';

  const candidatesFor = element => {
    const tag = CSS.escape(element.localName);
    const out = [];
    const push = (tier, kind, sel) => {
      if (sel && !out.some(item => item.sel === sel)) out.push({ sel, kind, tier });
    };
    const attr = (tier, kind, name, limit, plain) => {
      const value = element.getAttribute(name);
      if (!value || value.length > limit || /\d/.test(value) === plain) return;
      push(tier, kind, tag + '[' + name + '=' + quoteAttr(value) + ']');
    };
    for (const name of TEST_ATTRS) attr(TIER_TESTID, 'testid', name, 80, true);
    if (element.localName === 'a') {
      const href = hrefPath(element);
      if (href && href.length <= 120) {
        const scoped = element.parentElement && element.parentElement.closest(NAVLIKE);
        push(TIER_HREF, 'href', (scoped ? NAVLIKE_SCOPE : '') + hrefMatch(element, href));
      }
    }
    attr(TIER_LABEL, 'data-label', 'data-label', 80, true);
    attr(TIER_LABEL, 'aria-label', 'aria-label', 80, true);
    if (!element.hasAttribute('data-label')) {
      const holder = element.querySelector('[data-label]');
      const label = holder ? holder.getAttribute('data-label') : '';
      if (label && label.length <= 80 && !/\d/.test(label)) {
        const inner = '[data-label=' + quoteAttr(label) + ']';
        let single = false;
        try {
          single = !element.querySelector('[data-label]:not(' + inner + ')');
        } catch {
          single = false;
        }
        if (single) push(TIER_LABEL, 'has-label', tag + ':has(' + inner + ')');
      }
    }
    const id = element.getAttribute('id') || '';
    const idKind = id ? dom.idKind(id) : '';
    if (idKind === 'stable') push(TIER_ID, 'id', '#' + CSS.escape(id));
    const tokens = classTokens(element);
    const stable = tokens.filter(isStableClass).slice(0, 3);
    stable.forEach((_, index) => {
      push(TIER_SHAPE, 'class', tag + stable.slice(0, index + 1).map(token => '.' + CSS.escape(token)).join(''));
    });
    if (stable.length) push(TIER_SHAPE, 'class', '.' + CSS.escape(stable[0]));
    const prefix = tokens.map(modulePrefix).find(Boolean);
    if (prefix) push(TIER_SHAPE, 'class', tag + '[class*=' + quoteAttr(prefix) + ']');
    if (['img', 'iframe', 'source', 'video', 'audio', 'embed'].includes(element.localName)) {
      const src = (element.getAttribute('src') || '').trim();
      if (src && !src.startsWith('data:') && !src.startsWith('blob:')) {
        const clean = src.replace(/[?#].*$/, '');
        if (clean.length <= 120) push(TIER_SHAPE, 'class', tag + '[src=' + quoteAttr(clean) + ']');
      }
    }
    for (const name of SOFT_ATTRS) {
      const value = element.getAttribute(name);
      if (!value || value.length > 60) continue;
      if (name === 'aria-label' && /\d/.test(value)) continue;
      push(TIER_SHAPE, 'class', tag + '[' + name + '=' + quoteAttr(value) + ']');
    }
    for (const name of TEST_ATTRS) attr(TIER_SHAPE, 'testid', name, 80, false);
    push(TIER_SHAPE, 'class', tag);
    if (idKind === 'counter') push(TIER_WEAK, 'id-weak', '#' + CSS.escape(id));
    return out;
  };

  const isUnique = (selector, element) => {
    try {
      const found = document.querySelectorAll(selector);
      return found.length === 1 && found[0] === element;
    } catch {
      return false;
    }
  };

  const LINK_LIMIT = 60;
  const CHAIN_DEPTH = 4;
  const ITEM_DEPTH = 12;
  const PERMALINK = /\d{5,}/;
  const ID_PARAM = /^[^=]+=\d{5,}$/;
  const MARKER_ATTRS = TEST_ATTRS.concat(['data-label', 'aria-label']);
  const MARKER_LIMIT = 200;

  const attrAny = (name, tests) => ':is(' + tests.map(([op, text]) => '[' + name + op + quoteAttr(text) + ']').join(',') + ')';

  const linkSel = (name, value) => {
    const tag = name === 'href' ? 'a' : '';
    const cut = value.search(/[?#]/);
    if (cut >= 0) {
      const path = value.slice(0, cut);
      if (PERMALINK.test(path)) return tag + attrAny(name, [['=', path], ['^=', path + '?'], ['^=', path + '#']]);
      const params = value[cut] === '?' ? value.slice(cut + 1).replace(/#.*$/, '').split('&') : [];
      const at = params.findIndex(param => ID_PARAM.test(param));
      if (at === 0) {
        const base = path + '?' + params[0];
        return tag + attrAny(name, [['=', base], ['^=', base + '&'], ['^=', base + '#']]);
      }
      if (at > 0) {
        const part = '&' + params[at];
        return tag + '[' + name + '^=' + quoteAttr(path + '?') + ']' + attrAny(name, [['$=', part], ['*=', part + '&'], ['*=', part + '#']]);
      }
    }
    return tag + '[' + name + '=' + quoteAttr(value) + ']';
  };

  const linksIn = container => {
    const nodes = container.querySelectorAll('a[href],[data-href]');
    if (!nodes.length || nodes.length > LINK_LIMIT) return null;
    const entries = [];
    nodes.forEach((node, order) => {
      const name = node.localName === 'a' && node.hasAttribute('href') ? 'href' : 'data-href';
      const value = node.getAttribute(name) || '';
      if (!value || value !== value.trim() || value.length > 200 || value === '/' || value.startsWith('#') || /^javascript:/i.test(value)) return;
      const chain = [];
      let current = node.parentElement;
      while (current && current !== container) {
        chain.unshift(CSS.escape(current.localName));
        current = current.parentElement;
      }
      entries.push({ node, value, sel: linkSel(name, value), chain, depth: chain.length + 1, order, permalink: PERMALINK.test(value) });
    });
    return entries;
  };

  const extendsValue = (value, base) => value !== base && value.startsWith(base) && /[/?#&]/.test(value[base.length]);

  const anchorLinks = (container, permalinkOnly) => {
    const entries = linksIn(container);
    if (!entries) return [];
    const values = Array.from(new Set(entries.map(entry => entry.value)));
    const permalinks = values.filter(value => PERMALINK.test(value));
    const roots = permalinks.filter(value => !permalinks.some(base => extendsValue(value, base)));
    let wanted = [];
    const numbers = new Set(permalinks.map(value => PERMALINK.exec(value)[0]));
    if (numbers.size >= 1 && numbers.size <= 2) wanted = roots;
    else if (!permalinks.length && values.length === 1 && !permalinkOnly) wanted = values;
    return entries
      .filter(entry => wanted.includes(entry.value))
      .sort((a, b) => a.depth - b.depth || a.order - b.order);
  };

  const containerCompounds = (element, plain) => {
    const tag = CSS.escape(element.localName);
    const out = [];
    for (const name of TEST_ATTRS) {
      const value = element.getAttribute(name);
      if (value && value.length <= 80 && !/\d/.test(value)) out.push(tag + '[' + name + '=' + quoteAttr(value) + ']');
    }
    out.push(tag);
    if (plain) return out;
    const stable = classTokens(element).filter(isStableClass).slice(0, 2);
    stable.forEach((_, index) => {
      out.push(tag + stable.slice(0, index + 1).map(token => '.' + CSS.escape(token)).join(''));
    });
    return out;
  };

  const onlyInside = (selector, container) => {
    try {
      return Array.from(document.querySelectorAll(selector)).every(node => container.contains(node));
    } catch {
      return false;
    }
  };

  const markersOf = node => {
    const out = [];
    for (const name of MARKER_ATTRS) {
      const value = node.getAttribute(name);
      if (value && value.length <= 80 && !/\d/.test(value)) out.push('[' + name + '=' + quoteAttr(value) + ']');
    }
    return out;
  };

  const oneLinkEach = marker => {
    const holders = dom.qsa(marker);
    return holders.length > 0 && holders.length <= MARKER_LIMIT && holders.every(holder => {
      const values = new Set();
      for (const node of holder.querySelectorAll('a[href],[data-href]')) values.add(node.getAttribute('href') || node.getAttribute('data-href'));
      return values.size <= 1;
    });
  };

  const markedForms = (element, link, compounds) => {
    const tag = CSS.escape(element.localName);
    const out = [];
    for (let holder = link.node.parentElement; holder && element.contains(holder); holder = holder.parentElement) {
      for (const marker of markersOf(holder)) {
        if (!oneLinkEach(marker)) continue;
        if (holder === element) out.push(tag + marker + ':has(' + (link.depth === 1 ? '> ' : '') + link.sel + ')');
        else for (const compound of compounds) out.push(compound + ':has(' + marker + ' ' + link.sel + ')');
      }
    }
    if (link.depth <= CHAIN_DEPTH && element.parentElement && element.parentElement.closest(NAVLIKE)) {
      const path = '> ' + link.chain.map(part => part + ' > ').join('') + link.sel;
      for (const compound of compounds) out.push(NAVLIKE_SCOPE + compound + ':has(' + path + ')');
    }
    return out;
  };

  const MODULE = 'section,aside,nav,header,footer,form,[role="region"],[role="complementary"],[role="navigation"],[role="search"],[role="dialog"]';
  const MODULE_NODES = 1500;
  const MODULE_FORMS = 40;
  const STATE_DATA = /^data-(state|open|closed|active|selected|checked|disabled|focus|hover|pressed|highlighted|expanded|collapsed|loading|loaded|visible|hidden|dragging|trigger|input|base-ui|radix|headlessui|popper|floating|side|align|orientation|v-|reactroot)/;

  const moduleAnchor = element => {
    const nodes = element.querySelectorAll('*');
    if (!nodes.length || nodes.length > MODULE_NODES) return '';
    const markers = [];
    const tests = [];
    const links = [];
    const prefixes = new Set();
    const add = (list, form) => {
      if (!list.includes(form)) list.push(form);
    };
    const groups = new Map();
    for (const child of element.children) {
      const signature = child.localName + ' ' + (child.getAttribute('class') || '');
      groups.set(signature, (groups.get(signature) || 0) + 1);
    }
    for (const node of nodes) {
      for (const attr of node.attributes) {
        if (attr.value === '' && attr.name.startsWith('data-') && !/\d/.test(attr.name) && !STATE_DATA.test(attr.name)) add(markers, '[' + CSS.escape(attr.name) + ']');
      }
      for (const name of TEST_ATTRS) {
        const value = node.getAttribute(name);
        if (value && value.length <= 80 && !/\d/.test(value)) add(tests, '[' + name + '=' + quoteAttr(value) + ']');
      }
      if (node.localName !== 'a') continue;
      const raw = (node.getAttribute('href') || '').trim();
      const path = raw.replace(/[?#].*$/, '');
      if (!path || path === '/' || path.length > 120 || /^javascript:/i.test(path)) continue;
      const digits = /\d{5,}/.exec(raw);
      if (digits) {
        prefixes.add(raw.slice(0, digits.index));
        continue;
      }
      let top = node;
      while (top.parentElement !== element) top = top.parentElement;
      const repeated = top !== node && groups.get(top.localName + ' ' + (top.getAttribute('class') || '')) > 1;
      const form = hrefMatch(node, path);
      if (!links.some(link => link.form === form)) links.push({ form, rank: (repeated ? 2 : 0) + (raw === path ? 0 : 1), size: path.length });
    }
    links.sort((a, b) => a.rank - b.rank || a.size - b.size);
    const forms = markers.concat(tests);
    if (prefixes.size === 1) {
      const prefix = Array.from(prefixes)[0];
      if (prefix.length >= 4 && /[/=]$/.test(prefix)) forms.push('a[href^=' + quoteAttr(prefix) + ']');
    }
    for (const link of links) forms.push(link.form);
    const tag = CSS.escape(element.localName);
    for (const form of forms.slice(0, MODULE_FORMS)) {
      const selector = tag + ':has(' + form + ')';
      if (LF.isSafeSelector(selector) && isUnique(selector, element)) return selector;
    }
    return '';
  };

  const contentAnchor = (element, options) => {
    if (element.localName === 'a' || element === document.body || element === document.documentElement) return '';
    if (dom.matchesSafe(element, MODULE)) return options.permalinkOnly || options.chain ? '' : moduleAnchor(element);
    const links = anchorLinks(element, options.permalinkOnly);
    if (!links.length) return '';
    const compounds = containerCompounds(element, options.plain);
    const selectors = [];
    for (const link of links) {
      let form = '';
      if (options.chain) {
        if (link.depth > 1 && link.depth <= CHAIN_DEPTH) form = '> ' + link.chain.map(part => part + ' > ').join('') + link.sel;
      } else if (!link.permalink) {
        selectors.push(...markedForms(element, link, compounds));
      } else if (link.depth === 1) {
        form = '> ' + link.sel;
      } else if (onlyInside(link.sel, element)) {
        const time = Array.from(link.node.children).some(child => child.localName === 'time');
        form = link.sel + (time ? ' > time' : '');
      }
      if (form) for (const compound of compounds) selectors.push(compound + ':has(' + form + ')');
    }
    return selectors.find(selector => LF.isSafeSelector(selector) && isUnique(selector, element)) || '';
  };

  const itemAnchored = (element, own, chain) => {
    let ancestor = element.parentElement;
    for (let depth = 0; ancestor && depth < ITEM_DEPTH; depth++) {
      if (ancestor === document.body || ancestor === document.documentElement) break;
      let anchor = contentAnchor(ancestor, { permalinkOnly: true, chain, plain: true });
      if (!anchor && !chain && dom.matchesSafe(ancestor, MODULE)) {
        const strong = candidatesFor(ancestor).find(item => item.tier <= TIER_ID && isUnique(item.sel, ancestor));
        anchor = strong ? strong.sel : moduleAnchor(ancestor);
      }
      if (anchor) {
        const combinator = depth === 0 ? ' > ' : ' ';
        for (const candidate of own) {
          const selector = anchor + combinator + candidate.sel;
          if (isUnique(selector, element)) return selector;
        }
      }
      ancestor = ancestor.parentElement;
    }
    return '';
  };

  const strongAnchor = element =>
    candidatesFor(element).find(item => item.tier <= TIER_ID && isUnique(item.sel, element)) || null;

  const nthPath = element => {
    const parts = [];
    let current = element;
    let anchored = false;
    while (current && current.nodeType === 1 && current !== document.documentElement) {
      if (current === document.body) {
        parts.unshift('body');
        anchored = true;
        break;
      }
      const anchor = current === element ? null : strongAnchor(current);
      if (anchor) {
        parts.unshift(anchor.sel);
        anchored = true;
        break;
      }
      const tag = CSS.escape(current.localName);
      const parent = current.parentElement;
      let part = tag;
      if (parent) {
        const same = Array.from(parent.children).filter(child => child.localName === current.localName);
        if (same.length > 1) part += ':nth-of-type(' + (same.indexOf(current) + 1) + ')';
      }
      parts.unshift(part);
      current = parent;
    }
    if (!anchored) parts.unshift('html', 'body');
    return parts.join(' > ');
  };

  const made = (sel, anchor) => ({ sel, unique: true, anchor, weak: anchor === 'id-weak' || anchor === 'position' });

  dom.selectorFor = element => {
    if (element === document.documentElement) return made('html', 'class');
    if (element === document.body) return made('body', 'class');
    const all = candidatesFor(element);
    const own = all.filter(item => item.tier <= TIER_SHAPE);
    for (const candidate of own) {
      if (candidate.tier <= TIER_HREF && isUnique(candidate.sel, element)) return made(candidate.sel, candidate.kind);
    }
    const permalinked = contentAnchor(element, { permalinkOnly: true, chain: false });
    if (permalinked) return made(permalinked, 'has-link');
    const parent = element.parentElement;
    const link = parent ? parent.closest('a[href]') : null;
    if (link) {
      let steps = 1;
      for (let node = parent; node && node !== link; node = node.parentElement) steps++;
      const anchor = steps <= 6 ? strongAnchor(link) : null;
      if (anchor) {
        const combinator = link === parent ? ' > ' : ' ';
        for (const candidate of own) {
          const selector = anchor.sel + combinator + candidate.sel;
          if (isUnique(selector, element)) return made(selector, anchor.kind);
        }
      }
    }
    for (const candidate of own) {
      if (candidate.tier > TIER_HREF && candidate.tier <= TIER_ID && isUnique(candidate.sel, element)) return made(candidate.sel, candidate.kind);
    }
    const linked = contentAnchor(element, { permalinkOnly: false, chain: false });
    if (linked) return made(linked, 'has-link');
    for (const candidate of own) {
      if (candidate.tier === TIER_SHAPE && isUnique(candidate.sel, element)) return made(candidate.sel, candidate.kind);
    }
    const inItem =
      itemAnchored(element, own, false) ||
      contentAnchor(element, { permalinkOnly: true, chain: true }) ||
      itemAnchored(element, own, true);
    if (inItem) return made(inItem, 'has-link');
    const bare = CSS.escape(element.localName);
    let budget = 400;
    let ancestor = parent;
    let depth = 0;
    while (ancestor && ancestor !== document.documentElement && ancestor !== document.body && depth < 6 && budget > 0) {
      const anchors = candidatesFor(ancestor).filter(item => item.tier <= TIER_SHAPE && (depth === 0 || item.sel !== CSS.escape(ancestor.localName)));
      const combinator = depth === 0 ? ' > ' : ' ';
      for (const anchor of anchors) {
        for (const candidate of own) {
          if (budget-- <= 0) break;
          const selector = anchor.sel + combinator + candidate.sel;
          if (isUnique(selector, element)) return made(selector, anchor.tier <= TIER_ID ? anchor.kind : candidate.sel === bare ? 'class' : candidate.kind);
        }
      }
      ancestor = ancestor.parentElement;
      depth++;
    }
    const weak = all.find(item => item.tier === TIER_WEAK);
    if (weak && isUnique(weak.sel, element)) return made(weak.sel, weak.kind);
    const path = nthPath(element);
    return { sel: path, unique: isUnique(path, element), anchor: 'position', weak: true };
  };

  dom.similarSelectorFor = element => {
    let best = null;
    for (const candidate of candidatesFor(element)) {
      if (candidate.kind === 'id' || candidate.kind === 'id-weak') continue;
      const count = dom.countMatches(candidate.sel);
      if (count < 2) continue;
      if (!best || count < best.count) best = { sel: candidate.sel, count };
    }
    return best ? best.sel : dom.selectorFor(element).sel;
  };

  const TEXT_SKIP = new Set(['script', 'style', 'noscript', 'template']);

  const shownText = element => {
    const walker = document.createTreeWalker(element, 4);
    let text = '';
    while (text.length < 600 && walker.nextNode()) {
      const holder = walker.currentNode.parentElement;
      if (holder && TEXT_SKIP.has(holder.localName)) continue;
      text += walker.currentNode.data;
    }
    return text;
  };

  const maskText = value => String(value || '').replace(/\s+/g, ' ').trim().replace(/\d+/g, '#').slice(0, 80);

  const identityFrame = element => {
    const attr = name => (element.getAttribute(name) || '').trim();
    const link = element.closest('a[href]');
    const landmark = element.closest(LANDMARK_ANY);
    const found = landmark ? LANDMARKS.find(entry => landmark.matches(entry[1])) : null;
    let testid = '';
    for (const name of TEST_ATTRS) {
      testid = attr(name);
      if (testid) break;
    }
    return {
      tag: element.localName.slice(0, 40),
      role: attr('role').slice(0, 40),
      href: link ? hrefPath(link).slice(0, 200) : '',
      name: '',
      text: '',
      testid: testid.slice(0, 80),
      landmark: found ? found[0] : ''
    };
  };

  const identityWords = (element, frame) => {
    const attr = name => (element.getAttribute(name) || '').trim();
    const inner = element.querySelector('[data-label]');
    frame.text = maskText(shownText(element));
    frame.name = maskText(attr('aria-label') || attr('data-label') || (inner ? inner.getAttribute('data-label') : '')) || frame.text;
    return frame;
  };

  const identityNow = element => identityWords(element, identityFrame(element));

  const HEADING = 'h1,h2,h3,h4,h5,h6,[role="heading"]';
  const LINK_SET = 5;
  const LINK_SCAN = 200;

  const headingOf = element => {
    const heading = element.querySelector(HEADING);
    return heading ? maskText(shownText(heading)) : '';
  };

  const linkPrefix = link => {
    const path = hrefPath(link);
    if (!path || /^(javascript|mailto|tel|data|blob):/i.test(path)) return '';
    let url = null;
    try {
      url = new URL(path, document.baseURI);
    } catch {
      return '';
    }
    const segment = url.pathname.split('/').find(Boolean) || '';
    const host = url.origin === location.origin ? '' : url.host;
    if (!segment && !host) return '';
    return (host + '/' + segment.replace(/\d+/g, '#')).slice(0, 80);
  };

  const linkPrefixes = (element, limit) => {
    const out = [];
    const links = element.getElementsByTagName('a');
    for (let index = 0; index < links.length && index < LINK_SCAN && out.length < limit; index++) {
      const prefix = linkPrefix(links[index]);
      if (prefix && !out.includes(prefix)) out.push(prefix);
    }
    return out;
  };

  dom.identityOf = element => {
    const idn = identityNow(element);
    const heading = headingOf(element);
    if (heading) idn.heading = heading;
    const links = linkPrefixes(element, LINK_SET);
    if (links.length) idn.links = links;
    return idn;
  };

  const IDENTITY_WEIGHTS = [['href', 1.5], ['name', 1.5], ['text', 1.5], ['testid', 1.5], ['tag', 1.5], ['role', 0.5], ['landmark', 0.5]];
  const GROUP_PARTS = 'a[href],button,input,select,textarea,[role="button"],[role="link"],[role="menuitem"],[role="tab"]';
  const MATCH_LIMIT = 50;
  const SEARCH_BUDGET_MS = 15;

  dom.IDENTITY_PASS = 0.75;
  dom.IDENTITY_ATTRIBUTES = ['id', 'class', 'href', 'role', 'aria-label', 'data-label'].concat(TEST_ATTRS);

  const WORDS = new Set(['name', 'text']);
  const LETTER = /\p{L}/u;

  const extendsWords = (long, short) => short.length >= 3 && long.startsWith(short) && !LETTER.test(long.slice(short.length, short.length + 1));

  const sameWords = (a, b) => a === b || extendsWords(a, b) || extendsWords(b, a);

  const identityScore = (now, idn, isGroup) => {
    let total = 0;
    let got = 0;
    let group = null;
    for (const [field, weight] of IDENTITY_WEIGHTS) {
      const want = idn[field];
      if (!want) continue;
      const same = WORDS.has(field) ? sameWords(want, now[field]) : want === now[field];
      if (!same && isGroup && (field === 'text' || (field === 'name' && idn.name === idn.text))) {
        if (group === null) group = isGroup();
        if (group) continue;
      }
      total += weight;
      if (same) got += weight;
    }
    return total ? got / total : 0;
  };

  const maskedIdentity = idn => Object.assign({}, idn, { name: maskText(idn.name), text: maskText(idn.text) });

  dom.identityScore = (element, idn, strict) => {
    if (!element || !idn) return 0;
    return identityScore(identityNow(element), maskedIdentity(idn), strict ? null : () => element.querySelector(GROUP_PARTS) !== null);
  };

  const TEXT_ANCHORS = ['id-weak', 'position'];
  const EVIDENCE = ['href', 'testid', 'name', 'text'];

  dom.hasEvidence = idn => EVIDENCE.some(field => Boolean(idn[field]));

  const conflicts = (now, idn) => {
    if (now.tag !== idn.tag) return true;
    if (idn.href && now.href && idn.href !== now.href) return true;
    if (idn.testid && now.testid && idn.testid !== now.testid) return true;
    const label = idn.name !== idn.text ? idn.name : '';
    return Boolean(label) && Boolean(now.name) && now.name !== now.text && !sameWords(label, now.name);
  };

  const groupDiffers = (element, idn) => {
    const heading = idn.heading ? headingOf(element) : '';
    if (heading) return !sameWords(heading, idn.heading);
    if (!Array.isArray(idn.links) || !idn.links.length) return false;
    const links = linkPrefixes(element, Infinity);
    return links.length > 0 && !links.some(prefix => idn.links.includes(prefix));
  };

  const isOwnItem = (element, rule, idn, single) => {
    const now = identityNow(element);
    if (rule.row === true && !dom.hasEvidence(now)) return now.tag === idn.tag;
    const textOnly = TEXT_ANCHORS.includes(rule.anchor);
    const firm = !textOnly && (rule.anchor !== 'class' || (single && now.tag === idn.tag && now.landmark === idn.landmark));
    if (firm) return !conflicts(now, idn);
    let group = null;
    const isGroup = () => {
      if (group === null) group = element.querySelector(GROUP_PARTS) !== null;
      return group;
    };
    if (identityScore(now, idn, isGroup) < dom.IDENTITY_PASS) return false;
    return !(textOnly && isGroup() && groupDiffers(element, idn));
  };

  const isOpen = element => {
    if (document.readyState !== 'loading') return false;
    let last = document.documentElement;
    while (last && last.lastChild) last = last.lastChild;
    return Boolean(last) && element.contains(last);
  };

  dom.ruleVerdict = rule => {
    const matches = dom.qsa(rule.sel);
    if (!matches.length) return 'none';
    const idn = maskedIdentity(rule.idn);
    let open = false;
    for (const element of matches.slice(0, MATCH_LIMIT)) {
      if (isOwnItem(element, rule, idn, matches.length === 1)) continue;
      if (!isOpen(element)) return 'wrong';
      open = true;
    }
    return open ? 'open' : 'ok';
  };

  dom.findByIdentity = wanted => {
    const found = new Map();
    const end = root.performance.now() + SEARCH_BUDGET_MS;
    const tally = new Map(wanted.map(item => [item.id, { idn: maskedIdentity(item.idn), hits: [] }]));
    const scan = (elements, entries) => {
      for (const element of elements) {
        if (root.performance.now() > end) return false;
        const frame = identityFrame(element);
        let now = null;
        let heading = null;
        for (const entry of entries) {
          if (entry.hits.length >= 2) continue;
          frame.name = entry.idn.name;
          frame.text = entry.idn.text;
          if (identityScore(frame, entry.idn, null) < dom.IDENTITY_PASS) continue;
          if (entry.idn.heading) {
            if (heading === null) heading = headingOf(element);
            if (heading && sameWords(heading, entry.idn.heading)) entry.hits.push(element);
            continue;
          }
          if (!now) now = identityWords(element, Object.assign({}, frame));
          if (identityScore(now, entry.idn, null) >= dom.IDENTITY_PASS) entry.hits.push(element);
        }
      }
      return true;
    };
    const byTag = new Map();
    for (const entry of tally.values()) {
      const tag = entry.idn.tag;
      byTag.set(tag, (byTag.get(tag) || []).concat(entry));
    }
    for (const [tag, entries] of byTag) {
      if (!scan(document.getElementsByTagName(tag), entries)) return null;
    }
    const linked = Array.from(tally.values()).filter(entry => !entry.hits.length && entry.idn.href && entry.idn.tag !== 'a');
    if (linked.length) {
      const paths = new Set(linked.map(entry => entry.idn.href));
      const links = dom.qsa('a[href]').filter(link => paths.has(hrefPath(link)));
      if (!scan(links, linked)) return null;
    }
    for (const [id, entry] of tally) found.set(id, entry.hits.length === 1 ? entry.hits[0] : null);
    return found;
  };

  const LAYER_SKIP = new Set(['script', 'style', 'link', 'meta', 'noscript', 'template', 'base', 'head', 'title', 'br', 'wbr', 'livefly-root']);
  const HINT_ATTRS = ['data-testid', 'data-test-id', 'data-test', 'data-qa', 'data-cy', 'aria-label', 'role', 'name', 'alt', 'title', 'placeholder'];

  dom.cssName = element => {
    let name = element.localName;
    if (element.id) name += '#' + element.id;
    const raw = element.getAttribute('class');
    if (raw) {
      for (const token of raw.split(/\s+/)) {
        if (token) name += '.' + token;
      }
    }
    return name;
  };

  dom.hintFor = element => {
    for (const attr of HINT_ATTRS) {
      const value = (element.getAttribute(attr) || '').trim();
      if (value) return value.replace(/\s+/g, ' ').slice(0, 40);
    }
    let text = '';
    for (const node of element.childNodes) {
      if (node.nodeType !== 3) continue;
      text += node.data;
      if (text.length > 80) break;
    }
    text = text.trim().replace(/\s+/g, ' ');
    return text ? '“' + text.slice(0, 28) + '”' : '';
  };

  dom.layerChildren = element => Array.from(element.children).filter(child => !LAYER_SKIP.has(child.localName));

  dom.isLayer = element => Boolean(element) && element.nodeType === 1 && !LAYER_SKIP.has(element.localName);

  dom.isShown = element => {
    if (!element || !element.isConnected) return false;
    if (typeof element.checkVisibility === 'function') {
      const ok = element.checkVisibility({
        checkOpacity: true,
        checkVisibilityCSS: true,
        opacityProperty: true,
        visibilityProperty: true
      });
      if (!ok) return false;
    }
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };

  const CLICKABLE =
    'button, a[href], [role="button"], [role="link"], input[type="button"], input[type="submit"], summary, [onclick], label[for]';

  dom.closestClickable = element => {
    let current = element;
    for (let depth = 0; current && current.nodeType === 1 && depth < 6; depth++) {
      if (current.matches(CLICKABLE)) return current;
      current = current.parentElement;
    }
    let top = element;
    for (let depth = 0; depth < 6; depth++) {
      if (getComputedStyle(top).cursor !== 'pointer') break;
      const parent = top.parentElement;
      if (!parent || parent === document.body || getComputedStyle(parent).cursor !== 'pointer') break;
      top = parent;
    }
    return top;
  };

  dom.topSvg = element => {
    let current = element;
    while (current && current.ownerSVGElement) current = current.ownerSVGElement;
    return current || element;
  };

  dom.ancestorScale = element => {
    let parent = element.parentElement;
    while (parent && !(parent.offsetWidth > 0 && parent.offsetHeight > 0)) parent = parent.parentElement;
    if (!parent) return { x: 1, y: 1 };
    const rect = parent.getBoundingClientRect();
    const clamp = value => (Number.isFinite(value) && value > 0.05 && value < 20 ? value : 1);
    return { x: clamp(rect.width / parent.offsetWidth), y: clamp(rect.height / parent.offsetHeight) };
  };

  dom.toHex = color => {
    const match = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/i.exec(color || '');
    if (!match) return '#000000';
    return (
      '#' +
      [match[1], match[2], match[3]]
        .map(part => Math.max(0, Math.min(255, Math.round(Number(part)))).toString(16).padStart(2, '0'))
        .join('')
    );
  };

  dom.isTransparent = color => !color || color === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(color);

  dom.activate = element => {
    const rect = element.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const anchor = element.closest('a[href]');
    const guard = event => {
      if (anchor && (event.target === element || element.contains(event.target))) {
        let sameDocument = false;
        try {
          const target = new URL(anchor.href, location.href);
          sameDocument = target.origin + target.pathname + target.search === location.origin + location.pathname + location.search;
        } catch {
          sameDocument = false;
        }
        if (!sameDocument) event.preventDefault();
      }
    };
    root.addEventListener('click', guard, true);
    const init = { bubbles: true, cancelable: true, composed: true, view: root, button: 0, clientX: x, clientY: y };
    try {
      element.dispatchEvent(new PointerEvent('pointerdown', { ...init, pointerType: 'mouse', isPrimary: true }));
      element.dispatchEvent(new MouseEvent('mousedown', init));
      element.dispatchEvent(new PointerEvent('pointerup', { ...init, pointerType: 'mouse', isPrimary: true }));
      element.dispatchEvent(new MouseEvent('mouseup', init));
      element.click();
    } finally {
      root.setTimeout(() => root.removeEventListener('click', guard, true), 50);
    }
  };

  const DIALOG_LIKE = '[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open]';

  dom.overlayCandidates = () => {
    const out = [];
    if (!document.body) return out;
    const viewportArea = Math.max(1, root.innerWidth * root.innerHeight);
    const nodes = document.body.querySelectorAll('*');
    for (const element of nodes) {
      if (out.length >= 60) break;
      const rect = element.getBoundingClientRect();
      if (rect.width < 60 || rect.height < 30) continue;
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden' || Number.parseFloat(style.opacity) < 0.05) continue;
      const position = style.position;
      const dialogLike = element.matches(DIALOG_LIKE);
      const floating =
        position === 'fixed' ||
        position === 'sticky' ||
        (position === 'absolute' && Number.parseInt(style.zIndex, 10) >= 10);
      if (!floating && !dialogLike) continue;
      const coverage = (rect.width * rect.height) / viewportArea;
      if (coverage < 0.04 && !dialogLike) continue;
      out.push(element);
    }
    return out;
  };

  const ROW_MARK = 'div[data-testid="cellInnerDiv"],[data-index]';
  const ROW_SIBLINGS = 3;
  const ROW_LIMIT = 2000;

  const rowOffset = element => {
    const style = getComputedStyle(element);
    const match = /^matrix\(([^)]+)\)$/.exec(style.transform);
    if (match) {
      const [a, b, c, d, x, y] = match[1].split(',').map(Number);
      return a === 1 && b === 0 && c === 0 && d === 1 && x === 0 ? 't' + y : '';
    }
    if (style.transform !== 'none' || style.position !== 'absolute') return '';
    const top = Number.parseFloat(style.top);
    return Number.isFinite(top) ? 'p' + top : '';
  };

  dom.isListRow = element => {
    const parent = element && element.parentElement;
    if (!parent || element === document.body) return false;
    if (dom.matchesSafe(element, ROW_MARK)) return true;
    const rows = Array.from(parent.children).filter(node => node.localName === element.localName);
    if (rows.length < ROW_SIBLINGS || rows.length > ROW_LIMIT) return false;
    const offsets = rows.map(rowOffset);
    if (!offsets.every(offset => offset && offset[0] === offsets[0][0])) return false;
    return new Set(offsets).size >= Math.max(ROW_SIBLINGS, Math.ceil(rows.length / 2));
  };

  const FILL_SLACK = 2;

  const fills = (inner, outer) =>
    Math.abs(inner.left - outer.left) <= FILL_SLACK &&
    Math.abs(inner.top - outer.top) <= FILL_SLACK &&
    Math.abs(inner.right - outer.right) <= FILL_SLACK &&
    Math.abs(inner.bottom - outer.bottom) <= FILL_SLACK;

  const hasBox = element => {
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0;
  };

  dom.filledRow = element => {
    if (!element || !element.parentElement || dom.isListRow(element)) return null;
    const box = element.getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0)) return null;
    let node = element;
    for (let parent = node.parentElement; parent && parent !== document.body && parent !== document.documentElement; parent = node.parentElement) {
      if (!fills(box, parent.getBoundingClientRect())) return null;
      if (Array.from(parent.children).some(child => child !== node && hasBox(child))) return null;
      if (dom.isListRow(parent)) return parent;
      node = parent;
    }
    return null;
  };

  dom.nearestDialog = element => {
    const dialog = element.closest(DIALOG_LIKE);
    if (dialog) return dialog;
    let current = element.parentElement;
    for (let depth = 0; current && current !== document.body && depth < 12; depth++) {
      const style = getComputedStyle(current);
      if (style.position === 'fixed' || style.position === 'sticky') return current;
      current = current.parentElement;
    }
    return null;
  };

  const CUT = /^(hidden|clip)$/;
  const PAN = /auto|manipulation|pan-y/;
  const LOCK_PROPS = ['overflow', 'overflow-x', 'overflow-y', 'position', 'height', 'touch-action', 'scrollbar-width'];

  const isTall = element => element.scrollHeight - element.clientHeight > 1;
  const isWide = element => element.scrollWidth - element.clientWidth > 1;
  const liftOf = value => Math.max(0, -Number.parseFloat(value) || 0);

  const isPinned = (element, style) =>
    style.position === 'fixed' &&
    (element.getBoundingClientRect().height - root.innerHeight > 1 || (CUT.test(style.overflowY) && isTall(element)));

  const hidesBar = element => {
    const style = getComputedStyle(element, '::-webkit-scrollbar');
    return style.display === 'none' || style.width === '0px';
  };

  dom.scrollLock = keepX => {
    const html = document.documentElement;
    const body = document.body;
    const lock = { kinds: [], top: 0, left: 0, steadyX: false };
    if (!html || !body || body.localName !== 'body') return lock;
    const view = document.scrollingElement || html;
    const hs = getComputedStyle(html);
    const bs = getComputedStyle(body);
    const kinds = lock.kinds;
    if (isPinned(html, hs)) {
      kinds.push('htmlFixed');
      lock.top = liftOf(hs.top);
      lock.left = liftOf(hs.left);
    }
    if (isPinned(body, bs)) {
      kinds.push('bodyFixed');
      lock.top = lock.top || liftOf(bs.top);
      lock.left = lock.left || liftOf(bs.left);
    }
    const fromBody = hs.overflowX === 'visible' && hs.overflowY === 'visible';
    const source = fromBody ? bs : hs;
    const clipped = !fromBody && CUT.test(bs.overflowY) && isTall(body);
    const locked = CUT.test(source.overflowY) && (isTall(view) || clipped);
    if (clipped) kinds.push('bodyClip');
    if (locked) {
      kinds.push(fromBody ? 'bodyY' : 'htmlY');
      const wide = isWide(view) || (clipped && CUT.test(bs.overflowX) && isWide(body));
      if (wide && !keepX && CUT.test(source.overflowX)) kinds.push(fromBody ? 'bodyX' : 'htmlX');
    }
    lock.steadyX = !locked && !clipped && CUT.test(source.overflowX);
    if (isTall(view) || isWide(view)) {
      if (hs.scrollbarWidth === 'none') kinds.push('barNone');
      else if (hs.scrollbarWidth === 'auto' && hs.scrollbarColor === 'auto' && (hidesBar(body) || hidesBar(html))) kinds.push('barStyled');
    }
    if (isTall(view) || kinds.length) {
      if (!PAN.test(hs.touchAction)) kinds.push('htmlTouch');
      if (!PAN.test(bs.touchAction)) kinds.push('bodyTouch');
    }
    return lock;
  };

  const FLOW = /^(auto|scroll)$/;
  const NO_PAN = /^(none|pinch-zoom)$/;
  const GESTURE_SURFACES =
    'canvas,video,iframe,embed,object,.gm-style,.leaflet-container,.mapboxgl-map,.maplibregl-map,.ol-viewport,.esri-view,.cesium-widget,.MicrosoftMap,.mk-map-view';

  const roomOn = (delta, at, size, reversed) => {
    if (size <= 1) return false;
    const low = reversed || at < 0 ? -size : 0;
    return delta > 0 ? at < low + size - 1 : at > low + 1;
  };

  const hasRoom = (element, style, dx, dy) =>
    (dx !== 0 && roomOn(dx, element.scrollLeft, element.scrollWidth - element.clientWidth, style.direction === 'rtl')) ||
    (dy !== 0 && roomOn(dy, element.scrollTop, element.scrollHeight - element.clientHeight, false));

  dom.pageTakesScroll = (path, dx, dy) => {
    const html = document.documentElement;
    const body = document.body;
    const view = document.scrollingElement;
    if (!html || !view) return false;
    const hs = getComputedStyle(html);
    const bs = body ? getComputedStyle(body) : hs;
    const spread = Boolean(body) && hs.overflowX === 'visible' && hs.overflowY === 'visible';
    const source = spread ? bs : hs;
    if (!hasRoom(view, bs, CUT.test(source.overflowX) ? 0 : dx, CUT.test(source.overflowY) ? 0 : dy)) return false;
    for (const node of path) {
      if (!node || node.nodeType !== 1 || node === html || node === view || (spread && node === body)) continue;
      if (node.matches(GESTURE_SURFACES)) return false;
      const style = getComputedStyle(node);
      if (NO_PAN.test(style.touchAction)) return false;
      if (hasRoom(node, style, FLOW.test(style.overflowX) ? dx : 0, FLOW.test(style.overflowY) ? dy : 0)) return false;
    }
    return true;
  };

  dom.rootSignature = () =>
    [document.documentElement, document.body]
      .map(element => {
        if (!element) return '';
        const attributes = Array.from(element.attributes, attribute =>
          attribute.name === 'style' || (attribute.name === 'class' && !element.classList.length) ? '' : attribute.name + '=' + attribute.value
        );
        const style = element.style;
        const inline = style ? LOCK_PROPS.map(prop => style.getPropertyValue(prop) + style.getPropertyPriority(prop)) : [];
        return attributes.sort().join(' ') + '|' + inline.join(';');
      })
      .join('\n');
})(globalThis);
