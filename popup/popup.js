(async () => {
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const detached = params.has('tab');

  const sayTransfer = (text, error) => {
    const node = $('transferMessage');
    node.hidden = !text;
    node.textContent = text || '';
    node.classList.toggle('error', Boolean(error));
  };

  LF.backup.bind($('export'), $('import'), $('file'), sayTransfer);

  let tab = null;
  try {
    if (detached) tab = await chrome.tabs.get(Number(params.get('tab')));
    else [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  } catch {
    tab = null;
  }

  let url = null;
  try {
    url = tab && tab.url ? new URL(tab.url) : null;
  } catch {
    url = null;
  }

  if (!tab || !url || !/^https?:$/.test(url.protocol)) {
    $('unsupported').hidden = false;
    $('host').textContent = url ? url.protocol : '';
    return;
  }

  const host = LF.siteKey(url.hostname);
  const key = LF.storageKey(host);
  let site = LF.emptySite();
  $('host').textContent = host;
  $('host').title = host;
  $('main').hidden = false;
  $('ytBox').hidden = host !== LF.YT_HOST;

  const say = (text, error, action) => {
    const node = $('message');
    node.hidden = !text;
    node.textContent = text || '';
    node.classList.toggle('error', Boolean(error));
    if (!text || !action) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'link';
    button.textContent = action.label;
    button.addEventListener('click', action.run);
    node.append(button);
  };

  const save = async patch => {
    const reply = await LF.patch(host, patch);
    if (!reply.ok) {
      say(LF.saveError(reply), true);
      render();
    }
    return reply;
  };

  const removals = count => (count === 1 ? '1 old removal' : count + ' old removals');

  const renderOld = () => {
    const found = LF.dom.auditRules(site.rules);
    const dead = found.dead.length;
    const fragile = found.fragile.length;
    $('dead').hidden = !dead;
    $('deadText').textContent = removals(dead) + ' on this site cannot work any more.';
    $('deadDelete').textContent = dead === 1 ? 'Delete it' : 'Delete them';
    $('fragile').hidden = !fragile || site.fragileClosed === true;
    $('fragileText').textContent =
      fragile === 1
        ? '1 removal uses a position and can hide a different item. Pick it again to fix this.'
        : fragile + ' removals use a position and can hide a different item. Pick them again to fix this.';
  };

  const finish = () => {
    if (!detached) window.close();
  };

  const renderPopups = () => {
    const list = $('popupList');
    list.textContent = '';
    $('popupCount').textContent = String(site.popups.length);
    if (!site.popups.length) {
      const empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = 'None yet. Press Remember state while a popup is open.';
      list.append(empty);
      return;
    }
    for (const popup of site.popups) {
      const item = document.createElement('li');
      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.checked = popup.on !== false;
      toggle.addEventListener('change', () =>
        save({ updatePopup: { id: popup.id, changes: { on: toggle.checked } } }));
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = popup.name || popup.close;
      name.title = popup.close;
      const strategy = document.createElement('select');
      for (const [value, label] of [['click', 'Click close'], ['hide', 'Hide it']]) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        strategy.append(option);
      }
      strategy.value = popup.strategy;
      strategy.addEventListener('change', () =>
        save({ updatePopup: { id: popup.id, changes: { strategy: strategy.value } } }));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = 'Forget this popup';
      remove.addEventListener('click', () => save({ removePopup: popup.id }));
      item.append(toggle, name, strategy, remove);
      list.append(item);
    }
  };

  const CHOICE_NAMES = { shorts: 'All Shorts', boxes: 'All boxes on Home (Breaking news and others)', mixes: 'All Mixes' };

  const renderYouTube = () => {
    const list = $('ytList');
    list.textContent = '';
    $('ytCount').textContent = String(LF.ytCount(site));
    const entries = LF.YT_CHOICES.filter(choice => site.yt[choice])
      .map(choice => ({ kind: choice, entry: { id: '', name: CHOICE_NAMES[choice], at: Infinity } }))
      .concat(site.yt.channels.map(entry => ({ kind: 'channel', entry })), site.yt.videos.map(entry => ({ kind: 'video', entry })), site.yt.lists.map(entry => ({ kind: 'playlist', entry })))
      .sort((a, b) => (b.entry.at === a.entry.at ? 0 : b.entry.at - a.entry.at));
    if (!entries.length) {
      const empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = 'None yet. Choose "Not interested" or "Don\'t recommend channel" in the menu of a video, or hide a video or a shelf in the editor.';
      list.append(empty);
      return;
    }
    for (const { kind, entry } of entries) {
      const item = document.createElement('li');
      const label = document.createElement('span');
      label.className = 'kind';
      label.textContent = { channel: 'Channel', video: 'Video', playlist: LF.ytListName(entry.id), mixes: 'Mixes' }[kind] || 'Shelves';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = entry.name || entry.id;
      if (entry.id) name.title = entry.id;
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = 'Show it again';
      remove.addEventListener('click', () => save({ yt: { remove: [{ kind, id: entry.id }] } }));
      item.append(label, name, remove);
      list.append(item);
    }
  };

  const render = () => {
    $('enabled').checked = site.enabled;
    $('popupsOn').checked = site.popupsEnabled;
    $('scroll').value = LF.scrollMode(site);
    $('force').checked = site.forceImportant !== false;
    const edited = site.rules.filter(rule => Object.keys(rule.d).length > 0).length;
    const parts = [];
    parts.push(edited + ' edited element' + (edited === 1 ? '' : 's'));
    parts.push(site.popups.length + ' remembered popup' + (site.popups.length === 1 ? '' : 's'));
    if (site.kept) parts.push(site.kept.length + ' kept but not used (this livefly version cannot read ' + (site.kept.length === 1 ? 'it' : 'them') + ')');
    if (host === LF.YT_HOST) parts.push(LF.ytCount(site) + ' hidden on YouTube');
    $('summary').textContent = parts.join(' · ');
    if (document.activeElement !== $('css')) $('css').value = site.css;
    renderOld();
    renderPopups();
    if (host === LF.YT_HOST) renderYouTube();
  };

  const showStatus = async () => {
    let reply = null;
    try {
      reply = await chrome.tabs.sendMessage(tab.id, { t: 'ping' }, { frameId: 0 });
    } catch {
      reply = null;
    }
    const text = LF.statusLine(reply && reply.guard);
    $('checks').hidden = !text;
    $('checks').textContent = text ? 'On this page: ' + text : '';
  };

  const load = async () => {
    const stored = await chrome.storage.local.get(key);
    site = LF.normalizeSite(stored[key]);
    render();
    showStatus();
  };

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[key]) return;
    site = LF.normalizeSite(changes[key].newValue);
    render();
    showStatus();
  });

  $('edit').addEventListener('click', async () => {
    $('edit').disabled = true;
    const response = await LF.send({ t: 'editor:open', tabId: tab.id });
    if (response && response.ok) finish();
    else {
      $('edit').disabled = false;
      say((response && response.error) || 'Could not open the editor on this page. Reload the page and try again.', true);
    }
  });

  $('deadPick').addEventListener('click', () => $('edit').click());

  $('deadDelete').addEventListener('click', async () => {
    const ids = LF.dom.auditRules(site.rules).dead.map(rule => rule.id);
    const reply = await save({ removeRules: ids });
    const removed = reply.removed || [];
    if (!removed.length) return;
    say('Deleted ' + removals(removed.length) + '.', false, {
      label: 'Undo',
      run: async () => {
        if ((await save({ restoreRules: removed })).ok) say(removed.length === 1 ? 'The old removal is back.' : 'The ' + removals(removed.length) + ' are back.');
      }
    });
  });

  $('fragileClose').addEventListener('click', () => save({ set: { fragileClosed: true } }));

  $('remember').addEventListener('click', async () => {
    const response = await LF.send({ t: 'record:begin', tabId: tab.id });
    if (response && response.ok) finish();
    else say('Could not start recording on this page. Reload the page and try again.', true);
  });

  $('enabled').addEventListener('change', () => save({ set: { enabled: $('enabled').checked } }));
  $('popupsOn').addEventListener('change', () => save({ set: { popupsEnabled: $('popupsOn').checked } }));
  $('scroll').addEventListener('change', () => save({ set: { scroll: $('scroll').value } }));

  let cssTimer = 0;
  const saveCss = async () => {
    const css = $('css').value;
    const force = $('force').checked;
    const cssC = force ? LF.importantify(css) : css;
    const reply = await LF.patch(host, { set: { css, cssC, cssSrc: css, forceImportant: force } });
    $('cssStatus').textContent = reply.ok ? 'Saved' : 'Not saved';
    if (!reply.ok) say(LF.saveError(reply), true);
  };

  $('css').addEventListener('input', () => {
    $('cssStatus').textContent = 'Saving…';
    clearTimeout(cssTimer);
    cssTimer = setTimeout(saveCss, 350);
  });

  $('force').addEventListener('change', saveCss);

  $('reset').addEventListener('click', async () => {
    if (!confirm('Remove every edit, custom CSS rule and remembered popup for ' + host + '?')) return;
    if ((await save({ reset: true })).ok) say('This site has been reset.');
  });

  $('options').addEventListener('click', () => chrome.runtime.openOptionsPage());

  await load();
})();
