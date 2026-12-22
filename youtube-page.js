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
  const MIX_START = /^RD(?:MM|AMVM)?([A-Za-z0-9_-]{11})$/;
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
  const CHIPS = 'ytd-feed-filter-chip-bar-renderer #chips > yt-chip-cloud-chip-renderer';
  const PAGE_DATA = /var ytInitialData = (\{.*?\});<\/script>/s;
  const RELATED = 'contents.twoColumnWatchNextResults.secondaryResults.secondaryResults.results';
  const RELATED_LIMIT = 20;
  const RELATED_LIMIT_MS = 15000;
  const FAILED_WAIT_MS = 300000;
  const REFUSED_WAIT_MS = 3600000;
  const REFUSED = [403, 429];
  const WAIT_KEY = 'livefly-related-wait';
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
  const notice = { host: null, title: null, text: null, more: null, refresh: null, state: '', from: null, until: 0 };
  const related = { busy: false, armed: true, count: 0, empty: 0, last: null, wait: 0, asked: new Set(), used: new WeakSet() };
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

  const mainFeed = grid => {
    const chips = [...grid.closest('ytd-browse').querySelectorAll(CHIPS)];
    return !chips.length || chips.some(chip => chip.hasAttribute('selected') && Boolean(chip.data) && chip.data.isSelected === true);
  };

  const homeGrid = () => {
    const grid = location.pathname === '/' ? document.querySelector(HOME_GRID) : null;
    return grid && grid.getClientRects().length ? grid : null;
  };

  const waitUntil = () => {
    let saved = 0;
    try {
      saved = Number(localStorage.getItem(WAIT_KEY)) || 0;
    } catch {
      saved = 0;
    }
    const latest = Date.now() + REFUSED_WAIT_MS;
    return Math.max(0, ...[saved, related.wait].filter(time => time <= latest));
  };

  const waitFor = time => {
    related.wait = Date.now() + time;
    try {
      localStorage.setItem(WAIT_KEY, String(related.wait));
    } catch {
    }
  };

  const refusal = text => Object.assign(new Error(text), { refused: true });

  const relatedTo = async video => {
    const response = await fetch('/watch?v=' + video, { credentials: 'same-origin', redirect: 'manual', signal: AbortSignal.timeout(RELATED_LIMIT_MS) });
    if (response.type === 'opaqueredirect' || REFUSED.includes(response.status)) throw refusal('YouTube refused the request');
    if (!response.ok) throw new Error('YouTube answered ' + response.status);
    const found = PAGE_DATA.exec(await response.text());
    if (!found) throw refusal('YouTube sent a page with no data');
    const results = get(JSON.parse(found[1]), RELATED);
    if (!Array.isArray(results)) return [];
    return results
      .flatMap(item => get(item, 'itemSectionRenderer.contents') || [item])
      .map(item => item && item.lockupViewModel)
      .filter(lockup => lockup && lockup.contentType === VIDEO_TYPE && videoOf(lockup))
      .map(lockup => ({ richItemRenderer: { content: { lockupViewModel: lockup } } }));
  };

  const videosIn = grid => {
    const found = new Set(contentsOf(grid).map(entryItem));
    for (const tile of grid.querySelectorAll('[data-lf-v],[data-lf-l]')) found.add(tile.getAttribute('data-lf-v')).add(tile.getAttribute('data-lf-l'));
    return found;
  };

  const newVideos = (entries, have) => {
    const probe = document.documentElement.appendChild(document.createElement('lf-probe'));
    const found = [];
    for (const entry of entries) {
      const lockup = lockupIn(entry.richItemRenderer);
      const video = videoOf(lockup);
      const channels = channelsOf(lockup);
      if (have.has(video) || !channels.length) continue;
      have.add(video);
      probe.setAttribute('data-lf-v', video);
      probe.setAttribute('data-lf-c', channels.join(' '));
      if (getComputedStyle(probe).display !== 'none') found.push(entry);
    }
    probe.remove();
    return found;
  };

  const addVideos = (grid, entries) => {
    const add = newVideos(entries, videosIn(grid));
    if (!add.length) return 0;
    const contents = contentsOf(grid).filter(entry => !entry || !entry.continuationItemRenderer).concat(add);
    grid.data = Object.assign({}, grid.data, { contents });
    if (contentsOf(grid).length !== contents.length) broken.add(grid);
    related.last = { data: grid.data, video: entryItem(add[add.length - 1]) };
    return add.length;
  };

  const mixStart = tile => {
    const found = MIX_START.exec(tile.getAttribute('data-lf-p') || '');
    return found ? found[1] : '';
  };

  const seedIn = tiles => {
    for (const startOf of [tile => tile.getAttribute('data-lf-v') || '', mixStart]) {
      for (const tile of tiles) {
        const video = startOf(tile);
        const data = VIDEO.test(video) && !related.asked.has(video) ? dataOf(tile) : null;
        if (data && !related.used.has(data) && tile.offsetHeight > 0) return { data, video };
      }
    }
    return null;
  };

  const lookUp = async (grid, seed) => {
    const data = grid.data;
    related.busy = true;
    related.armed = false;
    related.count++;
    related.used.add(seed.data);
    related.asked.add(seed.video);
    try {
      const entries = await relatedTo(seed.video);
      if (alive() && active() && homeGrid() === grid && grid.data === data && feedEnded(grid) && mainFeed(grid)) {
        related.empty = addVideos(grid, entries) ? 0 : related.empty + 1;
      }
    } catch (error) {
      waitFor(error && error.refused ? REFUSED_WAIT_MS : FAILED_WAIT_MS);
    }
    related.busy = false;
    checkSoon();
  };

  const drawn = (grid, tiles) => {
    const last = related.last;
    if (last && last.data === grid.data) {
      const tile = tiles.find(each => each.getAttribute('data-lf-v') === last.video);
      if (!tile || (!tile.offsetHeight && getComputedStyle(tile).display !== 'none')) return false;
    }
    related.last = null;
    return true;
  };

  const endState = (grid, tiles) => {
    if (broken.has(grid) || !mainFeed(grid)) return 'ended';
    if (related.busy) return 'loading';
    if (Date.now() < waitUntil()) return 'waiting';
    return related.count < RELATED_LIMIT && seedIn(tiles) ? 'more' : 'ended';
  };

  const lookUpAtEnd = (grid, tiles) => {
    if (document.hidden || !drawn(grid, tiles)) return;
    if (notice.host.getBoundingClientRect().top >= innerHeight) related.armed = true;
    else if (related.armed && related.empty < EMPTY_PAGES) {
      lookUp(grid, seedIn(tiles));
      showNotice(grid, 'loading', tiles);
    }
  };

  const refreshHome = () => {
    if (!alive()) return;
    const grid = document.querySelector(HOME_GRID);
    notice.refresh.disabled = true;
    notice.from = grid && grid.data;
    notice.until = Date.now() + REFRESH_LIMIT_MS;
    setTimeout(checkSoon, REFRESH_LIMIT_MS);
    checkSoon();
    const link = HOME_LINKS.map(selector => document.querySelector(selector)).find(Boolean);
    if (link) link.click();
    else location.reload();
  };

  const loadMore = () => {
    if (!alive()) return;
    if (notice.state === 'paused') resume();
    else if (notice.state === 'more') {
      related.armed = true;
      related.empty = 0;
      related.last = null;
    }
    checkSoon();
  };

  const part = (tag, css) => {
    const element = document.createElement(tag);
    element.style.cssText = css;
    return element;
  };

  const makeButton = (text, onPress) => {
    const button = part('button', 'height:36px;margin:0 4px;padding:0 16px;border:0;border-radius:18px;font:500 14px/36px Roboto,Arial,sans-serif;color:var(--yt-spec-text-primary,inherit);background:var(--yt-spec-badge-chip-background,rgba(128,128,128,.25));cursor:pointer');
    button.type = 'button';
    button.textContent = text;
    button.addEventListener('click', onPress);
    return button;
  };

  const makeNotice = () => {
    notice.host = part(NOTICE, 'display:block;box-sizing:border-box;width:100%;padding:32px 24px 48px;text-align:center;font-family:Roboto,Arial,sans-serif;color:var(--yt-spec-text-primary,inherit)');
    const status = part('div', 'margin:0 0 16px');
    status.setAttribute('role', 'status');
    notice.title = part('div', 'font-size:16px;line-height:22px;font-weight:500');
    notice.text = part('div', 'margin-top:4px;font-size:14px;line-height:20px;color:var(--yt-spec-text-secondary,inherit)');
    notice.more = makeButton('Load more', loadMore);
    notice.refresh = makeButton('Refresh Home', refreshHome);
    status.append(notice.title, notice.text);
    notice.host.append(status, notice.more, notice.refresh);
  };

  const setText = (element, text) => {
    if (element.textContent !== text) element.textContent = text;
  };

  const hideNotice = () => {
    notice.state = '';
    if (notice.host) notice.host.remove();
  };

  const wordsFor = state => {
    if (state === 'paused') return ['Paused', 'The last ' + EMPTY_PAGES + ' pages from YouTube added nothing that livefly shows.'];
    if (state === 'loading') return ['Loading related videos…', 'YouTube sent no more videos for Home. livefly gets videos related to the ones here.'];
    if (state === 'waiting') {
      const time = new Date(waitUntil()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return ['End of the feed', 'livefly could not get related videos from YouTube. It does not ask again before ' + time + '.'];
    }
    if (state === 'more') {
      const text = related.empty < EMPTY_PAGES ? 'livefly adds videos related to the ones here when you reach the end.' : 'The last ' + EMPTY_PAGES + ' lists of related videos had nothing new.';
      return ['End of the feed', 'YouTube sent no more videos for Home. ' + text];
    }
    return ['End of the feed', related.count >= RELATED_LIMIT ? 'livefly added related videos and stops here for this visit.' : 'YouTube sent no more videos.'];
  };

  const refreshing = grid => {
    if (!notice.from || (notice.from === grid.data && Date.now() < notice.until)) return Boolean(notice.from);
    notice.from = null;
    return false;
  };

  const showNotice = (grid, state, tiles) => {
    if (!notice.host) makeNotice();
    const hidden = tiles.filter(tile => getComputedStyle(tile).display === 'none').length;
    const count = hidden ? ' livefly hides ' + hidden + ' of the ' + tiles.length + ' items here.' : '';
    const [title, text] = wordsFor(state);
    const busy = refreshing(grid);
    notice.state = state;
    setText(notice.title, title);
    setText(notice.text, text + count);
    notice.more.hidden = state !== 'paused' && state !== 'more';
    notice.more.disabled = busy;
    notice.refresh.hidden = state === 'paused' || state === 'loading';
    notice.refresh.disabled = busy;
    setText(notice.refresh, busy ? 'Loading…' : 'Refresh Home');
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
    const grid = homeGrid();
    if (!grid) return;
    if (paging.held && (!grid.contains(paging.held) || addedVisible(paging.held))) resume();
    const tiles = [...grid.querySelectorAll(GRID_TILES)];
    const state = paging.held ? 'paused' : tiles.length && feedEnded(grid) ? endState(grid, tiles) : '';
    if (!state) {
      hideNotice();
      return;
    }
    showNotice(grid, state, tiles);
    if (state === 'more' && !refreshing(grid)) lookUpAtEnd(grid, tiles);
  };

  const checkSoon = () => {
    if (alive() && !timer) timer = setTimeout(check, CHECK_MS);
  };

  const onScroll = () => {
    if (!related.busy) related.armed = true;
    checkSoon();
  };

  const onNavigate = () => {
    if (!related.busy) related.armed = true;
    related.count = 0;
    related.empty = 0;
    related.last = null;
    related.asked.clear();
    checkSoon();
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
  document.addEventListener('yt-navigate-finish', onNavigate);
  document.addEventListener('visibilitychange', checkSoon);
  window.addEventListener('scroll', onScroll, { passive: true });
  checkSoon();
})();
