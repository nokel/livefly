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
  const TOKEN = 'continuationEndpoint.continuationCommand.token';
  const HOME_LINKS = ['ytd-guide-entry-renderer a[href="/"]', 'ytd-mini-guide-entry-renderer a[href="/"]', 'ytd-topbar-logo-renderer a[href="/"]'];
  const NOTICE = 'livefly-home-end';
  const HELD = 'data-lf-w';
  const EMPTY_PAGES = 3;
  const CHECK_MS = 100;
  const REFRESH_LIMIT_MS = 10000;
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

  const entryItem = entry => {
    const lockup = lockupIn(entry && (entry.richItemRenderer || entry));
    return lockup ? itemIn(lockup) : '';
  };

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

  const paging = { first: null, loader: null, key: null, mark: null, empty: 0, held: null };
  const notice = { host: null, title: null, text: null, button: null, state: '', from: null, until: 0 };
  let timer = 0;

  const contentsOf = grid => (grid.data && Array.isArray(grid.data.contents) ? grid.data.contents : []);

  const active = () => getComputedStyle(document.documentElement).getPropertyValue('--lf-yt').trim() === '1';

  const showLoader = loader => {
    loader.style.removeProperty('display');
    loader.removeAttribute(HELD);
  };

  const hold = loader => {
    paging.held = loader;
    loader.setAttribute(HELD, '');
    loader.style.setProperty('display', 'none', 'important');
  };

  const resume = () => {
    if (paging.held) showLoader(paging.held);
    paging.held = null;
    paging.empty = 0;
  };

  const addedVisible = loader => {
    for (let node = loader.parentElement.lastElementChild; node && node !== paging.mark; node = node.previousElementSibling) {
      if (node !== loader && node.offsetHeight > 0) return true;
    }
    return false;
  };

  const pageArrived = grid => {
    const loader = grid.querySelector(LOADER);
    if (!loader || !grid.getClientRects().length || !active()) return;
    const data = dataOf(loader);
    const key = get(data, TOKEN) || data;
    if (loader === paging.loader && (!paging.key || key === paging.key)) {
      paging.key = key;
      return;
    }
    const first = contentsOf(grid)[0];
    if (first !== paging.first) {
      resume();
      paging.first = first;
      paging.mark = null;
    }
    paging.loader = loader;
    paging.key = key;
    if (addedVisible(loader)) {
      resume();
      paging.mark = loader.previousElementSibling;
    } else if (++paging.empty >= EMPTY_PAGES) hold(loader);
  };

  const listEnded = loader => [loader, loader.polymerController, loader.inst].some(part => Boolean(part) && part.endOfList === true);

  const feedEnded = grid => {
    const contents = contentsOf(grid);
    if (!contents.length) return false;
    const loader = grid.querySelector(LOADER);
    return loader ? listEnded(loader) : !contents.some(entry => entry && entry.continuationItemRenderer);
  };

  const refreshHome = () => {
    const grid = document.querySelector(HOME_GRID);
    notice.from = grid && grid.data;
    notice.until = Date.now() + REFRESH_LIMIT_MS;
    setTimeout(checkSoon, REFRESH_LIMIT_MS);
    checkSoon();
    const link = HOME_LINKS.map(selector => document.querySelector(selector)).find(Boolean);
    if (link) link.click();
    else location.reload();
  };

  const onButton = () => {
    if (!alive()) return;
    if (notice.state === 'paused') {
      resume();
      checkSoon();
    } else if (notice.state === 'ended') {
      notice.button.disabled = true;
      refreshHome();
    }
  };

  const part = (tag, css) => {
    const element = document.createElement(tag);
    element.style.cssText = css;
    return element;
  };

  const makeNotice = () => {
    notice.host = part(NOTICE, 'display:block;box-sizing:border-box;width:100%;padding:32px 24px 48px;text-align:center;font-family:Roboto,Arial,sans-serif;color:var(--yt-spec-text-primary,inherit)');
    const status = part('div', 'margin:0 0 16px');
    status.setAttribute('role', 'status');
    notice.title = part('div', 'font-size:16px;line-height:22px;font-weight:500');
    notice.text = part('div', 'margin-top:4px;font-size:14px;line-height:20px;color:var(--yt-spec-text-secondary,inherit)');
    notice.button = part('button', 'height:36px;padding:0 16px;border:0;border-radius:18px;font:500 14px/36px Roboto,Arial,sans-serif;color:var(--yt-spec-text-primary,inherit);background:var(--yt-spec-badge-chip-background,rgba(128,128,128,.25));cursor:pointer');
    notice.button.type = 'button';
    notice.button.addEventListener('click', onButton);
    status.append(notice.title, notice.text);
    notice.host.append(status, notice.button);
  };

  const setText = (element, text) => {
    if (element.textContent !== text) element.textContent = text;
  };

  const hideNotice = () => {
    notice.state = '';
    if (notice.host) notice.host.remove();
  };

  const showNotice = (grid, state, tiles) => {
    if (!notice.host) makeNotice();
    const hidden = tiles.filter(tile => getComputedStyle(tile).display === 'none').length;
    const count = hidden ? ' livefly hides ' + hidden + ' of the ' + tiles.length + ' items here.' : '';
    const loading = state === 'ended' && Boolean(notice.from) && notice.from === grid.data && Date.now() < notice.until;
    if (!loading) notice.from = null;
    notice.state = state;
    setText(notice.title, state === 'ended' ? 'End of the feed' : 'Paused');
    setText(notice.text, (state === 'ended' ? 'YouTube sent no more videos.' : 'The last ' + EMPTY_PAGES + ' pages from YouTube added nothing that livefly shows.') + count);
    setText(notice.button, state === 'paused' ? 'Load more' : loading ? 'Loading…' : 'Refresh Home');
    notice.button.disabled = loading;
    if (grid.nextElementSibling !== notice.host) grid.after(notice.host);
  };

  const check = () => {
    timer = 0;
    if (!alive()) return;
    if (!active()) {
      resume();
      hideNotice();
      return;
    }
    const grid = location.pathname === '/' ? document.querySelector(HOME_GRID) : null;
    if (!grid || !grid.getClientRects().length) return;
    if (paging.held && (!grid.contains(paging.held) || addedVisible(paging.held))) resume();
    const tiles = [...grid.querySelectorAll(GRID_TILES)];
    const state = paging.held ? 'paused' : tiles.length && feedEnded(grid) ? 'ended' : '';
    if (state) showNotice(grid, state, tiles);
    else hideNotice();
  };

  const checkSoon = () => {
    if (alive() && !timer) timer = setTimeout(check, CHECK_MS);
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
      if (record.type === 'childList') grids.add(record.target.parentElement);
    }
    for (const tile of pending) mark(tile);
    pending.clear();
    for (const shelf of changed) fill(shelf);
    for (const grid of grids) if (grid && grid.matches(HOME_GRID)) pageArrived(grid);
    checkSoon();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'data-lf-l', 'data-lf-q'] });
  for (const old of document.querySelectorAll(NOTICE)) old.remove();
  for (const loader of document.querySelectorAll('[' + HELD + ']')) showLoader(loader);
  for (const tile of document.querySelectorAll(TILE)) mark(tile);
  for (const shelf of document.querySelectorAll(SHELF)) fill(shelf);

  const onList = event => {
    if (!alive()) return;
    for (const shelf of document.querySelectorAll(SHELF)) {
      if (event.detail === 'back') restore(shelf);
      fill(shelf);
    }
    checkSoon();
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
  document.addEventListener('yt-navigate-finish', checkSoon);
  window.addEventListener('scroll', checkSoon, { passive: true });
  checkSoon();
})();
