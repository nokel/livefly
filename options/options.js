(async () => {
  const $ = id => document.getElementById(id);

  let act = null;

  const say = (text, error, action) => {
    $('message').hidden = !text;
    $('message').classList.toggle('error', Boolean(error));
    $('messageText').textContent = text || '';
    act = action ? action.run : null;
    $('messageAction').hidden = !action;
    $('messageAction').textContent = action ? action.label : '';
  };

  $('messageAction').addEventListener('click', () => act && act());
  $('messageClose').addEventListener('click', () => say(''));

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };

  const button = (className, text, label) => {
    const node = el('button', className, text);
    node.type = 'button';
    node.setAttribute('aria-label', label);
    return node;
  };

  const linkTo = (node, href) => {
    node.href = href;
    node.target = '_blank';
    node.rel = 'noopener noreferrer';
    return node;
  };

  const setText = (node, text) => {
    if (node.textContent !== text) node.textContent = text;
  };

  const plural = (count, one, many) => count + ' ' + (count === 1 ? one : many || one + 's');

  const save = async (host, patch) => {
    const reply = await LF.patch(host, patch);
    say(LF.saveError(reply), true);
    if (!reply.ok) refresh();
    return reply;
  };

  const shownBeside = (node, step) => {
    let next = node[step];
    while (next && next.hidden) next = next[step];
    return next;
  };

  const drop = node => {
    const focused = node.contains(document.activeElement);
    const next = focused && (shownBeside(node, 'nextElementSibling') || shownBeside(node, 'previousElementSibling'));
    node.remove();
    if (next) next.querySelector('button').focus();
    return focused && !next;
  };

  const sync = (box, rows, entries, create) => {
    const wanted = new Set(entries.map(entry => entry.key));
    let lostFocus = false;
    for (const [key, row] of rows) {
      if (wanted.has(key)) continue;
      rows.delete(key);
      if (drop(row.node)) lostFocus = true;
    }
    let at = box.firstElementChild;
    for (const entry of entries) {
      let row = rows.get(entry.key);
      if (!row) {
        row = create(entry);
        rows.set(entry.key, row);
      }
      row.update(entry);
      if (row.node === at) at = at.nextElementSibling;
      else box.insertBefore(row.node, at);
    }
    return lostFocus;
  };

  const youTubeParts = yt => {
    const parts = [];
    if (yt.videos.length) parts.push(plural(yt.videos.length, 'video'));
    if (yt.channels.length) parts.push(plural(yt.channels.length, 'channel'));
    if (yt.lists.length) parts.push(plural(yt.lists.length, 'playlist or other tile', 'playlists and other tiles'));
    for (const choice of LF.YT_CHOICES) if (yt[choice]) parts.push(LF.YT_CHOICE_NAMES[choice].split(' (')[0]);
    return parts;
  };

  const savedParts = site => {
    const parts = [];
    const edited = site.rules.filter(rule => Object.keys(rule.d).length > 0);
    const off = edited.filter(rule => rule.on === false).length;
    if (edited.length) parts.push(plural(edited.length, 'edited element') + (off ? ' (' + off + ' off)' : ''));
    if (site.popups.length) parts.push(plural(site.popups.length, 'remembered popup') + (site.popupsEnabled ? '' : ' (auto-close off)'));
    if (site.css.trim()) parts.push('custom CSS');
    if (site.names.length) parts.push(plural(site.names.length, 'layer name'));
    if (LF.scrollMode(site) !== 'bar') parts.push(LF.scrollMode(site) === 'off' ? 'page scrolling off' : 'page scrolling with wheel and scrollbar');
    if (site.kept) parts.push(site.kept.length + ' kept but not used (this livefly version cannot read ' + (site.kept.length === 1 ? 'it' : 'them') + ')');
    if (LF.ytCount(site)) parts.push('hidden on YouTube: ' + youTubeParts(site.yt).join(', '));
    return parts;
  };

  const savedText = site => {
    const text = savedParts(site).join(' · ');
    return text ? text[0].toUpperCase() + text.slice(1) : 'No changes, edits are off';
  };

  const createSite = ({ host }) => {
    let site = null;
    const node = el('tr');
    const nameCell = el('td', 'site');
    nameCell.append(linkTo(el('a', '', host), 'https://' + host + '/'));
    const saved = el('td', 'saved');
    const toggleCell = el('td', 'on');
    const toggle = el('input');
    toggle.type = 'checkbox';
    toggle.title = 'Apply edits on this site';
    toggle.setAttribute('aria-label', 'Apply edits on ' + host);
    toggle.addEventListener('change', () => save(host, { set: { enabled: toggle.checked } }));
    toggleCell.append(toggle);
    const actionCell = el('td', 'act');
    const remove = button('danger', 'Delete', 'Delete everything saved for ' + host);
    remove.addEventListener('click', async () => {
      if (!confirm('Delete everything that livefly saved for ' + host + '?\n\n' + savedText(site) + '\n\nYou cannot undo this.')) return;
      if ((await save(host, { reset: true })).ok) say('Deleted everything saved for ' + host + '.');
    });
    actionCell.append(remove);
    node.append(nameCell, saved, toggleCell, actionCell);
    return {
      node,
      update: entry => {
        site = entry.site;
        setText(saved, savedText(site));
        toggle.checked = site.enabled;
      }
    };
  };

  const siteRows = new Map();
  let siteOrder = [];

  const renderSites = all => {
    const sites = all.filter(entry => LF.hasContent(entry.site) || entry.site.enabled === false).map(entry => Object.assign({ key: entry.host }, entry));
    const byHost = new Map(sites.map(entry => [entry.host, entry]));
    const added = sites.map(entry => entry.host).filter(host => !siteRows.has(host));
    siteOrder = added.concat(siteOrder.filter(host => byHost.has(host)));
    const lostFocus = sync($('rows'), siteRows, siteOrder.map(host => byHost.get(host)), createSite);
    setText($('count'), String(sites.length));
    $('sites').hidden = !sites.length;
    $('empty').hidden = sites.length > 0;
    if (lostFocus) $('sitesTitle').focus();
  };

  const GROUPS = [
    { id: 'ytChoices', kinds: LF.YT_CHOICES },
    { id: 'ytVideos', kinds: ['video'] },
    { id: 'ytChannels', kinds: ['channel'] },
    { id: 'ytLists', kinds: ['playlist'] }
  ].map(group => Object.assign(group, { box: $(group.id), list: $(group.id).querySelector('ul'), badge: $(group.id).querySelector('.badge'), rows: new Map() }));

  const createHidden = ({ kind, id }) => {
    let item = null;
    let busy = false;
    const node = el('li');
    const href = LF.ytLink(kind, id);
    const name = href ? linkTo(el('a', 'name'), href) : el('span', 'name');
    const day = el('span', 'day');
    const remove = button('', 'Show again', '');
    remove.addEventListener('click', async event => {
      if (busy || event.detail > 1) return;
      busy = true;
      const { name: title, at } = item;
      const reply = await save(LF.YT_HOST, { yt: { remove: [{ kind, id }] } });
      busy = false;
      if (!reply.ok) return;
      say('YouTube can show this again: ' + (title || id), false, {
        label: 'Undo',
        run: async () => {
          if ((await save(LF.YT_HOST, { yt: { add: [{ kind, id, name: title, at }] } })).ok) say('Hidden again: ' + (title || id));
        }
      });
    });
    node.append(name);
    if (kind === 'playlist') node.append(el('span', 'kind', LF.ytLabel(kind, id)));
    node.append(day, remove);
    return {
      node,
      update: entry => {
        item = entry;
        const title = entry.name || id;
        const date = new Date(entry.at);
        const dated = entry.at > 0 && !Number.isNaN(date.getTime());
        if (id) name.title = id;
        setText(name, title);
        setText(day, dated ? date.toLocaleDateString() : '');
        day.title = dated ? 'Hidden on ' + date.toLocaleString() : '';
        remove.setAttribute('aria-label', 'Show again: ' + title);
        node.lfText = (title + '\n' + id).toLowerCase();
      }
    };
  };

  const filterYouTube = () => {
    const wanted = $('ytFilter').value.trim().toLowerCase();
    let found = 0;
    for (const { box, badge, rows } of GROUPS) {
      let count = 0;
      for (const { node } of rows.values()) {
        node.hidden = !node.lfText.includes(wanted);
        if (!node.hidden) count++;
      }
      box.hidden = !count;
      setText(badge, wanted ? count + ' of ' + rows.size : String(rows.size));
      found += count;
    }
    $('ytNone').hidden = found > 0;
    setText($('ytNone'), found ? '' : 'Nothing in the list matches "' + $('ytFilter').value.trim() + '".');
  };

  const renderYouTube = (site, paused) => {
    const entries = LF.ytHidden(site).map(entry => Object.assign({ key: entry.kind + ':' + entry.id }, entry));
    let lostFocus = false;
    for (const { kinds, list, rows } of GROUPS) {
      if (sync(list, rows, entries.filter(entry => kinds.includes(entry.kind)), createHidden)) lostFocus = true;
    }
    if (!entries.length) $('ytFilter').value = '';
    filterYouTube();
    $('youtube').hidden = !entries.length;
    setText($('ytCount'), String(entries.length));
    $('ytOff').hidden = site.enabled && !paused;
    setText(
      $('ytOff'),
      paused
        ? 'livefly is paused everywhere, so YouTube shows all of these now.'
        : site.enabled
          ? ''
          : 'Edits are off for ' + LF.YT_HOST + ', so YouTube shows all of these now. Turn them on in the list of sites above.'
    );
    if (lostFocus) (entries.length ? $('ytFilter') : $('sitesTitle')).focus();
  };

  const settings = async () => {
    const stored = await chrome.storage.local.get(LF.SETTINGS_KEY);
    return stored[LF.SETTINGS_KEY] || {};
  };

  const render = async () => {
    const [{ paused }, sites] = await Promise.all([settings(), LF.backup.readSites()]);
    const youTube = sites.find(entry => entry.host === LF.YT_HOST);
    $('paused').checked = Boolean(paused);
    renderSites(sites);
    renderYouTube(youTube ? youTube.site : LF.emptySite(), Boolean(paused));
  };

  let rendering = Promise.resolve();
  const refresh = () => {
    rendering = rendering.then(render).catch(() => say('livefly could not read the saved changes. Reload this page.', true));
    return rendering;
  };

  $('paused').addEventListener('change', async () => {
    const paused = $('paused').checked;
    try {
      await chrome.storage.local.set({ [LF.SETTINGS_KEY]: Object.assign({}, await settings(), { paused }) });
      say('');
    } catch {
      say(LF.saveError(), true);
      refresh();
    }
  });

  $('ytFilter').addEventListener('input', filterYouTube);

  $('youtube').addEventListener('keydown', event => {
    if (event.repeat && event.key === 'Enter' && event.target.tagName === 'BUTTON') event.preventDefault();
  });

  LF.backup.bind($('export'), $('import'), $('file'), say);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && Object.keys(changes).some(key => key === LF.SETTINGS_KEY || key.startsWith(LF.SITE_PREFIX))) refresh();
  });

  const showShortcuts = async () => {
    const commands = await chrome.commands.getAll();
    for (const [id, name] of [['keyEditor', 'toggle-editor'], ['keySite', 'toggle-site']]) {
      const command = commands.find(item => item.name === name);
      $(id).textContent = (command && command.shortcut) || 'not set';
    }
  };

  await refresh();
  await showShortcuts();
})();
