(function (root) {
  const LF = root.LF;
  const core = LF && LF.core;
  if (!core || !core.isTop || core.host !== LF.YT_HOST) return;
  if (LF.youtube && LF.youtube.build === LF.BUILD) return;
  if (LF.youtube && LF.youtube.dispose) LF.youtube.dispose();

  const EVENT = 'livefly-youtube';
  const LIST_EVENT = 'livefly-youtube-list';
  const LINK = /^\/(?:watch\?v=([A-Za-z0-9_-]{11})(?![^#]*[?&]list=)(?:&|$)|shorts\/([A-Za-z0-9_-]{11})$)/;
  const LIST_LINK = /^\/(?:watch|playlist)\?(?:[^#]*&)?list=([A-Za-z0-9_-]{2,64})(?:[&#]|$)/;

  const isAd = tile => Boolean(tile.querySelector('ytd-ad-slot-renderer'));

  const linked = (tile, pattern) => {
    if (isAd(tile)) return '';
    for (const link of tile.querySelectorAll('a[href]')) {
      const found = pattern.exec(link.getAttribute('href'));
      if (found) return found[1] || found[2];
    }
    return '';
  };

  const linkedVideo = tile => linked(tile, LINK);
  const linkedList = tile => (linkedVideo(tile) ? '' : linked(tile, LIST_LINK));

  const markLink = tile => {
    const marks = [['data-lf-l', linkedVideo(tile)], ['data-lf-q', linkedList(tile)]];
    if (!marks.some(([, id]) => id) && !isAd(tile)) return;
    for (const [name, id] of marks) {
      if (!id) tile.removeAttribute(name);
      else if (tile.getAttribute(name) !== id) tile.setAttribute(name, id);
    }
  };

  const listEntry = (id, name) => {
    if (typeof id !== 'string') return null;
    if (LF.YT_MIX.test(id)) return { kind: 'mixes', id: '' };
    return LF.YT_LIST.test(id) ? { kind: 'playlist', id, name } : null;
  };

  const pending = new Set();
  const collect = node => {
    if (node.nodeType !== 1) return;
    const tile = node.closest(LF.YT_TILE);
    if (tile) pending.add(tile);
    if (node.firstElementChild) for (const inner of node.querySelectorAll(LF.YT_TILE)) pending.add(inner);
  };

  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') collect(record.target);
      else for (const node of record.addedNodes) collect(node);
    }
    for (const tile of pending) markLink(tile);
    pending.clear();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
  for (const tile of document.querySelectorAll(LF.YT_TILE)) markLink(tile);

  const entryOf = element => {
    if (!element || element.nodeType !== 1) return null;
    if (LF.dom.matchesSafe(element, LF.YT_SHORTS)) return { kind: 'shorts', id: '' };
    if (!core.site.yt.boxes && LF.dom.matchesSafe(element, LF.YT_BOXES)) return { kind: 'boxes', id: '' };
    if (!LF.dom.matchesSafe(element, LF.YT_TILE)) return null;
    const title = element.querySelector('h3[title], h3 [title]');
    const name = title ? title.getAttribute('title') : '';
    const mark = element.getAttribute('data-lf-v') || '';
    const video = LF.YT_VIDEO.test(mark) ? mark : '';
    const marked = video ? null : listEntry(element.getAttribute('data-lf-p'), name);
    const id = video || (marked ? '' : linkedVideo(element));
    if (id) return { kind: 'video', id, name };
    const list = marked || listEntry(linkedList(element), name);
    return list && core.site.yt[list.kind] !== true ? list : null;
  };

  let live = true;
  let told = new Set();
  const tell = async () => {
    await core.sync();
    if (!live) return;
    const off = core.paused || core.site.enabled === false;
    const now = new Set(off ? [] : core.site.yt.videos.concat(core.site.yt.channels, core.site.yt.lists).map(entry => entry.id));
    if (!off) for (const choice of LF.YT_CHOICES) if (core.site.yt[choice]) now.add(choice);
    const back = [...told].some(id => !now.has(id));
    if (!back && now.size === told.size) return;
    told = now;
    document.dispatchEvent(new CustomEvent(LIST_EVENT, { detail: back ? 'back' : '' }));
  };

  const onStored = (changes, area) => {
    if (live && area === 'local' && (changes[core.key] || changes[LF.SETTINGS_KEY])) tell();
  };

  const FULL = {
    videos: LF.MAX_YT_VIDEOS + ' hidden videos',
    channels: LF.MAX_YT_CHANNELS + ' hidden channels',
    lists: LF.MAX_YT_LISTS + ' hidden playlists and other tiles'
  };

  const apply = async op => {
    const before = core.site.yt;
    const result = LF.ytApply(before, op, Date.now());
    if (result.full) {
      LF.popups.notice('livefly keeps at most ' + FULL[result.full] + ' on YouTube. Show some again in the livefly toolbar popup first.');
      return false;
    }
    if (JSON.stringify(result.yt) === JSON.stringify(before)) return true;
    core.site.yt = result.yt;
    tell();
    const reply = await LF.patch(core.host, { yt: op });
    if (reply && reply.ok) return true;
    LF.popups.notice('livefly could not save this YouTube change. A reload of the page undoes it.');
    return false;
  };

  const parse = text => {
    try {
      return JSON.parse(text);
    } catch (error) {
      console.warn('livefly: ignored a YouTube choice that is not JSON', error);
      return null;
    }
  };

  const onChoice = event => {
    const data = typeof event.detail === 'string' ? parse(event.detail) : null;
    if (!data || (data.kind !== 'video' && data.kind !== 'channel')) return;
    const add = [];
    if (data.video) add.push({ kind: 'video', id: data.video.id, name: data.video.name });
    const list = listEntry(data.list, data.video ? data.video.name : '');
    if (list) add.push(list);
    if (data.kind === 'channel' && data.channel) add.push({ kind: 'channel', id: data.channel.id, name: data.channel.name });
    apply({ add });
  };

  document.addEventListener(EVENT, onChoice);
  chrome.storage.onChanged.addListener(onStored);
  core.readyPromise.then(tell);

  LF.youtube = {
    build: LF.BUILD,
    entryOf,
    apply,
    dispose: () => {
      live = false;
      document.removeEventListener(EVENT, onChoice);
      observer.disconnect();
    }
  };
})(globalThis);
