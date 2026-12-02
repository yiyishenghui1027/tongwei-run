const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const C = require('../dist/game-core.js');
const html = fs.readFileSync(require.resolve('../dist/index.html'), 'utf8');
const source = fs.readFileSync(require.resolve('../dist/game.js'), 'utf8');

function boot({ cacheAvailable = true, muted = false, blockAudio = false, bufferedAudio = false, wechat = false } = {}) {
  const refs = {}, events = {}, documentEvents = {}, idle = [], storage = new Map();
  if (muted) storage.set('tongwei-run-muted', '1');
  let state, raf, paints = 0;
  const drawn = [];
  function classList() {
    const values = new Set();
    return { add: (...items) => items.forEach(x => values.add(x)), remove: (...items) => items.forEach(x => values.delete(x)), toggle(x, on) { if (on) values.add(x); else values.delete(x); } };
  }
  const context = new Proxy({}, { get(o, k) { return o[k] ||= (...args) => { if (k === 'clearRect') paints++; if (k === 'drawImage') drawn.push(args[0]); }; } });
  for (const match of html.matchAll(/<([\w-]+)\s+([^>]*\bid="([^"]+)"[^>]*)>/g)) {
    const attrs = Object.fromEntries([...match[2].matchAll(/([\w-]+)="([^"]*)"/g)].map(x => [x[1], x[2]]));
    const handlers = {};
    refs[match[3]] = {
      attrs, handlers, dataset: { src: attrs['data-src'] }, disabled: /\bdisabled\b/.test(match[2]),
      open: false, textContent: '', firstChild: { nodeValue: '' }, classList: classList(), parentElement: { classList: classList() },
      getAttribute: k => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v; },
      addEventListener: (k, f) => { handlers[k] = f; }, setPointerCapture() {},
      showModal() { this.open = true; }, close() { this.open = false; },
      get src() { return attrs.src; }, set src(v) { attrs.src = v; },
      getBoundingClientRect: () => ({ width: 390, height: 378, left: 0, top: 0, right: 390, bottom: 378 })
    };
  }
  const portrait = refs.portraitSource;
  Object.assign(portrait, { complete: false, naturalWidth: 0, width: 192, height: 189, decode: () => Promise.resolve() });
  const music = refs.backgroundMusic;
  Object.assign(music, { paused: true, plays: 0, pauses: 0, error: null,
    play() { this.plays++; if (blockAudio) return Promise.reject(new Error('NotAllowedError')); this.paused = false; return Promise.resolve(); },
    pause() { this.pauses++; this.paused = true; }, load() { this.error = null; }
  });
  refs.game.getContext = () => context;
  const touchControls = { handlers: {}, addEventListener(k, f) { this.handlers[k] = f; } };
  const document = { hidden: false, getElementById: id => refs[id],
    querySelector: selector => selector === '.touch-controls' ? touchControls : { classList: classList() },
    addEventListener: (k, f) => { documentEvents[k] = f; },
    createElement: () => ({ width: 0, height: 0, getContext: () => cacheAvailable ? context : null }) };
  const window = { navigator: { userAgent: wechat ? 'iPhone MicroMessenger/8.0' : 'TestBrowser' }, devicePixelRatio: 3, RunnerCore: { ...C, createState() { return state = C.createState(); } },
    addEventListener: (k, f) => { events[k] = f; }, requestIdleCallback: f => idle.push(f) };
  const sources = [], contexts = [];
  let finishDownload, failDownload, downloads = 0;
  if (bufferedAudio) window.AudioContext = class {
    constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; contexts.push(this); }
    addEventListener(k, f) { this[k] = f; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    decodeAudioData() { return Promise.resolve({ duration: 178 }); }
    createGain() { return { gain: {}, connect() {}, disconnect() {} }; }
    createBufferSource() {
      const node = { connect() {}, disconnect() {}, start(when, offset) { this.offset = offset; }, stop() { this.stopped = true; } };
      sources.push(node); return node;
    }
  };
  vm.runInNewContext(source, { window, document, ResizeObserver: class { observe() {} }, Math,
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    fetch: () => { downloads++; return new Promise((resolve, reject) => {
      finishDownload = () => resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });
      failDownload = () => reject(new Error('offline'));
    }); },
    requestAnimationFrame: f => { raf = f; }, setTimeout: f => idle.push(f) });
  return { sources, contexts, get downloads() { return downloads; },
    async finishDownload(fail = false) { if (fail) failDownload(); else finishDownload(); for(let i=0;i<12;i++) await Promise.resolve(); },
    refs, music, portrait, events, documentEvents, document, drawn, storage, idle, touchControls,
    get state() { return state; }, get paints() { return paints; },
    async load() { portrait.complete = true; portrait.naturalWidth = 192; await portrait.onload(); },
    click(id) { refs[id].handlers.click(); }, frame(ts) { raf(ts); }
  };
}

