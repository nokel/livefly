(function (root) {
  const LF = root.LF;
  const core = LF && LF.core;
  if (!core || !core.isTop || core.host !== LF.YT_HOST) return;
  if (LF.youtube && LF.youtube.build === LF.BUILD) return;
  if (LF.youtube && LF.youtube.dispose) LF.youtube.dispose();

  const EVENT = 'livefly-youtube';
  const LINK = /^\/(?:watch\?v=([A-Za-z0-9_-]{11})(?![^#]*[?&]list=)(?:&|$)|shorts\/([A-Za-z0-9_-]{11})$)/;

  const linkedVideo = tile => {
    for (const link of tile.querySelectorAll('a[href]')) {
      const found = LINK.exec(link.getAttribute('href'));
      if (found) return found[1] || found[2];
    }
    return '';
  };

  const markLink = tile => {
    const id = linkedVideo(tile);
    if (id && tile.getAttribute('data-lf-l') !== id) tile.setAttribute('data-lf-l', id);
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

  const videoOf = element => {
    if (!element || element.nodeType !== 1 || !LF.dom.matchesSafe(element, LF.YT_TILE)) return null;
    const mark = element.getAttribute('data-lf-v') || '';
    const id = LF.YT_VIDEO.test(mark) ? mark : linkedVideo(element);
    if (!id) return null;
    const title = element.querySelector('h3[title], h3 [title]');
    return { kind: 'video', id, name: title ? title.getAttribute('title') : '' };
  };

  const apply = async op => {
    const before = core.site.yt;
    const result = LF.ytApply(before, op, Date.now());
    if (result.full) {
      LF.popups.notice('livefly keeps at most ' + (result.full === 'videos' ? LF.MAX_YT_VIDEOS + ' hidden videos' : LF.MAX_YT_CHANNELS + ' hidden channels') + ' on YouTube. Show some again in the livefly toolbar popup first.');
      return false;
    }
    if (JSON.stringify(result.yt) === JSON.stringify(before)) return true;
    core.site.yt = result.yt;
    core.sync();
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
    if (data.kind === 'channel' && data.channel) add.push({ kind: 'channel', id: data.channel.id, name: data.channel.name });
    apply({ add });
  };

  document.addEventListener(EVENT, onChoice);

  LF.youtube = {
    build: LF.BUILD,
    videoOf,
    apply,
    dispose: () => {
      document.removeEventListener(EVENT, onChoice);
      observer.disconnect();
    }
  };
})(globalThis);
