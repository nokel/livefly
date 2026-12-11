(function (root) {
  const LF = root.LF;
  if (!LF || (LF.core && LF.core.build === LF.BUILD)) return;
  if (!/^https?:$/.test(location.protocol)) return;
  const host = LF.siteKey(location.hostname);
  if (!host) return;

  const isTop = root === root.top;
  const HOOKED_EVENTS = [
    'pointerdown', 'pointermove', 'pointerup', 'pointercancel',
    'mousedown', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu',
    'keydown', 'keyup', 'keypress'
  ];

  if (LF.core && LF.core.dispose) LF.core.dispose();

  const core = (LF.core = {
    build: LF.BUILD,
    host,
    isTop,
    key: LF.storageKey(host),
    site: LF.emptySite(),
    layout: LF.normalizeLayout(null),
    renderSite: null,
    paused: false,
    ready: false,
    readyPromise: null,
    resolveReady: null,
    applied: [],
    extra: new Set(),
    eventHook: null,
    editorHook: null,
    fallback: null
  });

  core.readyPromise = new Promise(resolve => {
    core.resolveReady = resolve;
  });

  core.dispose = () => {
    core.setEventHook(null);
    core.scroll.stop();
    for (const type of GESTURE_EVENTS) root.removeEventListener(type, onGesture, GESTURE_OPTIONS);
    core.editorHook = null;
    const editor = LF.editor;
    if (editor && editor.state && editor.state.active) {
      try {
        editor.close();
      } catch {
      }
    }
  };

  const isAlive = () => {
    try {
      return Boolean(chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  };

  const desired = boost => {
    if (core.paused) return [];
    const site = core.renderSite || core.site;
    const sheets = LF.compile(site, { top: isTop, path: location.pathname, boost });
    const youtube = isTop && site.enabled !== false ? LF.compileYouTube(core.site.yt) : '';
    if (youtube) sheets.push(youtube);
    for (const css of core.extra) sheets.push(css);
    return sheets;
  };

  const setFallback = text => {
    try {
      if (!text) {
        if (core.fallback) {
          core.fallback.replaceSync('');
          document.adoptedStyleSheets = document.adoptedStyleSheets.filter(sheet => sheet !== core.fallback);
        }
        return;
      }
      if (!core.fallback) core.fallback = new CSSStyleSheet();
      core.fallback.replaceSync(text);
      if (!document.adoptedStyleSheets.includes(core.fallback)) {
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, core.fallback];
      }
    } catch {
    }
  };

  const runSync = async () => {
    if (!isAlive()) return;
    const want = desired(false);
    const add = want.filter(css => !core.applied.includes(css));
    const remove = core.applied.filter(css => !want.includes(css));
    if (!add.length && !remove.length) {
      if (want.every(css => core.applied.includes(css))) setFallback('');
      return;
    }
    if (add.length) setFallback(desired(true).join('\n'));
    const response = await LF.send({ t: 'css', add, remove });
    if (response && response.added && response.removed) {
      add.forEach((css, index) => {
        if (response.added[index]) core.applied.push(css);
      });
      remove.forEach((css, index) => {
        const at = core.applied.indexOf(css);
        if (response.removed[index] && at !== -1) core.applied.splice(at, 1);
      });
    }
    if (want.every(css => core.applied.includes(css))) setFallback('');
  };

  let running = null;
  let dirty = false;

  core.sync = () => {
    dirty = true;
    if (running) return running;
    running = (async () => {
      try {
        while (dirty) {
          dirty = false;
          await runSync();
        }
      } finally {
        running = null;
      }
    })();
    return running;
  };

  const eventListener = event => {
    const hook = core.eventHook;
    if (hook && hook(event)) event.stopImmediatePropagation();
  };

  core.setEventHook = hook => {
    const had = Boolean(core.eventHook);
    core.eventHook = hook || null;
    if (hook && !had) for (const type of HOOKED_EVENTS) root.addEventListener(type, eventListener, true);
    if (!hook && had) for (const type of HOOKED_EVENTS) root.removeEventListener(type, eventListener, true);
  };

  const report = () => {
    if (isTop) LF.send({ t: 'status', count: core.paused ? 0 : LF.countActive(core.site) });
  };

  const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);
  const INPUT_EVENTS = ['pointerdown', 'click', 'keydown'];
  const TRY_EVENTS = ['wheel', 'touchmove', 'keydown'];
  const DIALOGS = 'dialog[open],[aria-modal="true"]';
  const DIALOG_ATTRIBUTES = ['open', 'aria-modal', 'class', 'style', 'hidden'];
  const USER_MS = 2000;
  const CHECK_MS = 100;
  const TRY_MS = 250;
  const SETTLE_ROUNDS = 8;
  const MAX_OPEN_STATES = 32;
  const GESTURE_EVENTS = ['wheel', 'touchstart', 'touchmove'];
  const GESTURE_OPTIONS = { capture: true, passive: true };

  const scroll = (core.scroll = {
    css: '',
    kinds: [],
    steadyX: false,
    open: new Set(),
    dialogs: new WeakMap(),
    held: false,
    heldAt: -Infinity,
    touch: null,
    input: -Infinity,
    moved: -Infinity,
    body: null,
    timer: 0,
    tryTimer: 0,
    watchTimer: 0,
    busy: false,
    again: false,
    check: () => {},
    schedule: () => {},
    stop: () => {}
  });

  const userDialogShown = () => {
    const now = root.performance.now();
    let shown = false;
    for (const element of LF.dom.qsa(DIALOGS)) {
      if (!LF.dom.isShown(element)) {
        scroll.dialogs.delete(element);
        continue;
      }
      if (!scroll.dialogs.has(element)) scroll.dialogs.set(element, now - scroll.input <= USER_MS);
      if (scroll.dialogs.get(element)) shown = true;
    }
    scroll.held = shown;
    scroll.heldAt = now;
    return shown;
  };

  const gestureDeltas = event => {
    if (event.type === 'wheel') return event.ctrlKey || event.metaKey ? null : [event.deltaX, event.deltaY];
    const last = scroll.touch;
    const point = event.touches[0];
    scroll.touch = point ? { x: point.clientX, y: point.clientY } : null;
    if (event.type !== 'touchmove' || event.touches.length !== 1 || !last) return null;
    return [last.x - point.clientX, last.y - point.clientY];
  };

  const onGesture = event => {
    if (!event.isTrusted) return;
    const deltas = gestureDeltas(event);
    if (!deltas || !core.ready || core.paused || LF.scrollMode(core.site) !== 'wheel') return;
    if (!LF.dom.pageTakesScroll(event.composedPath(), deltas[0], deltas[1])) return;
    if (root.performance.now() - scroll.heldAt > CHECK_MS ? userDialogShown() : scroll.held) return;
    event.stopImmediatePropagation();
  };

  if (isTop) for (const type of GESTURE_EVENTS) root.addEventListener(type, onGesture, GESTURE_OPTIONS);

  const startScroll = () => {
    const plan = () => {
      const none = { kinds: [], top: 0, left: 0 };
      if (!core.ready || core.paused || LF.scrollMode(core.site) === 'off') return none;
      if (userDialogShown()) return none;
      const signature = LF.dom.rootSignature();
      if (scroll.kinds.length && scroll.open.has(signature)) return none;
      const lock = LF.dom.scrollLock(scroll.steadyX);
      if (!scroll.kinds.length) {
        if (lock.steadyX) scroll.steadyX = true;
        if (lock.kinds.length) scroll.open.delete(signature);
        else {
          if (scroll.open.size >= MAX_OPEN_STATES) scroll.open.clear();
          scroll.open.add(signature);
        }
      }
      lock.kinds = Array.from(new Set(scroll.kinds.concat(lock.kinds)));
      return lock;
    };

    const keepPlace = lock => {
      if ((lock.top || lock.left) && !root.scrollY && !root.scrollX) root.scrollTo({ top: lock.top, left: lock.left, behavior: 'instant' });
    };

    const settle = async () => {
      for (let round = 0; round < SETTLE_ROUNDS; round++) {
        const next = plan();
        const css = LF.scrollCss(next.kinds);
        scroll.kinds = next.kinds;
        if (css === scroll.css) return;
        if (scroll.css) core.extra.delete(scroll.css);
        if (css) core.extra.add(css);
        scroll.css = css;
        const synced = core.sync();
        keepPlace(next);
        await synced;
        keepPlace(next);
      }
    };

    scroll.check = async () => {
      if (scroll.busy) {
        scroll.again = true;
        return;
      }
      scroll.busy = true;
      try {
        do {
          scroll.again = false;
          await settle();
        } while (scroll.again);
      } finally {
        scroll.busy = false;
      }
    };

    scroll.schedule = () => {
      if (scroll.timer) return;
      scroll.timer = root.setTimeout(() => {
        scroll.timer = 0;
        scroll.check();
      }, CHECK_MS);
    };

    const sizes = new ResizeObserver(scroll.schedule);
    const light = new MutationObserver(() => {
      if (document.body !== scroll.body) attach();
      scroll.schedule();
    });
    const watch = new MutationObserver(scroll.schedule);

    const attach = () => {
      light.disconnect();
      sizes.disconnect();
      scroll.body = document.body;
      const options = { attributes: true, childList: true };
      light.observe(document.documentElement || document, options);
      if (scroll.body) {
        light.observe(scroll.body, options);
        sizes.observe(scroll.body);
      }
      scroll.schedule();
    };

    const onInput = event => {
      if (!event.isTrusted || (event.type === 'keydown' && SCROLL_KEYS.has(event.key))) return;
      userDialogShown();
      scroll.input = root.performance.now();
      if (!scroll.watchTimer) {
        watch.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: DIALOG_ATTRIBUTES });
      }
      root.clearTimeout(scroll.watchTimer);
      scroll.watchTimer = root.setTimeout(() => {
        scroll.watchTimer = 0;
        watch.disconnect();
      }, USER_MS);
    };

    const onMoved = () => {
      scroll.moved = root.performance.now();
    };

    const onTry = event => {
      if (!event.isTrusted || scroll.tryTimer) return;
      if (event.type === 'keydown' && !SCROLL_KEYS.has(event.key) && event.key !== ' ') return;
      const at = root.performance.now();
      scroll.tryTimer = root.setTimeout(() => {
        scroll.tryTimer = 0;
        if (scroll.moved < at) scroll.check();
      }, TRY_MS);
    };

    const passive = { capture: true, passive: true };
    for (const type of INPUT_EVENTS) root.addEventListener(type, onInput, passive);
    for (const type of TRY_EVENTS) root.addEventListener(type, onTry, passive);
    root.addEventListener('scroll', onMoved, passive);
    root.addEventListener('resize', scroll.schedule);
    root.addEventListener('load', scroll.schedule);
    document.addEventListener('DOMContentLoaded', attach);

    scroll.stop = () => {
      light.disconnect();
      sizes.disconnect();
      watch.disconnect();
      for (const type of INPUT_EVENTS) root.removeEventListener(type, onInput, passive);
      for (const type of TRY_EVENTS) root.removeEventListener(type, onTry, passive);
      root.removeEventListener('scroll', onMoved, passive);
      root.removeEventListener('resize', scroll.schedule);
      root.removeEventListener('load', scroll.schedule);
      document.removeEventListener('DOMContentLoaded', attach);
      for (const name of ['timer', 'tryTimer', 'watchTimer']) root.clearTimeout(scroll[name]);
      scroll.check = async () => {};
      scroll.schedule = () => {};
    };

    attach();
  };

  const loadSite = raw => LF.prepareCss(LF.normalizeSite(raw));

  const checkBackground = async () => {
    const reply = await LF.send({ t: 'hello' });
    core.background = (reply && reply.build) || '';
    if (isTop && core.background !== LF.BUILD && LF.hasContent(core.site)) {
      LF.popups.notice('livefly was updated but its background part is still the old version. Open the browser extensions page and reload livefly.');
    }
  };

  const boot = async () => {
    let data = {};
    try {
      data = await chrome.storage.local.get([core.key, LF.SETTINGS_KEY, LF.LAYOUT_KEY]);
    } catch {
    }
    core.site = loadSite(data[core.key]);
    core.layout = LF.normalizeLayout(data[LF.LAYOUT_KEY]);
    core.paused = Boolean(data[LF.SETTINGS_KEY] && data[LF.SETTINGS_KEY].paused);
    core.ready = true;
    core.resolveReady();
    core.sync();
    if (isTop) startScroll();
    LF.popups.update(core.site);
    report();
    checkBackground();
  };

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !isAlive()) return;
    if (changes[LF.LAYOUT_KEY]) core.layout = LF.normalizeLayout(changes[LF.LAYOUT_KEY].newValue);
    if (changes[LF.SETTINGS_KEY]) {
      const value = changes[LF.SETTINGS_KEY].newValue;
      core.paused = Boolean(value && value.paused);
    }
    if (changes[core.key]) {
      core.site = loadSite(changes[core.key].newValue);
      if (core.editorHook && core.editorHook.externalChange) core.editorHook.externalChange(core.site);
    }
    if (changes[core.key] || changes[LF.SETTINGS_KEY]) {
      core.sync();
      core.scroll.check();
      LF.popups.update(core.site);
      report();
    }
  });

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (!message || typeof message.t !== 'string') return false;
    switch (message.t) {
      case 'ping':
        respond({
          ok: true,
          build: LF.BUILD,
          host,
          isTop,
          editing: Boolean(core.editorHook),
          enabled: core.site.enabled,
          paused: core.paused,
          rules: core.site.rules.length,
          popups: core.site.popups.length
        });
        return false;
      case 'editor:toggle':
        if (!isTop) return false;
        if (LF.editor && LF.editor.build === LF.BUILD) {
          LF.editor.toggle();
          respond({ loaded: true });
        } else {
          respond({ loaded: false });
        }
        return false;
      case 'record:arm':
        LF.popups.arm({ banner: Boolean(message.banner) });
        respond({ ok: true });
        return false;
      case 'record:disarm':
        LF.popups.disarm(message.result || null);
        respond({ ok: true });
        return false;
      default:
        return false;
    }
  });

  let lastPath = location.pathname;
  const onNavigate = () => {
    if (location.pathname === lastPath) return;
    lastPath = location.pathname;
    core.sync();
  };
  if (root.navigation && root.navigation.addEventListener) {
    root.navigation.addEventListener('currententrychange', onNavigate);
  }
  root.addEventListener('popstate', onNavigate);

  boot();
})(globalThis);
