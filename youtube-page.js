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
  const LIST_ID = /^[A-Za-z0-9_-]{2,64}$/;
  const VIDEO_TYPE = 'LOCKUP_CONTENT_TYPE_VIDEO';
  const KINDS = { NOT_INTERESTED: 'video', HIDE: 'video', REMOVE: 'channel' };
  const MENUS = ['metadata.lockupMetadataViewModel.menuButton.buttonViewModel.onTap.innertubeCommand', 'menuOnTap.innertubeCommand'];
  const LIST = 'showSheetCommand.panelLoadingStrategy.inlineContent.sheetViewModel.content.listViewModel.listItems';
  const OPEN_MS = 120000;
  const HOME_GRID = 'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer';
  const GRID_TILES = ':scope > #contents > ytd-rich-item-renderer';
  const LOADER = ':scope > #contents > ytd-continuation-item-renderer';
  const CHIPS = 'ytd-feed-filter-chip-bar-renderer #chips > yt-chip-cloud-chip-renderer';
  const FEED_DATA = /var ytInitialData = (\{.*?\});<\/script>/s;
  const FEED = 'contents.twoColumnBrowseResultsRenderer.tabs.0.tabRenderer.content.richGridRenderer.contents';
  const REFILL_GAP_MS = 3000;
  const REFILL_TRIES = 3;
  const NEAR_END = 1.5;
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
    if (data.content && typeof data.content === 'object') return data.content.lockupViewModel || data.content.shortsLockupViewModel || (data.content.adSlotRenderer ? {} : null);
    return data.contentId || data.onTap ? data : null;
  };

  const lockupOf = element => lockupIn(dataOf(element));

  const videoOf = lockup => {
    const id = lockup.contentType === VIDEO_TYPE ? lockup.contentId : get(lockup, 'onTap.innertubeCommand.reelWatchEndpoint.videoId');
    return typeof id === 'string' && VIDEO.test(id) ? id : '';
  };

  const listOf = lockup => {
    const other = typeof lockup.contentType === 'string' && lockup.contentType !== VIDEO_TYPE && !videoOf(lockup);
    return other && typeof lockup.contentId === 'string' && LIST_ID.test(lockup.contentId) ? lockup.contentId : '';
  };

  const itemIn = lockup => videoOf(lockup) || listOf(lockup);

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
    const channels = channelsOf(lockup).join(' ');
    for (const [name, value] of [['data-lf-v', videoOf(lockup)], ['data-lf-p', listOf(lockup)], ['data-lf-c', channels]]) {
      if (!value) tile.removeAttribute(name);
      else if (tile.getAttribute(name) !== value) tile.setAttribute(name, value);
    }
  };

  const shelves = new WeakMap();
  const broken = new WeakSet();

  const entryId = idIn => entry => {
    const lockup = lockupIn(entry && (entry.richItemRenderer || entry));
    return lockup ? idIn(lockup) : '';
  };
  const entryVideo = entryId(videoOf);
  const entryItem = entryId(itemIn);

  const hiddenItem = tile => {
    const lockup = lockupOf(tile);
    const link = tile.getAttribute('data-lf-l') || tile.getAttribute('data-lf-q') || '';
    const item = lockup ? itemIn(lockup) : tile.getAttribute('data-lf-v') || tile.getAttribute('data-lf-p') || link;
    return item && (!lockup || !link || link === item) && !tile.hidden && getComputedStyle(tile).display === 'none' ? item : '';
  };

  const draw = (shelf, state) => {
    const contents = state.all.filter(entry => !state.out.has(entry));
    shelf.data = Object.assign({}, state.data, { contents });
    state.data = shelf.data;
    if (!state.data || !Array.isArray(state.data.contents) || state.data.contents.length !== contents.length) broken.add(shelf);
  };

  const fill = shelf => {
    if (broken.has(shelf)) return;
    const box = shelf.closest(SHELF_BOX) || shelf;
    if (!box.hasAttribute('data-lf-e') && getComputedStyle(box).display === 'none') return;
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
      const hidden = new Set(tiles.map(hiddenItem));
      hidden.delete('');
      const leaving = state.all.filter(entry => !state.out.has(entry) && hidden.has(entryItem(entry)));
      const left = state.all.length - state.out.size;
      box.toggleAttribute('data-lf-e', leaving.length > 0 && leaving.length === left);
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

  const refilled = new WeakSet();
  const refill = { busy: false, at: 0, empty: 0 };

  const feedEnded = grid => {
    const contents = grid.data && grid.data.contents;
    if (!Array.isArray(contents) || grid.querySelector(LOADER)) return false;
    const last = contents[contents.length - 1];
    return Boolean(last) && !last.continuationItemRenderer;
  };

  const mainFeed = grid => {
    const chips = [...grid.closest('ytd-browse').querySelectorAll(CHIPS)];
    return !chips.length || chips.some(chip => chip.hasAttribute('selected') && Boolean(chip.data) && chip.data.isSelected === true);
  };

  const endedHome = () => {
    if (location.pathname !== '/' || document.hidden) return null;
    const grid = document.querySelector(HOME_GRID);
    if (!grid || broken.has(grid) || !feedEnded(grid) || !mainFeed(grid)) return null;
    if (getComputedStyle(document.documentElement).getPropertyValue('--lf-yt').trim() !== '1') return null;
    return grid.getClientRects().length ? grid : null;
  };

  const itemOf = tile => {
    const lockup = lockupOf(tile);
    const id = lockup && (videoOf(lockup) || lockup.contentId);
    return typeof id === 'string' ? id : '';
  };

  const dedupe = grid => {
    const seen = new Set();
    for (const tile of grid.querySelectorAll(GRID_TILES)) {
      const item = itemOf(tile);
      tile.toggleAttribute('data-lf-d', Boolean(item) && seen.has(item));
      if (item) seen.add(item);
    }
  };

  const addEntries = (grid, fresh) => {
    const contents = grid.data.contents;
    const have = new Set(contents.map(entryVideo));
    for (const tile of grid.querySelectorAll(GRID_TILES)) have.add(tile.getAttribute('data-lf-v') || '');
    const probe = document.documentElement.appendChild(document.createElement('lf-probe'));
    const add = [];
    for (const entry of fresh) {
      const video = entryVideo(entry);
      if (!video || have.has(video)) continue;
      have.add(video);
      probe.setAttribute('data-lf-v', video);
      probe.setAttribute('data-lf-c', channelsOf(lockupIn(entry.richItemRenderer || entry)).join(' '));
      if (getComputedStyle(probe).display !== 'none') add.push(entry);
    }
    probe.remove();
    const more = fresh.filter(entry => entry && entry.continuationItemRenderer).slice(0, 1);
    if (!add.length && !more.length) return 0;
    const next = contents.concat(add, more);
    refilled.add(grid);
    grid.data = Object.assign({}, grid.data, { contents: next });
    if (!grid.data || !Array.isArray(grid.data.contents) || grid.data.contents.length !== next.length) broken.add(grid);
    dedupe(grid);
    return add.length;
  };

  const refillNow = async grid => {
    const data = grid.data;
    let added = 0;
    refill.busy = true;
    try {
      const response = await fetch('/', { cache: 'no-store' });
      const found = response.ok ? FEED_DATA.exec(await response.text()) : null;
      const fresh = found ? get(JSON.parse(found[1]), FEED) : null;
      if (Array.isArray(fresh) && alive() && endedHome() === grid && grid.data === data) added = addEntries(grid, fresh);
    } catch {
      added = 0;
    }
    refill.busy = false;
    refill.at = Date.now();
    refill.empty = added ? 0 : refill.empty + 1;
    if (refill.empty < REFILL_TRIES) setTimeout(refillSoon, REFILL_GAP_MS + 50);
  };

  const refillSoon = () => {
    if (!alive() || refill.busy || refill.empty >= REFILL_TRIES || Date.now() - refill.at < REFILL_GAP_MS) return;
    const grid = endedHome();
    if (grid && grid.querySelector(':scope > #contents').getBoundingClientRect().bottom <= innerHeight * (1 + NEAR_END)) refillNow(grid);
  };

  const onNavigate = () => {
    refill.empty = 0;
    refillSoon();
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
    const grids = new Set();
    for (const record of records) {
      if (record.type === 'attributes') collect(record.target);
      else for (const node of record.addedNodes) collect(node);
      const shelf = record.target.nodeType === 1 && record.target.closest(SHELF);
      if (shelf) changed.add(shelf);
      grids.add(record.target.parentElement);
    }
    for (const tile of pending) {
      mark(tile);
      grids.add(tile.parentElement && tile.parentElement.parentElement);
    }
    pending.clear();
    for (const shelf of changed) fill(shelf);
    for (const grid of grids) if (refilled.has(grid)) dedupe(grid);
    refillSoon();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'data-lf-l', 'data-lf-q'] });
  for (const tile of document.querySelectorAll(TILE)) mark(tile);
  for (const shelf of document.querySelectorAll(SHELF)) fill(shelf);

  const onList = event => {
    if (!alive()) return;
    for (const shelf of document.querySelectorAll(SHELF)) {
      if (event.detail === 'back') restore(shelf);
      fill(shelf);
    }
    refillSoon();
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
      list: listOf(lockup),
      channel: channels.length ? { id: channels[0], name: normal(get(meta, 'metadata.contentMetadataViewModel.metadataRows.0.metadataParts.0.text.content')) } : null
    };
    document.dispatchEvent(new CustomEvent(EVENT, { detail: JSON.stringify(detail) }));
  };

  document.addEventListener('click', onClick, true);
  document.addEventListener(LIST_EVENT, onList);
  document.addEventListener('yt-navigate-finish', onNavigate);
  document.addEventListener('visibilitychange', refillSoon);
  window.addEventListener('scroll', refillSoon, { passive: true });
})();
