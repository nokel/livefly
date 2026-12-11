(function () {
  const KEY = Symbol.for('livefly.youtube.page');
  const self = {};
  window[KEY] = self;
  const alive = () => window[KEY] === self;

  const EVENT = 'livefly-youtube';
  const LIST_EVENT = 'livefly-youtube-list';
  const SHELF = 'ytd-rich-shelf-renderer';
  const SHELF_TILE = 'ytd-rich-item-renderer';
  const SHELF_BOX = 'ytd-rich-section-renderer';
  const TILE = 'ytd-rich-item-renderer,ytd-watch-next-secondary-results-renderer yt-lockup-view-model';
  const VIDEO = /^[A-Za-z0-9_-]{11}$/;
  const CHANNEL = /^UC[A-Za-z0-9_-]{22}$/;
  const KINDS = { NOT_INTERESTED: 'video', HIDE: 'video', REMOVE: 'channel' };
  const MENUS = ['metadata.lockupMetadataViewModel.menuButton.buttonViewModel.onTap.innertubeCommand', 'menuOnTap.innertubeCommand'];
  const LIST = 'showSheetCommand.panelLoadingStrategy.inlineContent.sheetViewModel.content.listViewModel.listItems';
  const OPEN_MS = 120000;
  const SCAN_LIMIT = 3000;

  const get = (object, path) =>
    path.split('.').reduce((value, key) => (value && typeof value === 'object' ? value[key] : undefined), object);

  const normal = text => String(text || '').replace(/\s+/g, ' ').trim();

  const dataOf = element => {
    const own = element.data;
    if (own && typeof own === 'object' && Object.keys(own).length) return own;
    const raw = element.rawProps && element.rawProps.data;
    return typeof raw === 'function' ? raw() : null;
  };

  const lockupIn = data => {
    if (!data || typeof data !== 'object') return null;
    if (data.content && typeof data.content === 'object') return data.content.lockupViewModel || data.content.shortsLockupViewModel || null;
    return data.contentId || data.onTap ? data : null;
  };

  const lockupOf = element => lockupIn(dataOf(element));

  const videoOf = lockup => {
    const id = lockup.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO' ? lockup.contentId : get(lockup, 'onTap.innertubeCommand.reelWatchEndpoint.videoId');
    return typeof id === 'string' && VIDEO.test(id) ? id : '';
  };

  const channelsOf = lockup => {
    const meta = get(lockup, 'metadata.lockupMetadataViewModel');
    const found = [];
    const queue = meta ? [meta.image, meta.metadata] : [];
    for (let budget = SCAN_LIMIT; queue.length && budget > 0; budget--) {
      const value = queue.shift();
      if (!value || typeof value !== 'object') continue;
      const id = value.browseEndpoint && value.browseEndpoint.browseId;
      if (typeof id === 'string' && CHANNEL.test(id) && !found.includes(id)) found.push(id);
      for (const key of Object.keys(value)) queue.push(value[key]);
    }
    return found;
  };

  const mark = tile => {
    const lockup = lockupOf(tile);
    if (!lockup) return;
    const video = videoOf(lockup);
    const channels = channelsOf(lockup).join(' ');
    for (const [name, value] of [['data-lf-v', video], ['data-lf-c', channels]]) {
      if (!value) tile.removeAttribute(name);
      else if (tile.getAttribute(name) !== value) tile.setAttribute(name, value);
    }
  };

  const shelves = new WeakMap();
  const broken = new WeakSet();

  const entryVideo = entry => {
    const lockup = lockupIn(entry && (entry.richItemRenderer || entry));
    return lockup ? videoOf(lockup) : '';
  };

  const hiddenVideo = tile => {
    const lockup = lockupOf(tile);
    const link = tile.getAttribute('data-lf-l') || '';
    const video = lockup ? videoOf(lockup) : tile.getAttribute('data-lf-v') || link;
    return video && (!lockup || !link || link === video) && !tile.hidden && getComputedStyle(tile).display === 'none' ? video : '';
  };

  const draw = (shelf, state) => {
    const contents = state.all.filter(entry => !state.out.has(entry));
    shelf.data = Object.assign({}, state.data, { contents });
    state.data = shelf.data;
    if (!state.data || !Array.isArray(state.data.contents) || state.data.contents.length !== contents.length) broken.add(shelf);
  };

  const fill = shelf => {
    if (broken.has(shelf)) return;
    try {
      const data = shelf.data;
      if (!data || typeof data !== 'object' || !Array.isArray(data.contents)) return;
      let state = shelves.get(shelf);
      if (!state || state.data !== data) {
        state = { data, all: data.contents, out: new Set() };
        shelves.set(shelf, state);
      }
      const tiles = [...shelf.querySelectorAll(SHELF_TILE)];
      for (const tile of tiles) mark(tile);
      const hidden = new Set(tiles.map(hiddenVideo));
      hidden.delete('');
      const leaving = state.all.filter(entry => !state.out.has(entry) && hidden.has(entryVideo(entry)));
      const left = state.all.length - state.out.size;
      (shelf.closest(SHELF_BOX) || shelf).toggleAttribute('data-lf-e', leaving.length > 0 && leaving.length === left);
      if (!leaving.length || leaving.length === left) return;
      for (const entry of leaving) state.out.add(entry);
      draw(shelf, state);
    } catch {
      broken.add(shelf);
    }
  };

  const restore = shelf => {
    const state = shelves.get(shelf);
    if (!state || !state.out.size || broken.has(shelf)) return;
    try {
      if (shelf.data !== state.data) return;
      state.out.clear();
      draw(shelf, state);
    } catch {
      broken.add(shelf);
    }
  };

  const pending = new Set();
  const collect = node => {
    if (node.nodeType !== 1) return;
    const tile = node.closest(TILE);
    if (tile) pending.add(tile);
    if (node.firstElementChild) for (const inner of node.querySelectorAll(TILE)) pending.add(inner);
  };

  const observer = new MutationObserver(records => {
    if (!alive()) {
      observer.disconnect();
      return;
    }
    const changed = new Set();
    for (const record of records) {
      if (record.type === 'attributes') collect(record.target);
      else for (const node of record.addedNodes) collect(node);
      const shelf = record.target.nodeType === 1 && record.target.closest(SHELF);
      if (shelf) changed.add(shelf);
    }
    for (const tile of pending) mark(tile);
    pending.clear();
    for (const shelf of changed) fill(shelf);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'data-lf-l'] });
  for (const tile of document.querySelectorAll(TILE)) mark(tile);
  for (const shelf of document.querySelectorAll(SHELF)) fill(shelf);

  const onList = event => {
    if (!alive()) return;
    for (const shelf of document.querySelectorAll(SHELF)) {
      if (event.detail === 'back') restore(shelf);
      fill(shelf);
    }
  };

  const choiceFor = (lockup, text) => {
    for (const path of MENUS) {
      const items = get(get(lockup, path), LIST);
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        const view = item && item.listItemViewModel;
        if (!view || normal(get(view, 'title.content')) !== text) continue;
        return KINDS[get(view, 'leadingImage.sources.0.clientResource.imageName')] || '';
      }
    }
    return '';
  };

  let opened = null;

  const onClick = event => {
    if (!alive()) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const tile = target.closest(TILE);
    if (tile) {
      if (target.closest('button')) opened = { tile, at: Date.now() };
      return;
    }
    const item = target.closest('yt-list-item-view-model');
    if (!item || !opened || Date.now() - opened.at > OPEN_MS) return;
    const source = opened.tile;
    const lockup = lockupOf(source);
    const kind = lockup ? choiceFor(lockup, normal(item.textContent)) : '';
    if (!kind) return;
    opened = null;
    mark(source);
    const meta = get(lockup, 'metadata.lockupMetadataViewModel');
    const channels = channelsOf(lockup);
    const detail = {
      kind,
      video: { id: videoOf(lockup) || source.getAttribute('data-lf-v') || '', name: normal(get(meta, 'title.content') || get(lockup, 'overlayMetadata.primaryText.content')) },
      channel: channels.length ? { id: channels[0], name: normal(get(meta, 'metadata.contentMetadataViewModel.metadataRows.0.metadataParts.0.text.content')) } : null
    };
    document.dispatchEvent(new CustomEvent(EVENT, { detail: JSON.stringify(detail) }));
  };

  document.addEventListener('click', onClick, true);
  document.addEventListener(LIST_EVENT, onList);
})();