(async () => {
  const g = boot();
  assert.equal(g.refs.startButton.disabled, true);
  assert.ok(g.portrait.src.startsWith('data:image/png;base64,'), 'Portrait must not require its own network request');
  const bytes = Buffer.from(g.portrait.src.split(',')[1], 'base64');
  assert.ok(bytes.length < 60000, 'Embedded portrait stays lightweight');
  assert.ok(bytes.readUInt32BE(16) <= 192 && bytes.readUInt32BE(20) <= 192);
  assert.equal(g.music.getAttribute('preload'), 'none', 'Music does not compete with initial loading');
  assert.equal(g.refs.lossPoster.getAttribute('src'), null, 'Poster is deferred');
  g.click('startButton'); assert.equal(g.state.mode, 'ready'); assert.equal(g.music.plays, 0);
  await g.load(); assert.equal(g.refs.startButton.disabled, false);
  g.click('startButton'); assert.equal(g.state.mode, 'running'); assert.equal(g.music.plays, 1);
  g.idle.forEach(f => f()); assert.equal(g.refs.lossPoster.src, 'assets/game-over-mobile.jpg');
  g.click('soundButton'); assert.equal(g.music.paused, true); assert.equal(g.storage.get('tongwei-run-muted'), '1');
  g.click('soundButton'); assert.equal(g.music.paused, false);
  g.click('pauseButton'); assert.equal(g.state.mode, 'paused'); assert.equal(g.music.paused, true);
  g.click('pauseButton'); assert.equal(g.state.mode, 'running'); assert.equal(g.music.paused, false);
  g.refs.duckButton.handlers.pointerdown({ preventDefault() {}, pointerId: 1, button: 0 });
  assert.equal(g.state.ducking, true);
  g.events.blur();
  assert.equal(g.state.ducking, false, 'Focus changes release held controls');
  assert.equal(g.state.mode, 'running');
  assert.equal(g.music.paused, false, 'Focus changes in a visible tab keep music playing');
  g.document.hidden = true; g.documentEvents.visibilitychange();
  assert.equal(g.state.ducking, false); assert.equal(g.state.mode, 'paused'); assert.equal(g.music.paused, true);
  g.document.hidden = false; g.documentEvents.visibilitychange();
  assert.equal(g.music.paused, true, 'Returning to a paused game waits for the player');

  const lowMemory = boot({ cacheAvailable: false });
  await lowMemory.load(); lowMemory.click('startButton'); lowMemory.frame(20);
  assert.ok(lowMemory.drawn.includes(lowMemory.portrait), 'Face still draws if a sprite canvas cannot be allocated');
  lowMemory.state.obstacles = [{ type: 'cactus', x: lowMemory.state.x - 10, w: 31, h: 55 }];
  lowMemory.music.currentTime = 4;
  lowMemory.frame(40); assert.equal(lowMemory.state.mode, 'over');
  assert.equal(lowMemory.music.paused, false, 'Collision keeps music playing in the results dialog');
  assert.equal(lowMemory.refs.lossDialog.open, true); assert.ok(lowMemory.refs.lossPoster.src);
  for (let t = 60; t <= 1800; t += 20) lowMemory.frame(t);
  const settledPaints = lowMemory.paints;
  for (let t = 1820; t <= 2400; t += 20) lowMemory.frame(t);
  assert.equal(lowMemory.paints, settledPaints, 'Finished game stops repainting');
  lowMemory.click('retryButton'); assert.equal(lowMemory.refs.lossDialog.open, false); assert.equal(lowMemory.music.paused, false);
  assert.equal(lowMemory.music.plays, 1, 'Retry keeps the active audio stream');
  assert.equal(lowMemory.music.currentTime, 4, 'Retry keeps the current playback position');

  g.click('pauseButton');
  g.music.paused = true; g.music.error = { code: 2 }; g.music.currentTime = 8;
  g.events.online();
  assert.equal(g.music.paused, false, 'Network recovery resumes interrupted audio');
  assert.equal(g.music.currentTime, 8, 'Network recovery keeps the current playback position');

  const touch = boot(); await touch.load(); touch.click('startButton');
  for (const surface of [touch.refs.arena, touch.touchControls]) {
    for (const type of ['contextmenu', 'selectstart']) {
      let prevented = false;
      surface.handlers[type]({ preventDefault() { prevented = true; } });
      assert.ok(prevented, `${type} is cancelled on the game controls`);
    }
  }
  assert.equal(touch.documentEvents.contextmenu, undefined, 'The rest of the page keeps its menus');
  const pointer = (pointerId, button = 0) => ({ pointerId, button, preventDefault() {} });
  const jump = touch.refs.jumpButton.handlers;
  jump.pointerdown(pointer(3, 2)); assert.equal(touch.state.holdingJump, false);
  jump.pointerdown(pointer(3)); assert.equal(touch.state.holdingJump, true);
  jump.pointercancel(pointer(4)); assert.equal(touch.state.holdingJump, true);
  jump.lostpointercapture(pointer(3)); assert.equal(touch.state.holdingJump, false);
  const duck = touch.refs.duckButton.handlers;
  duck.pointerdown(pointer(5)); assert.equal(touch.state.ducking, true);
  duck.pointerup(pointer(6)); assert.equal(touch.state.ducking, true);
  duck.pointerup(pointer(5)); assert.equal(touch.state.ducking, false);

  const distances = [];
  for (const hz of [60, 120]) {
    const g = boot(); await g.load(); g.click('startButton'); g.state.spawnIn = 1e6;
    for (let i = 0; i <= hz; i++) g.frame(i * 1000 / hz);
    assert.ok(g.paints <= 61, 'High refresh screens do not cause duplicate rendering work');
    distances.push(g.state.distance);
  }
  assert.ok(Math.abs(distances[0] - distances[1]) / distances[0] < .02, 'Refresh rate must not change game speed');

  const buffered = boot({ bufferedAudio: true }); await buffered.load(); buffered.click('startButton');
  assert.equal(buffered.downloads, 1);
  assert.equal(buffered.music.plays, 0, 'No network streaming alongside buffered playback');
  buffered.documentEvents.pointerdown(); buffered.documentEvents.keydown();
  assert.equal(buffered.downloads, 1, 'Repeated gestures share one download');
  buffered.click('pauseButton'); await buffered.finishDownload();
  assert.equal(buffered.sources.length, 0, 'Download completion cannot unpause the game');
  buffered.click('pauseButton');
  assert.equal(buffered.sources.length, 1); assert.equal(buffered.sources[0].loop, true);
  buffered.contexts[0].currentTime = 12;
  buffered.click('pauseButton'); assert.equal(buffered.sources[0].stopped, true);
  buffered.click('pauseButton'); assert.equal(buffered.sources[1].offset, 12, 'Resume preserves buffered position');
  buffered.click('retryButton'); assert.equal(buffered.sources.length, 2, 'Retry does not restart music');
  buffered.contexts[0].state = 'interrupted'; buffered.contexts[0].statechange();
  assert.equal(buffered.contexts[0].state, 'running', 'OS interruption resumes the shared context');
  buffered.click('soundButton'); assert.equal(buffered.sources[1].stopped, true);
  buffered.documentEvents.pointerdown(); assert.equal(buffered.sources.length, 2, 'Gestures cannot bypass mute');
  buffered.click('soundButton'); assert.equal(buffered.downloads, 1, 'Cached track needs no further network requests');
  const failedDownload = boot({ bufferedAudio: true }); await failedDownload.load(); failedDownload.click('startButton');
  await failedDownload.finishDownload(true);
  assert.equal(failedDownload.music.plays, 1, 'Failed download falls back without stopping gameplay');
  assert.equal(failedDownload.state.mode, 'running');

  const wx = boot({ wechat: true, bufferedAudio: true }); await wx.load();
  wx.documentEvents.WeixinJSBridgeReady(); assert.equal(wx.music.plays, 0, 'Bridge does not autoplay before starting');
  wx.click('startButton');
  assert.equal(wx.music.plays, 1, 'WeChat plays native audio synchronously during start tap');
  assert.equal(wx.downloads, 0, 'WeChat does not wait for a complete fetch/decode');
  assert.equal(wx.contexts.length, 0, 'WeChat does not create a competing audio context');
  for(let i=0;i<6;i++) await Promise.resolve();
  wx.music.paused=true; wx.documentEvents.touchend();
  assert.equal(wx.music.plays, 2, 'Touch release recovers native audio');
  for(let i=0;i<6;i++) await Promise.resolve();
  wx.click('pauseButton'); wx.documentEvents.WeixinJSBridgeReady();
  assert.equal(wx.music.paused, true, 'Bridge honors manual pause');
  wx.click('pauseButton'); for(let i=0;i<6;i++) await Promise.resolve();
  wx.click('soundButton'); wx.documentEvents.touchend(); wx.documentEvents.WeixinJSBridgeReady();
  assert.equal(wx.music.paused, true, 'Touch and bridge honor mute');
  const wxBlocked = boot({ wechat: true, bufferedAudio: true, blockAudio: true }); await wxBlocked.load();
  wxBlocked.click('startButton'); for(let i=0;i<6;i++) await Promise.resolve();
  assert.equal(wxBlocked.refs.soundButton.attrs['aria-label'], '点击恢复背景音乐');
  wxBlocked.click('soundButton'); assert.equal(wxBlocked.music.plays, 2, 'Blocked sound button retries without toggling mute');

  const blocked = boot({ blockAudio: true }); await blocked.load(); blocked.click('startButton');
  await Promise.resolve(); await Promise.resolve();
  assert.equal(blocked.state.mode, 'running', 'An audio restriction cannot stop the game');
  const muted = boot({ muted: true }); await muted.load(); muted.click('startButton'); assert.equal(muted.music.plays, 0);
  const retry = boot(); retry.portrait.onerror(); assert.equal(retry.refs.startButton.disabled, false);
  retry.click('startButton'); assert.equal(retry.refs.startButton.disabled, true);
  await retry.load(); retry.click('startButton'); assert.equal(retry.state.mode, 'running');
  console.log('Runtime checks passed: embedded face, loading/retry, low-memory fallback, music controls, visibility, touch release and 60/120 Hz timing.');
})().catch(error => { console.error(error); process.exitCode = 1; });
