(function (root) {
  const LF = root.LF || (root.LF = {});

  LF.SETTINGS_KEY = 'lf:settings';
  LF.LAYOUT_KEY = 'lf:layout';
  LF.SITE_PREFIX = 'site:';
  LF.MAX_RULES = 500;
  LF.MAX_POPUPS = 50;
  LF.MAX_NAMES = 1000;
  LF.MAX_CSS = 500000;
  LF.BOOST_ID = 'lf-boost';
  LF.BUILD = '1.4.2';
  LF.YT_HOST = 'youtube.com';
  LF.MAX_YT_VIDEOS = 5000;
  LF.MAX_YT_CHANNELS = 2000;
  LF.MAX_YT_LISTS = 2000;
  LF.YT_VIDEO = /^[A-Za-z0-9_-]{11}$/;
  LF.YT_CHANNEL = /^UC[A-Za-z0-9_-]{22}$/;
  LF.YT_MIX = /^RD[A-Za-z0-9_-]{1,62}$/;
  LF.YT_LIST = /^(?!RD)[A-Za-z0-9_-]{2,64}$/;
  LF.YT_PLAYLIST = /^(?:PL|UU|UL|FL|LL|WL|OLAK5uy_)/;
  LF.ytListName = id => (LF.YT_CHANNEL.test(id) ? 'Channel tile' : LF.YT_PLAYLIST.test(id) ? 'Playlist' : 'Item');

  LF.siteKey = hostname => String(hostname || '').toLowerCase().replace(/^www\./, '');
  LF.storageKey = host => LF.SITE_PREFIX + host;
  LF.uid = prefix => (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  LF.emptySite = () => ({
    v: 1,
    enabled: true,
    popupsEnabled: true,
    forceImportant: true,
    rules: [],
    css: '',
    cssC: '',
    cssSrc: '',
    popups: [],
    names: [],
    yt: { videos: [], channels: [], lists: [] },
    rev: '',
    updated: 0
  });

  LF.splitTopLevel = (text, separator) => {
    const parts = [];
    let depth = 0;
    let quote = '';
    let start = 0;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '\\') i++;
      else if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
      else if (c === separator && depth === 0) {
        parts.push(text.slice(start, i));
        start = i + 1;
      }
    }
    parts.push(text.slice(start));
    return parts;
  };

  LF.isBalanced = text => {
    const stack = [];
    const pairs = { ')': '(', ']': '[' };
    let quote = '';
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '\\') i++;
      else if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '(' || c === '[') stack.push(c);
      else if (c === ')' || c === ']') {
        if (stack.pop() !== pairs[c]) return false;
      }
    }
    return !quote && stack.length === 0;
  };

  LF.cleanValue = value => {
    let text = typeof value === 'string' ? value : String(value == null ? '' : value);
    text = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
    text = text.replace(/\s*!important\s*$/i, '').trim();
    return text;
  };

  LF.isSafeValue = value =>
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 2000 &&
    !/[{}]|\/\*|\*\/|@import/i.test(value) &&
    LF.isBalanced(value) &&
    LF.splitTopLevel(value, ';').length === 1;

  LF.isSafeProp = prop =>
    typeof prop === 'string' &&
    prop.length <= 80 &&
    /^(--[A-Za-z0-9_-]+|[a-z][a-z0-9-]*)$/i.test(prop);

  const CSS_SPACE = /[ \t\n\r\f]/;
  const CSS_NEWLINE = /[\n\r\f]/;
  const CSS_HEX = /^[0-9a-fA-F]{1,6}/;
  const FUNCTION_NAME = /:([A-Za-z-]+)$/;

  const readSelector = selector => {
    const source = String(selector || '');
    let text = '';
    let safe = true;
    let quote = '';
    let gap = false;
    let lead = '';
    for (let i = 0; i < source.length; i++) {
      const c = source[i];
      if (quote) {
        text += c;
        if (c === '\\') text += source[++i] || '';
        else if (CSS_NEWLINE.test(c)) safe = false;
        else if (c === quote) quote = '';
        continue;
      }
      if (CSS_SPACE.test(c)) {
        gap = true;
        continue;
      }
      text += lead + (gap && text ? ' ' : '');
      lead = '';
      gap = false;
      if (c === '\\') {
        const hex = CSS_HEX.exec(source.slice(i + 1, i + 7));
        const next = source[i + 1];
        if (next === undefined || CSS_NEWLINE.test(next)) safe = false;
        text += c + (hex ? hex[0] : next || '');
        i += hex ? hex[0].length : 1;
        if (hex && CSS_SPACE.test(source[i + 1] || '')) {
          lead = ' ';
          i++;
        }
        continue;
      }
      if (c === '"' || c === "'") quote = c;
      else if ('{};@<'.includes(c) || (c === '/' && source[i + 1] === '*') || (c === '*' && source[i + 1] === '/')) safe = false;
      else if (c === '(') {
        const name = FUNCTION_NAME.exec(text);
        if (!name || name[1].toLowerCase() === 'url') safe = false;
      }
      text += c;
    }
    return { text, safe: safe && !quote };
  };

  LF.normalizeSelector = selector => readSelector(selector).text;

  LF.isSafeSelector = selector => {
    if (typeof selector !== 'string') return false;
    const { text, safe } = readSelector(selector);
    if (!safe || !text || text.length > 2000) return false;
    if (!LF.isBalanced(text)) return false;
    return LF.splitTopLevel(text, ',').every(part => part.trim().length > 0);
  };

  const ROOT_SELECTORS = new Set([
    'html', 'body', ':root', '*', 'html body', 'html > body', 'html>body', ':root > body', ':root body', 'html *', 'body *'
  ]);

  LF.isRootSelector = selector => ROOT_SELECTORS.has(LF.normalizeSelector(selector).toLowerCase());

  const ROOT_UNSAFE = {
    display: v => /^none$/i.test(v),
    visibility: v => /^(hidden|collapse)$/i.test(v),
    opacity: v => Number.parseFloat(v) <= 0.05,
    'pointer-events': v => /^none$/i.test(v),
    overflow: v => /hidden|clip/i.test(v),
    'overflow-x': v => /hidden|clip/i.test(v),
    'overflow-y': v => /hidden|clip/i.test(v),
    width: v => Number.parseFloat(v) === 0,
    height: v => Number.parseFloat(v) === 0
  };

  const declarationsFor = (declarations, rootish) => {
    const out = [];
    for (const [prop, raw] of Object.entries(declarations || {})) {
      if (!LF.isSafeProp(prop)) continue;
      const value = LF.cleanValue(raw);
      if (!LF.isSafeValue(value)) continue;
      if (rootish && ROOT_UNSAFE[prop] && ROOT_UNSAFE[prop](value)) continue;
      out.push(prop + ':' + value + ' !important');
    }
    return out.join(';');
  };

  const NO_BOOST = /::|:(before|after|first-line|first-letter|selection|placeholder|marker|backdrop)\b/i;

  const boostSelector = selector =>
    NO_BOOST.test(selector) ? selector : ':is(' + selector + '):not(#' + LF.BOOST_ID + '):not(#' + LF.BOOST_ID + ')';

  const subjectCompound = selector => {
    let depth = 0;
    let quote = '';
    let start = 0;
    for (let i = 0; i < selector.length; i++) {
      const c = selector[i];
      if (quote) {
        if (c === '\\') i++;
        else if (c === quote) quote = '';
        continue;
      }
      if (c === '\\') i++;
      else if (c === '"' || c === "'") quote = c;
      else if (c === '(' || c === '[') depth++;
      else if (c === ')' || c === ']') depth = Math.max(0, depth - 1);
      else if (depth === 0 && /[\s>+~]/.test(c)) start = i + 1;
    }
    return selector.slice(start);
  };

  const withoutGroups = compound => {
    let out = '';
    let depth = 0;
    let quote = '';
    for (let i = 0; i < compound.length; i++) {
      const c = compound[i];
      if (quote) {
        if (c === '\\') i++;
        else if (c === quote) quote = '';
        else if (depth === 0) out += c === '[' || c === ']' ? ' ' : c;
        continue;
      }
      if (c === '\\') i++;
      else if (c === '"' || c === "'") quote = c;
      else if (c === '(') depth++;
      else if (c === ')') depth = Math.max(0, depth - 1);
      else if (depth === 0) out += c;
    }
    return out;
  };

  const ROW_ATTR = /\[data-testid=(["']?)cellInnerDiv\1\]|\[data-index[\]=~|^$*]/;
  const ROW_PERMALINK = /^li:has\(> ?\[data-href[\^$*]?="[^"]*\/status\/\d+[^"]*"\]\)$/;

  LF.isRowSelector = selector => {
    const compound = subjectCompound(LF.normalizeSelector(selector));
    if (!compound || NO_BOOST.test(compound)) return false;
    return ROW_ATTR.test(withoutGroups(compound)) || ROW_PERMALINK.test(compound);
  };

  const ROW_BODY = ['height:1px', 'min-height:1px', 'max-height:1px', 'overflow:hidden', 'padding:0', 'margin:0', 'border:0', 'visibility:hidden']
    .map(part => part + ' !important')
    .join(';');

  const compileRules = (rules, path, boost) => {
    const out = [];
    for (const rule of rules || []) {
      if (!rule || rule.on === false) continue;
      if (rule.page && rule.page !== path) continue;
      if (!LF.isSafeSelector(rule.sel)) continue;
      const selectors = LF.splitTopLevel(LF.normalizeSelector(rule.sel), ',').map(s => s.trimStart());
      const rootish = selectors.some(LF.isRootSelector);
      const body = declarationsFor(rule.d, rootish);
      if (!body) continue;
      const hidden = !rootish && /^none$/i.test(LF.cleanValue(rule.d.display));
      const rest = hidden ? declarationsFor(Object.fromEntries(Object.entries(rule.d).filter(([prop]) => prop !== 'display')), false) : '';
      for (const selector of selectors) {
        const target = boost ? boostSelector(selector) : selector;
        if (hidden && !NO_BOOST.test(selector) && (rule.row === true || LF.isRowSelector(selector))) {
          out.push(target + '{' + (rest ? rest + ';' : '') + ROW_BODY + '}');
          out.push(target + ' > *,' + target + '::before,' + target + '::after{display:none !important}');
        } else {
          out.push(target + '{' + body + '}');
        }
      }
    }
    return out.join('\n');
  };

  const GENERIC_HOST = /(^|[-_])(root|app|outer|portal|container|wrapper|layer|host|main|page|body|content|__next)([-_]|$)/i;

  const wordlike = token => {
    const parts = token.split(/[-_]+/).filter(Boolean).flatMap(part => part.split(/(?<=[a-z])(?=[A-Z])/));
    return (
      parts.length > 0 &&
      parts.every(part => /^[A-Za-z][a-z]{1,}$/.test(part) || /^\d{1,3}$/.test(part)) &&
      parts.some(part => /^[A-Za-z][a-z]{2,}$/.test(part))
    );
  };

  LF.isRiskyHide = selector => {
    const text = LF.normalizeSelector(selector);
    if (/:has\(/.test(text) || /\[[^\]]+\]/.test(text)) return false;
    const names = token => Array.from(text.matchAll(new RegExp('\\' + token + '((?:\\\\.|[\\w-])+)', 'g')), match => match[1]);
    const ids = names('#');
    const classes = names('.');
    if (!ids.length && !classes.length) return true;
    return ids.concat(classes).some(name => GENERIC_HOST.test(name) || !wordlike(name));
  };

  LF.normalizeHide = list =>
    Array.isArray(list)
      ? list
          .filter(selector => LF.isSafeSelector(selector))
          .map(LF.normalizeSelector)
          .filter(selector => !LF.isRootSelector(selector) && !LF.isRiskyHide(selector))
          .slice(0, 5)
      : [];

  const compilePopupHides = popups => {
    const out = [];
    for (const popup of popups || []) {
      if (!popup || popup.on === false) continue;
      for (const selector of LF.normalizeHide(popup.hide)) {
        out.push(selector + '{display:none !important}');
      }
    }
    return out.join('\n');
  };

  LF.compile = (site, context) => {
    const sheets = [];
    if (!site) return sheets;
    const ctx = context || {};
    const top = ctx.top !== false;
    const path = ctx.path || '';
    const boost = Boolean(ctx.boost);
    if (site.enabled !== false && top) {
      const layers = compileRules(site.rules, path, boost);
      if (layers) sheets.push(layers);
      const custom = site.forceImportant === false ? site.css : site.cssC;
      if (typeof custom === 'string' && custom.trim()) sheets.push(custom);
    }
    if (site.popupsEnabled !== false) {
      const hides = compilePopupHides(site.popups);
      if (hides) sheets.push(hides);
    }
    return sheets;
  };

  const SCROLL_BAR = 'scrollbar-color:#8b8b8b #fafafa !important;scrollbar-color:light-dark(#8b8b8b,#9f9f9f) light-dark(#fafafa,#2c2c2c) !important';

  const SCROLL_FIXES = {
    htmlY: 'html{overflow-y:auto !important}',
    htmlX: 'html{overflow-x:auto !important}',
    bodyY: 'body{overflow-y:auto !important}',
    bodyX: 'body{overflow-x:auto !important}',
    bodyClip: 'body{overflow:visible !important}',
    htmlFixed: 'html{position:static !important}',
    bodyFixed: 'body{position:static !important}',
    barNone: 'html{scrollbar-width:auto !important}',
    barStyled: 'html{' + SCROLL_BAR + '}',
    htmlTouch: 'html{touch-action:auto !important}',
    bodyTouch: 'body{touch-action:auto !important}'
  };

  LF.scrollCss = kinds => {
    const wanted = new Set(kinds || []);
    if (wanted.has('bodyClip')) {
      wanted.delete('bodyY');
      wanted.delete('bodyX');
    }
    return Object.keys(SCROLL_FIXES).filter(kind => wanted.has(kind)).map(kind => SCROLL_FIXES[kind]).join('\n');
  };

  LF.scrollMode = site => (site && (site.scroll === 'wheel' || site.scroll === 'off') ? site.scroll : 'bar');

  const RULE_ANCHORS = ['testid', 'href', 'has-link', 'data-label', 'aria-label', 'has-label', 'id', 'class', 'id-weak', 'position'];
  const WEAK_ANCHORS = ['class', 'id-weak', 'position'];
  const RULE_UPDATE_FIELDS = ['sel', 'anchor', 'idn', 'history', 'v'];
  const RULE_FIELDS = ['id', 'name', 'sel', 'on', 'locked', 'page', 'd', 'created', 'idn', 'anchor', 'v', 'row', 'history'];
  LF.MAX_HISTORY = 5;
  LF.STATUS_TEXT = { repaired: 'found again and fixed', stopped: 'hits a different item now', absent: 'not on this page' };
  LF.DEAD_TEXT = 'does not work any more';

  LF.isWeakAnchor = anchor => WEAK_ANCHORS.includes(anchor);

  LF.isGuarded = rule => Boolean(rule && rule.on !== false && rule.idn && rule.anchor && Object.keys(rule.d || {}).length > 0);

  LF.statusLine = counts =>
    Object.keys(LF.STATUS_TEXT)
      .filter(status => counts && counts[status] > 0)
      .map(status => counts[status] + ' ' + LF.STATUS_TEXT[status])
      .join(' · ');
  const RULE_LANDMARKS = ['navlike', 'aside', 'main', 'header', 'footer'];
  const IDENTITY_LIMITS = { tag: 40, role: 40, href: 200, name: 80, text: 80, testid: 80 };

  const IDENTITY_HEADING = 80;
  const IDENTITY_LINKS = 5;

  const identityText = (value, limit) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, limit) : '');

  const normalizeIdentity = raw => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const idn = {};
    for (const [key, limit] of Object.entries(IDENTITY_LIMITS)) idn[key] = identityText(raw[key], limit);
    if (!idn.tag) return null;
    idn.landmark = RULE_LANDMARKS.includes(raw.landmark) ? raw.landmark : '';
    const heading = identityText(raw.heading, IDENTITY_HEADING);
    if (heading) idn.heading = heading;
    if (Array.isArray(raw.links)) {
      const links = raw.links
        .map(link => identityText(link, IDENTITY_HEADING))
        .filter((link, index, all) => link && all.indexOf(link) === index)
        .slice(0, IDENTITY_LINKS);
      if (links.length) idn.links = links;
    }
    return idn;
  };

  const normalizeRule = raw => {
    if (!raw || typeof raw !== 'object') return null;
    if (!LF.isSafeSelector(raw.sel)) return null;
    const declarations = {};
    if (raw.d && typeof raw.d === 'object') {
      for (const [prop, value] of Object.entries(raw.d)) {
        const clean = LF.cleanValue(value);
        if (LF.isSafeProp(prop) && LF.isSafeValue(clean)) declarations[prop] = clean;
      }
    }
    const rule = Object.assign(Object.fromEntries(Object.entries(raw).filter(([field]) => !RULE_FIELDS.includes(field))), {
      id: typeof raw.id === 'string' && raw.id ? raw.id : LF.uid('r'),
      name: typeof raw.name === 'string' ? raw.name.slice(0, 120) : '',
      sel: LF.normalizeSelector(raw.sel),
      on: raw.on !== false,
      locked: raw.locked === true,
      page: typeof raw.page === 'string' ? raw.page.slice(0, 500) : '',
      d: declarations,
      created: Number(raw.created) || 0
    });
    const idn = normalizeIdentity(raw.idn);
    if (idn) rule.idn = idn;
    if (RULE_ANCHORS.includes(raw.anchor)) rule.anchor = raw.anchor;
    if (raw.v === 2) rule.v = 2;
    if (raw.row === true) rule.row = true;
    if (Array.isArray(raw.history)) {
      const history = raw.history
        .filter(LF.isSafeSelector)
        .map(LF.normalizeSelector)
        .filter((selector, index, all) => selector !== rule.sel && all.indexOf(selector) === index)
        .slice(0, LF.MAX_HISTORY);
      if (history.length) rule.history = history;
    }
    return rule;
  };

  LF.updateRule = (site, update) => {
    const at = update && typeof update.id === 'string' ? site.rules.findIndex(rule => rule.id === update.id) : -1;
    if (at === -1) return false;
    const changes = update.changes && typeof update.changes === 'object' ? update.changes : {};
    const raw = Object.assign({}, site.rules[at]);
    for (const field of RULE_UPDATE_FIELDS) {
      if (field in changes) raw[field] = changes[field];
    }
    const next = normalizeRule(raw);
    if (!next || JSON.stringify(next) === JSON.stringify(site.rules[at])) return false;
    site.rules[at] = next;
    return true;
  };

  LF.removeRules = (site, ids) => {
    const wanted = new Set(Array.isArray(ids) ? ids : []);
    const removed = [];
    site.rules.forEach((rule, at) => {
      if (wanted.has(rule.id)) removed.push({ at, rule });
    });
    site.rules = site.rules.filter(rule => !wanted.has(rule.id));
    return removed;
  };

  LF.restoreRules = (site, entries) => {
    const list = (Array.isArray(entries) ? entries : [])
      .map(entry => ({ at: Math.max(0, Math.floor(Number(entry && entry.at)) || 0), rule: normalizeRule(entry && entry.rule) }))
      .filter(entry => entry.rule)
      .sort((a, b) => a.at - b.at);
    let restored = 0;
    for (const entry of list) {
      if (site.rules.some(rule => rule.id === entry.rule.id)) continue;
      site.rules.splice(Math.min(entry.at, site.rules.length), 0, entry.rule);
      restored++;
    }
    return restored;
  };

  const normalizePopup = raw => {
    if (!raw || typeof raw !== 'object') return null;
    const close = LF.isSafeSelector(raw.close) ? LF.normalizeSelector(raw.close) : '';
    const hide = LF.normalizeHide(raw.hide);
    if (!close && !hide.length) return null;
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id : LF.uid('p'),
      name: typeof raw.name === 'string' ? raw.name.slice(0, 120) : '',
      on: raw.on !== false,
      strategy: raw.strategy === 'hide' ? 'hide' : 'click',
      close,
      hide,
      label: typeof raw.label === 'string' ? raw.label.slice(0, 80) : '',
      added: Number(raw.added) || 0
    };
  };

  const normalizeName = raw => {
    if (!raw || typeof raw !== 'object') return null;
    if (!LF.isSafeSelector(raw.sel)) return null;
    const name = typeof raw.name === 'string' ? raw.name.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 120) : '';
    if (!name) return null;
    return { sel: LF.normalizeSelector(raw.sel), name };
  };

  const YT_KINDS = {
    video: { list: 'videos', pattern: LF.YT_VIDEO, limit: LF.MAX_YT_VIDEOS },
    channel: { list: 'channels', pattern: LF.YT_CHANNEL, limit: LF.MAX_YT_CHANNELS },
    playlist: { list: 'lists', pattern: LF.YT_LIST, limit: LF.MAX_YT_LISTS }
  };

  LF.YT_CHOICES = ['shorts', 'boxes', 'mixes'];
  LF.YT_CHOICE_NAMES = { shorts: 'All Shorts', boxes: 'All boxes on Home (Breaking news and others)', mixes: 'All Mixes' };

  const ytName = value =>
    typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) : '';

  const ytEntries = (list, pattern) => {
    const seen = new Set();
    const out = [];
    for (const raw of Array.isArray(list) ? list : []) {
      if (!raw || typeof raw.id !== 'string' || !pattern.test(raw.id) || seen.has(raw.id)) continue;
      seen.add(raw.id);
      out.push({ id: raw.id, name: ytName(raw.name), at: Number(raw.at) || 0 });
    }
    return out;
  };

  LF.normalizeYt = raw => {
    const yt = { videos: [], channels: [], lists: [] };
    if (!raw || typeof raw !== 'object') return yt;
    for (const kind of Object.values(YT_KINDS)) yt[kind.list] = ytEntries(raw[kind.list], kind.pattern);
    for (const choice of LF.YT_CHOICES) if (raw[choice] === true) yt[choice] = true;
    return yt;
  };

  LF.ytApply = (current, op, now) => {
    const yt = LF.normalizeYt(current);
    for (const item of Array.isArray(op && op.remove) ? op.remove : []) {
      const kind = item && YT_KINDS[item.kind];
      if (kind) yt[kind.list] = yt[kind.list].filter(entry => entry.id !== item.id);
      else if (item && LF.YT_CHOICES.includes(item.kind)) delete yt[item.kind];
    }
    for (const item of Array.isArray(op && op.add) ? op.add : []) {
      const kind = item && YT_KINDS[item.kind];
      if (item && LF.YT_CHOICES.includes(item.kind)) yt[item.kind] = true;
      if (!kind || typeof item.id !== 'string' || !kind.pattern.test(item.id)) continue;
      const list = yt[kind.list];
      if (list.some(entry => entry.id === item.id)) continue;
      if (list.length >= kind.limit) return { yt: LF.normalizeYt(current), full: kind.list };
      list.push({ id: item.id, name: ytName(item.name), at: Number(item.at) || now });
    }
    return { yt, full: '' };
  };

  const YT_FEEDS = 'ytd-browse:is([page-subtype="home"],[page-subtype="subscriptions"])';
  const YT_GRID = YT_FEEDS + ' ytd-rich-grid-renderer';
  const YT_TILE = (LF.YT_TILE = YT_FEEDS + ' ytd-rich-item-renderer,ytd-watch-next-secondary-results-renderer yt-lockup-view-model');
  const YT_GRID_SIZES = 12;
  LF.YT_SHELF = 'ytd-rich-section-renderer,grid-shelf-view-model,ytd-reel-shelf-renderer';
  const YT_HOME_ROWS = 'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer > #contents';
  const YT_HOME_VIDEOS = YT_HOME_ROWS + ':has(> ytd-rich-item-renderer:is([data-lf-v],[data-lf-l]))';
  const YT_MIX_MARKS = ':is([data-lf-p^="RD"],[data-lf-q^="RD"])';
  LF.YT_BOXES = YT_HOME_ROWS + ' > ytd-rich-section-renderer';
  LF.YT_SHORTS = 'ytd-rich-section-renderer:has(> #content > ytd-rich-shelf-renderer[is-shorts]),grid-shelf-view-model:has(ytm-shorts-lockup-view-model),ytd-reel-shelf-renderer';

  LF.compileYouTube = raw => {
    const yt = LF.normalizeYt(raw);
    if (!LF.ytCount({ yt })) return '';
    const marks = yt.videos
      .flatMap(entry => ['[data-lf-v="' + entry.id + '"]', '[data-lf-l="' + entry.id + '"]'])
      .concat(
        yt.channels.map(entry => '[data-lf-c~="' + entry.id + '"]'),
        yt.lists.flatMap(entry => ['[data-lf-p="' + entry.id + '"]', '[data-lf-q="' + entry.id + '"]']),
        '[data-lf-d]'
      );
    const out = [':is(' + YT_TILE + ',lf-probe):is(' + marks.join(',') + '){display:none !important}'];
    out.push(':is(ytd-rich-section-renderer,ytd-rich-shelf-renderer)[data-lf-e]{display:none !important}');
    if (yt.shorts) out.push(':is(' + LF.YT_SHORTS + '){display:none !important}');
    if (yt.boxes) out.push(YT_HOME_VIDEOS + ' > ytd-rich-section-renderer{display:none !important}');
    if (yt.mixes) out.push(':is(' + YT_TILE + ')' + YT_MIX_MARKS + ':not(' + YT_HOME_ROWS + ' > *),' + YT_HOME_VIDEOS + ' > ytd-rich-item-renderer' + YT_MIX_MARKS + '{display:none !important}');
    out.push(':root{--lf-yt:1}');
    for (let count = 1; count <= YT_GRID_SIZES; count++) {
      out.push(YT_GRID + '[elements-per-row="' + count + '"] > #contents{display:grid !important;grid-template-columns:repeat(' + count + ',minmax(0,1fr)) !important;grid-auto-flow:row dense !important}');
    }
    out.push(YT_GRID + '[elements-per-row] > #contents > :not(ytd-rich-item-renderer){grid-column:1 / -1 !important}');
    out.push(YT_GRID + '[elements-per-row] > #contents > ytd-rich-item-renderer{width:auto !important;margin-left:calc(var(--ytd-rich-grid-item-margin) / 2) !important;margin-right:calc(var(--ytd-rich-grid-item-margin) / 2) !important}');
    return out.join('\n');
  };

  LF.ytCount = site => (site && site.yt ? site.yt.videos.length + site.yt.channels.length + site.yt.lists.length + LF.YT_CHOICES.filter(choice => site.yt[choice]).length : 0);

  LF.ytLabel = (kind, id) => ({ channel: 'Channel', video: 'Video', playlist: LF.ytListName(id), mixes: 'Mixes' })[kind] || 'Shelves';

  LF.ytLink = (kind, id) => {
    if (kind === 'video') return 'https://www.youtube.com/watch?v=' + id;
    if (kind === 'channel') return 'https://www.youtube.com/channel/' + id;
    if (kind !== 'playlist') return '';
    if (LF.YT_CHANNEL.test(id)) return 'https://www.youtube.com/channel/' + id;
    return LF.YT_PLAYLIST.test(id) ? 'https://www.youtube.com/playlist?list=' + id : '';
  };

  LF.ytHidden = site => {
    const saved = (kind, list) => list.map(entry => ({ kind, id: entry.id, name: entry.name, at: entry.at }));
    return LF.YT_CHOICES.filter(choice => site.yt[choice])
      .map(choice => ({ kind: choice, id: '', name: LF.YT_CHOICE_NAMES[choice], at: Infinity }))
      .concat(saved('channel', site.yt.channels), saved('video', site.yt.videos), saved('playlist', site.yt.lists))
      .sort((a, b) => (b.at === a.at ? 0 : b.at - a.at));
  };

  LF.normalizeSite = raw => {
    const site = LF.emptySite();
    if (!raw || typeof raw !== 'object') return site;
    site.yt = LF.normalizeYt(raw.yt);
    site.enabled = raw.enabled !== false;
    site.popupsEnabled = raw.popupsEnabled !== false;
    site.forceImportant = raw.forceImportant !== false;
    site.css = typeof raw.css === 'string' ? raw.css : '';
    site.cssC = typeof raw.cssC === 'string' ? raw.cssC : '';
    site.cssSrc = typeof raw.cssSrc === 'string' ? raw.cssSrc : '';
    site.rev = typeof raw.rev === 'string' ? raw.rev : '';
    site.updated = Number(raw.updated) || 0;
    if (LF.scrollMode(raw) !== 'bar') site.scroll = raw.scroll;
    if (raw.fragileClosed === true) site.fragileClosed = true;
    const kept = [];
    for (const item of [].concat(Array.isArray(raw.rules) ? raw.rules : [], Array.isArray(raw.kept) ? raw.kept : [])) {
      const rule = normalizeRule(item);
      if (rule) site.rules.push(rule);
      else if (item && typeof item === 'object') kept.push(item);
    }
    if (kept.length) site.kept = kept;
    if (Array.isArray(raw.popups)) {
      site.popups = raw.popups.map(normalizePopup).filter(Boolean);
    }
    if (Array.isArray(raw.names)) {
      const seen = new Set();
      site.names = raw.names
        .map(normalizeName)
        .filter(item => {
          if (!item || seen.has(item.sel)) return false;
          seen.add(item.sel);
          return true;
        });
    }
    return site;
  };

  LF.normalizeLayout = raw => {
    const layout = { toolbar: null, panel: null, dock: 'right' };
    if (!raw || typeof raw !== 'object') return layout;
    const finite = value => typeof value === 'number' && Number.isFinite(value);
    const limit = value => Math.min(Math.max(value, -20000), 20000);
    const toolbar = raw.toolbar;
    if (toolbar && finite(toolbar.x) && finite(toolbar.y)) {
      layout.toolbar = { x: limit(toolbar.x), y: limit(toolbar.y) };
    }
    const panel = raw.panel;
    if (panel && finite(panel.x) && finite(panel.y) && finite(panel.w) && finite(panel.h)) {
      layout.panel = { x: limit(panel.x), y: limit(panel.y), w: Math.min(Math.max(panel.w, 1), 20000), h: Math.min(Math.max(panel.h, 1), 20000) };
    }
    if (raw.dock === 'left') layout.dock = 'left';
    return layout;
  };

  LF.BACKUP_APP = 'livefly';
  LF.BACKUP_VERSION = 1;
  LF.BACKUP_LIMIT = 32 * 1024 * 1024;

  LF.buildBackup = (sites, now) => ({ app: LF.BACKUP_APP, version: LF.BACKUP_VERSION, exported: now, sites });

  LF.parseBackup = (text, now) => {
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    if (!data || data.app !== LF.BACKUP_APP || !data.sites || typeof data.sites !== 'object' || Array.isArray(data.sites)) {
      throw new Error('This file is not a livefly backup.');
    }
    const restored = {};
    for (const [host, raw] of Object.entries(data.sites)) {
      const clean = LF.siteKey(host);
      if (!/^[a-z0-9.-]+$/.test(clean)) continue;
      const site = LF.normalizeSite(raw);
      site.rev = LF.uid('v');
      site.updated = now;
      restored[clean] = site;
    }
    return restored;
  };

  LF.hasContent = site =>
    Boolean(site) &&
    (site.rules.some(r => Object.keys(r.d).length > 0) ||
      site.css.trim().length > 0 ||
      site.popups.length > 0 ||
      (site.names || []).length > 0 ||
      (site.kept || []).length > 0 ||
      LF.ytCount(site) > 0 ||
      LF.scrollMode(site) !== 'bar');

  LF.countActive = site => {
    if (!site) return 0;
    let count = 0;
    if (site.enabled !== false) count += site.rules.filter(r => r.on !== false && Object.keys(r.d).length > 0).length + LF.ytCount(site);
    if (site.popupsEnabled !== false) count += site.popups.filter(p => p.on !== false).length;
    return count;
  };

  const COVER_HOST = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/;

  LF.coverHosts = stored => {
    const all = stored || {};
    if (all[LF.SETTINGS_KEY] && all[LF.SETTINGS_KEY].paused) return [];
    return Object.keys(all)
      .filter(key => key.startsWith(LF.SITE_PREFIX))
      .map(key => [key.slice(LF.SITE_PREFIX.length), LF.normalizeSite(all[key])])
      .filter(([host, site]) => COVER_HOST.test(host) && (LF.countActive(site) > 0 || (site.enabled !== false && site.css.trim().length > 0)))
      .map(([host]) => host);
  };

  LF.coverMatches = host => ['*://' + host + '/*'].concat(/(^|\.)\d+$/.test(host) ? [] : ['*://www.' + host + '/*']);

  LF.parseDeclarations = text => {
    const out = {};
    for (const part of LF.splitTopLevel(String(text || ''), ';')) {
      const index = part.indexOf(':');
      if (index < 1) continue;
      let prop = part.slice(0, index).trim();
      if (!prop.startsWith('--')) prop = prop.toLowerCase();
      const value = LF.cleanValue(part.slice(index + 1));
      if (LF.isSafeProp(prop) && LF.isSafeValue(value)) out[prop] = value;
    }
    return out;
  };

  LF.stringifyDeclarations = declarations =>
    Object.entries(declarations || {}).map(([prop, value]) => prop + ': ' + value + ';').join('\n');

  const isStyleLike = rule =>
    (typeof CSSStyleRule !== 'undefined' && rule instanceof CSSStyleRule) ||
    (typeof CSSNestedDeclarations !== 'undefined' && rule instanceof CSSNestedDeclarations);

  LF.importantify = css => {
    if (typeof css !== 'string' || !css.trim()) return '';
    if (typeof CSSStyleSheet !== 'function') return css;
    let sheet;
    try {
      sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
    } catch {
      return css;
    }
    const walk = rules => {
      for (const rule of rules) {
        if (isStyleLike(rule)) {
          const style = rule.style;
          for (const name of Array.from(style)) {
            style.setProperty(name, style.getPropertyValue(name), 'important');
          }
        }
        const skip = typeof CSSKeyframesRule !== 'undefined' && rule instanceof CSSKeyframesRule;
        if (rule.cssRules && !skip) walk(rule.cssRules);
      }
    };
    walk(sheet.cssRules);
    return Array.from(sheet.cssRules, rule => rule.cssText).join('\n');
  };

  LF.prepareCss = site => {
    if (site.forceImportant !== false && (site.cssSrc !== site.css || (!site.cssC && site.css))) {
      site.cssC = LF.importantify(site.css);
      site.cssSrc = site.css;
    }
    return site;
  };

  LF.FULL_TEXT = {
    rules: 'This site has ' + LF.MAX_RULES + ' edited elements. livefly keeps no more on one site, so your last changes are not saved. Reset some elements first.',
    names: 'This site has ' + LF.MAX_NAMES + ' layer names. livefly keeps no more on one site, so your last changes are not saved. Remove some names first.',
    popups: 'This site has ' + LF.MAX_POPUPS + ' remembered popups. livefly keeps no more on one site, so this one is not remembered. Forget one in the livefly toolbar popup first.',
    css: 'The custom CSS of one site can have ' + LF.MAX_CSS + ' characters at most. Your last changes are not saved. Make the CSS shorter.'
  };

  LF.saveError = reply => (reply && reply.ok ? '' : (reply && LF.FULL_TEXT[reply.full]) || 'livefly could not save this change. Try again.');

  LF.overLimit = (next, now, limit) => next.length > Math.max(limit, now.length);

  const PATCH_WAITS = [0, 200, 600, 1200];

  LF.send = message =>
    new Promise(resolve => {
      try {
        chrome.runtime.sendMessage(message, response => {
          void chrome.runtime.lastError;
          resolve(response);
        });
      } catch {
        resolve(undefined);
      }
    });

  LF.patch = async (host, patch) => {
    let reply;
    for (const wait of PATCH_WAITS) {
      if (wait) await new Promise(resolve => setTimeout(resolve, wait));
      reply = await LF.send({ t: 'patch', host, patch });
      if (reply && (reply.ok || reply.full)) return reply;
    }
    return Object.assign({}, reply, { ok: false });
  };
})(typeof self !== 'undefined' ? self : globalThis);
