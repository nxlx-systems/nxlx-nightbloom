// Nightbloom No.01 standalone: one straight line, drawn on this device and offline once installed.
// Source (Solo, Duo or the camera), in brightness > Nightbloom.Trails >
// Nightbloom.Colour, the only place colour is decided and the output. There is one feedback loop, one key and one Colour.
'use strict';
(function () {
  const $ = id => document.getElementById(id);
  const ISF = '../isf/';
  // inside the NXLX Android or iOS app: the shell is already full screen, keeps the files and brings MIDI
  const SHELL = /NXLXMothlight\//.test(navigator.userAgent);
  // The synth (Solo or Duo), the camera and NDI in. The synth's two kinds share one panel, Osc (D64): Solo has one
  // page, Duo three (A, B and Mix), picked inside the panel, so the tab row is the same for every source
  const SOURCES = {
    osc:     { name: 'Solo', synth: true, file: 'mothlight-solo.fs', clock: 'rate', period: 100, pages: [
      { label: 'Osc', longs: ['gen.wave', 'gen.form', 'gen.shape', 'gen.around'], floats: ['gen.rate', 'gen.bands', 'gen.angle', 'gen.bend', 'gen.glow'] }] },
    modular: { name: 'Duo', synth: true, file: 'mothlight-duo.fs', clock: null, pages: [
      { label: 'A', longs: ['gen.a_wave', 'gen.a_form'], floats: ['gen.a_rate', 'gen.a_freq', 'gen.a_angle'] },
      { label: 'B', longs: ['gen.b_wave', 'gen.b_form'], floats: ['gen.b_rate', 'gen.b_freq', 'gen.b_angle'] },
      { label: 'Mix', longs: ['gen.mix_mode', 'gen.shape_kind'], floats: ['gen.mix_amt', 'gen.a_fm', 'gen.shape_size', 'gen.shape_soft'] }] },
    camera:  { name: 'Camera', panel: 'Camera', pages: [] }
  };
  // NDI in (the iOS app, where it is built in): a picture from another NDI source on the network, used like the camera
  if (window.nxNdiIn) SOURCES.ndi = { name: 'NDI', panel: 'NDI', pages: [] };
  const PARTS = ['A', 'B', 'Mix'];
  const CROSSFADE = 2;   // seconds, between sources
  const FADE = 2;        // seconds, Fade out
  const LFO_PAGES = [
    { label: 'LFO', longs: ['rig.lfo1_to', 'rig.lfo1_shape', 'rig.lfo2_to', 'rig.lfo2_shape'], floats: ['rig.lfo1_rate', 'rig.lfo1_depth', 'rig.lfo2_rate', 'rig.lfo2_depth'] }
  ];
  const DRIFT_PAGES = [
    { label: 'Trails', longs: ['drift.keyinto', 'drift.edges', 'drift.delaystyle'], floats: ['drift.feed', 'drift.key', 'drift.sharpen', 'drift.frames', 'drift.echotime', 'drift.echo'] },
    { label: 'Warp', longs: ['drift.mirror'], pads: [
      { x: 'drift.turn', y: 'drift.zoom', yFirst: true, label: 'Zoom and turn', top: 'In', bottom: 'Out', left: 'Left', right: 'Right' },
      { x: 'drift.shiftx', y: 'drift.shifty', label: 'Slide', top: 'Up', bottom: 'Down', left: 'Left', right: 'Right' }] }
  ];
  const COLOUR_PAGES = [
    { label: 'Colour', longs: ['colour.palette'], floats: ['colour.hue', 'colour.spread', 'rig.cycle', 'colour.sat', 'colour.bright', 'colour.contrast'] }
  ];
  const OUTPUT_PAGES = [
    { label: 'Output', special: 'output', longs: ['colour.mode', 'colour.invert'], floats: ['colour.matte', 'colour.soft'] }
  ];
  // How a fader's travel maps to its value, so the useful range gets most of the fader.
  // Slow: fine at the bottom. Middle: fine around zero. Top: fine near the top.
  const CURVES = { rate: 'middle', bands: 'slow', a_freq: 'slow', b_freq: 'slow', a_rate: 'middle', b_rate: 'middle', lfo1_rate: 'slow', lfo2_rate: 'slow',
    cycle: 'middle', zoom: 'middle', turn: 'middle', shiftx: 'middle', shifty: 'middle', feed: 'top' };
  const LFO_TO = [['Off'], ['Zoom', 'drift', ['zoom'], 0.5], ['Turn', 'drift', ['turn'], 0.5], ['Bend', 'gen', ['a_fm', 'bend'], 0.5],
    ['Angle', 'gen', ['a_angle', 'angle'], 0.25, 0.25], ['Hue', 'colour', ['hue'], 0.25, 1], ['Key', 'drift', ['key'], 0.4]];
  // A fifth entry above marks a target that goes round in a circle, and how fast a ramp may take it round.
  // A ramp on those loops for ever with no jump. The others have ends, so a ramp rises over RAMP_RISE of its time and
  // eases back in the rest (D50). Both turns are rounded: the rise starts and ends gently (over RAMP_SOFT of it, steady
  // in between) and the way back is an S curve, so nothing ever changes direction at once and the return never slaps
  const RAMP_RISE = 0.7, RAMP_SOFT = 0.15;
  const ramp = x => {
    if (x >= RAMP_RISE) { const u = (x - RAMP_RISE) / (1 - RAMP_RISE); return 1 - u * u * (3 - 2 * u); }
    const u = x / RAMP_RISE, k = RAMP_SOFT, s = 1 / (1 - k);   // s: the steady slope that still ends at 1
    if (u < k) return s * u * u / (2 * k);
    if (u > 1 - k) return 1 - s * (1 - u) * (1 - u) / (2 * k);
    return s * (u - k / 2);
  };
  const lfoSpec = n => [
    { NAME: 'lfo' + n + '_to', LABEL: 'LFO ' + n + ' to', TYPE: 'long', VALUES: LFO_TO.map((_, k) => k), LABELS: LFO_TO.map(d => d[0]), DEFAULT: 0 },
    { NAME: 'lfo' + n + '_shape', LABEL: 'LFO ' + n + ' shape', TYPE: 'long', VALUES: [0, 1, 2], LABELS: ['Sine', 'Ramp up', 'Ramp down'], DEFAULT: 0 },
    { NAME: 'lfo' + n + '_rate', LABEL: n + ' Speed', TYPE: 'float', MIN: 0.01, MAX: 1, DEFAULT: 0.1 },
    { NAME: 'lfo' + n + '_depth', LABEL: n + ' Depth', TYPE: 'float', MIN: 0, MAX: 1, DEFAULT: 0.3 }];
  // settings of the app itself, kept and shown like a shader's
  const RIG = { isf: { inputs: [{ NAME: 'cycle', LABEL: 'Hue cycle', TYPE: 'float', MIN: -0.2, MAX: 0.2, DEFAULT: 0 }].concat(lfoSpec(1), lfoSpec(2)) } };
  // Controls that have no effect in the current setting are dimmed, so nothing on a page is a dead end
  // the camera and NDI in bring a picture of their own; the synth's own controls do nothing to it
  const picture = () => S.source === 'camera' || S.source === 'ndi';
  const greyPalette = () => S.colour.values.palette === 0 && !picture();
  const notColour = () => S.colour.values.mode !== 0;
  // An LFO option that would do nothing right now. It is greyed out and cannot be chosen (D43), and it wakes when the setting changes
  const lfoDead = k => {
    const to = LFO_TO[k];
    if (to.length < 2) return false;
    if (to[1] === 'drift') return !S.driftOn;
    if (to[1] === 'colour') return IDLE['colour.hue']();
    if (picture()) return true;
    return to[0] === 'Angle' && S.source === 'modular' && S.gen.values.a_form === 1;   // Solo's Angle still turns its rings
  };
  const lfoIdle = n => { const to = S.rig.values['lfo' + n + '_to']; return to === 0 || lfoDead(to); };
  // a ramp round a circle always goes the whole way round, so Depth has nothing to set
  const lfoLoops = n => S.rig.values['lfo' + n + '_shape'] !== 0 && LFO_TO[S.rig.values['lfo' + n + '_to']].length > 4;
  const DEAD_OPTION = { 'rig.lfo1_to': lfoDead, 'rig.lfo2_to': lfoDead };
  // An option that is not offered at all right now (D49): Camera colour keeps a picture's own colours, so it is shown
  // only for Camera and NDI. With Solo or Duo the picture is grey, and it was the same as Mono output
  const HIDE_OPTION = { 'colour.palette': v => v === 0 && !picture() };
  const smearing = () => Math.round(S.drift.values.delaystyle) === 1;
  const IDLE = {
    'drift.echo': () => smearing() && !S.drift.canSmear,
    'drift.echotime': () => !(S.drift.values.echo > 0) || !S.drift.canSmear, 'drift.frames': () => !(S.drift.values.echo > 0),
    'gen.a_angle': () => S.gen.values.a_form === 1, 'gen.b_angle': () => S.gen.values.b_form === 1,
    'gen.around': () => S.gen.values.shape === 0, 'gen.glow': () => S.gen.values.shape === 0 || S.gen.values.around !== 1,
    'gen.shape_size': () => S.gen.values.shape_kind === 0, 'gen.shape_soft': () => S.gen.values.shape_kind === 0,
    'rig.lfo1_rate': () => lfoIdle(1), 'rig.lfo1_depth': () => lfoIdle(1) || lfoLoops(1), 'rig.lfo2_rate': () => lfoIdle(2), 'rig.lfo2_depth': () => lfoIdle(2) || lfoLoops(2),
    'rig.lfo1_shape': () => lfoIdle(1), 'rig.lfo2_shape': () => lfoIdle(2),
    'colour.palette': notColour, 'colour.hue': () => notColour() || greyPalette(), 'rig.cycle': () => notColour() || greyPalette(),
    'colour.sat': () => notColour() || greyPalette(), 'colour.spread': () => notColour() || S.colour.values.palette === 0 || S.colour.values.palette === 3,
    'colour.bright': () => S.colour.values.mode === 2, 'colour.matte': () => S.colour.values.mode !== 2, 'colour.soft': () => S.colour.values.mode !== 2,
    'cam.zoom': () => !camera.stream
  };
  // With Trails off, every Trails and Warp control greys out where it is (D43, D64); Trails On and Off stays awake
  const idleOf = id => (!S.driftOn && id.startsWith('drift.')) || (!!IDLE[id] && IDLE[id]());
  const DETAIL = [['Half', 0.5], ['Three quarters', 0.75], ['Full', 1]];
  const STORE = 'mothlight-v1';

  const store = {
    get(k, d) { try { const v = localStorage.getItem(STORE + ':' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { if (store.frozen) return; try { localStorage.setItem(STORE + ':' + k, JSON.stringify(v)); } catch (e) {} }
  };
  // The picture alone, for a second screen (the iOS app's output window opens index.html?out=1). It shares this device's
  // storage with the controls, so it never writes to it, and it takes its settings from the controls through the app.
  const OUT = new URLSearchParams(location.search).get('out') === '1';
  if (OUT) { store.frozen = true; document.documentElement.classList.add('out'); }
  // the iOS app's channel between the controls and the output screen (absent on the web and on Android)
  const toShell = SHELL && window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.mothlightScreen;

  // a message: problems stay until closed; good news and tips (note) fade after 8 seconds. lines: a title with lines
  // under it, each [class, text] (Record's "Saved" and the file name)
  // keep: a note that must not be lost (Record's Saved, camera and limit notes): while a problem is open it waits,
  // and shows once the problem is closed
  let msgTimer = 0, msgSeq = 0, msgWaiting = null;
  function say(text, note, lines, keep) {
    if (OUT) { if (text) console.warn('screen: ' + text); return; }   // nothing is written over the picture on the screen
    const m = $('msg'), t = $('msgText');
    if (text && note && !m.hidden && !m.classList.contains('note')) {   // a problem stays until it is closed
      if (keep) msgWaiting = [text, note, lines, keep];
      return;
    }
    if (!text && msgWaiting) { const w = msgWaiting; msgWaiting = null; m.hidden = true; say(...w); return; }   // hidden first, or the note would wait again
    clearTimeout(msgTimer);
    const seq = ++msgSeq;
    t.textContent = text || '';
    if (text && lines) {
      t.textContent = '';
      const b = document.createElement('b'); b.textContent = text; t.append(b);
      for (const [cls, s] of lines) { const e = document.createElement('span'); e.className = cls; e.textContent = s; t.append(e); }
    }
    m.hidden = !text; m.classList.toggle('note', !!note); m.classList.toggle('lines', !!(text && lines));
    if (text && note) fadeNote(seq);
  }
  // a note fades after 8 s in view: one that came up behind another app is still there on the way back
  function fadeNote(seq) { clearTimeout(msgTimer); msgTimer = setTimeout(() => { if (seq === msgSeq && !document.hidden) say(''); }, 8000); }
  document.addEventListener('visibilitychange', () => { const m = $('msg'); if (!document.hidden && !m.hidden && m.classList.contains('note')) fadeNote(msgSeq); });
  $('msgClose').onclick = () => say('');
  // anything that slips through is shown, not lost
  window.addEventListener('error', e => { if (!e.error && /^Script error\.?$/.test(e.message || '')) return; say('Something went wrong: ' + e.message); });
  window.addEventListener('unhandledrejection', e => say('Something went wrong: ' + (e.reason && e.reason.message || e.reason)));

  // ---- engine and chain --------------------------------------------------------------------------------------
  const canvas = $('out');
  let engine;
  try { engine = MothlightCore.Engine(canvas, { scale: 1 }); }
  catch (e) { say('This device cannot draw the synth: ' + e.message); return; }

  const texts = {};
  async function isfText(file) {
    // the download carries the shaders as a script too (isf/mothlight-isf.js, made by release/build.sh),
    // so the app also opens from an unzipped folder, where a browser will not fetch files
    const bundled = window.MOTHLIGHT_ISF && window.MOTHLIGHT_ISF[file];
    if (!texts[file] && typeof bundled === 'string') texts[file] = bundled;
    if (!texts[file]) {
      // a page opened from a file, not a web address, cannot read the shaders beside it
      const missing = () => Object.assign(new Error(file + ' did not load'), { missing: true });
      let r;
      try { r = await fetch(ISF + file); } catch (e) { throw missing(); }
      if (!r.ok) throw missing();
      texts[file] = await r.text();
    }
    return texts[file];
  }

  const S = {
    source: 'osc', synth: 'osc', driftOn: true, detail: 0.5, rig: Object.assign({ values: MothlightCore.defaults(RIG.isf) }, RIG),
    gen: null, drift: null, colour: null, camStage: null, stages: {}, saved: {}, fade: null,
    frozen: false, faded: false, black: false, level: 1, perform: false, autoDetail: !OUT
  };
  let driftISF, colourISF, genISF = {};

  // Simple and Full stay built, so a switch fades straight away and each keeps its settings
  async function stageFor(key) {
    const src = SOURCES[key];
    if (!genISF[key]) genISF[key] = MothlightCore.parseISF(await isfText(src.file));
    if (!S.stages[key]) {
      S.stages[key] = engine.Stage(genISF[key], { clockInput: src.clock, clockPeriod: src.period });
      Object.assign(S.stages[key].values, S.saved[key] || {});
      checked(S.stages[key]);
      if (key === 'osc') S.stages[key].values.spread = 0;   // colour belongs to Nightbloom.Colour here
    }
    return S.stages[key];
  }

  // Saved values are checked against what each stage takes, so a damaged save can never stop the picture.
  // A setting the stage no longer has (Echo's Repeats, gone in 1.1.1) is dropped
  function checked(stage) {
    for (const name in stage.values) if (!stage.isf.inputs.some(i => i.NAME === name)) delete stage.values[name];
    for (const spec of stage.isf.inputs) {
      if (spec.TYPE === 'image') continue;
      const v = stage.values[spec.NAME];
      if (spec.TYPE === 'long') { if (spec.VALUES.indexOf(v) < 0) stage.values[spec.NAME] = spec.DEFAULT; }
      else if (typeof v !== 'number' || !isFinite(v)) stage.values[spec.NAME] = spec.DEFAULT;
      else stage.values[spec.NAME] = Math.min(spec.MAX, Math.max(spec.MIN, spec.WHOLE ? Math.round(v) : v));
    }
  }
  // Saves from before 1.1.1 (D48). Echo is gone and Frames took its stored value, 0. A save that had Echo playing
  // (Amount up) becomes Smear, which also works in seconds from the same history and keeps its Time; one with Amount
  // at 0 stays on 0, now Frames, the new default. Only those older saves carry Repeats, so that tells them apart.
  function oldDelay(d) {
    if (d && typeof d === 'object' && 'repeats' in d) {
      if (Math.round(+d.delaystyle || 0) === 0 && +d.echo > 0) d.delaystyle = 1;
      delete d.repeats;
    }
    return d;
  }
  // Camera colour keeps a picture's own colours, so it is only for Camera and NDI (D49): with Solo or Duo, a save or a
  // switch of source that has it falls back to Spectrum
  function fitPalette() { if (S.colour && S.colour.values.palette === 0 && !picture()) S.colour.values.palette = 1; }

  function endFade() {
    const f = S.fade; S.fade = null;
    engine.setChain(engine.chain.map(s => s === f ? f.b : s), true);
    f.free();
    if (S.source !== 'camera') stopCamera();
    if (S.source !== 'ndi') stopNdiIn();
  }
  // What goes at the head of the chain: the new source, or a crossfade into it from the one playing
  function crossfadeTo(old, next) {
    const f = S.fade;
    if (f && f.b === next) return f;
    if (f && f.a === next) { f.a = f.b; f.b = next; f.amount = 1 - f.amount; return f; }   // changed your mind: fade back
    if (f) endFade();
    if (!old || old === next) return next;
    next.alloc();
    return S.fade = engine.Mix(old, next);
  }

  // ---- camera: one video element and one stage for the life of the app, so a fade can always read them -----------
  // Front and Back pick the best camera facing that way (D64), not one button per lens. Zoom is the camera's own lens
  // zoom where its track offers one, otherwise a crop into the picture on this device
  const camera = { video: null, stream: null, id: null, asking: 0, list: [], facing: store.get('cameraFacing', 'user') === 'environment' ? 'environment' : 'user',
    zoom: 0, lens: null };
  const stopTracks = stream => stream.getTracks().forEach(t => t.stop());
  function stopCamera() {
    camera.asking++;
    if (camera.stream) { stopTracks(camera.stream); camera.stream = null; camera.video.srcObject = null; }
  }
  async function listCameras() {
    try { camera.list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput' && d.deviceId); }
    catch (e) { camera.list = []; }
  }
  // which way a camera faces, from its settings or, where those say nothing, its name. A computer's built-in camera
  // ("FaceTime HD Camera") and a USB camera or capture card say neither, so those are picked by name instead
  const FACES = { user: /front|user/i, environment: /back|rear|environment|world/i };
  const hasFacing = () => camera.list.some(d => facingOf({}, d.label || ''));
  const facingOf = (set, label) => set.facingMode === 'user' || set.facingMode === 'environment' ? set.facingMode
    : FACES.user.test(label) ? 'user' : FACES.environment.test(label) ? 'environment' : '';
  // a phone with several back lenses lists each one: the plain wide lens is the best "Back", then any other facing that way
  function bestCamera(facing) {
    const side = camera.list.filter(d => FACES[facing].test(d.label || ''));
    return side.find(d => !/ultra|tele|depth|infrared|macro|dual|triple/i.test(d.label)) || side.find(d => !/ultra|tele|depth|infrared|macro/i.test(d.label)) || side[0] || null;
  }
  // the 1.1 names, for cameras picked by name: "Back", "Front" or the camera's own name without its USB id
  function cameraName(d, k) {
    const label = d.label || '';
    if (/facing back/i.test(label)) return 'Back';
    if (/facing front/i.test(label)) return 'Front';
    return label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '') || 'Camera ' + (k + 1);
  }
  function cameraFailed(e) { say('The camera did not start: ' + String(e.message || e.name).replace(/\.+$/, '') + '. Allow the camera for this app, or choose another source.'); }
  function zoomRange(track) {
    try { const z = track.getCapabilities && track.getCapabilities().zoom; if (z && z.max > z.min) return z; } catch (e) {}
    return null;
  }
  function applyZoom() {
    const track = camera.stream && camera.stream.getVideoTracks()[0];
    if (camera.lens && track) {
      const z = camera.lens; let v = z.min + camera.zoom * (z.max - z.min);
      if (z.step > 0) v = Math.min(z.max, z.min + Math.round((v - z.min) / z.step) * z.step);
      // a camera that offers zoom but refuses it falls back to the crop zoom, and the Camera panel says so
      track.applyConstraints({ advanced: [{ zoom: v }] }).catch(() => {
        if (camera.stream && camera.stream.getVideoTracks()[0] === track) { camera.lens = null; applyZoom(); if (S.source === 'camera' && showing('Panel')) buildPage(); }
      });
      if (S.camStage) S.camStage.zoom = 1;
    } else if (S.camStage) S.camStage.zoom = 1 + camera.zoom * 3;   // crop: up to a quarter of the picture's width
  }
  // only one camera may be open at a time on many devices, so the old one closes first
  async function startCamera() {
    stopCamera();
    const ask = ++camera.asking, wanted = store.get('camera', null);
    const size = { width: { ideal: Math.max(640, engine.size[0]) }, height: { ideal: Math.max(360, engine.size[1]) } };
    const open = video => navigator.mediaDevices.getUserMedia({ video: Object.assign(video, size), audio: false });
    const refused = e => e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
    let stream = null;
    // a camera picked by name (a computer with two cameras), or by 1.1, opens first while it is still there
    if (wanted) try { stream = await open({ deviceId: { exact: wanted } }); } catch (e) { if (refused(e)) throw e; store.set('camera', null); }
    if (!stream) try { stream = await open({ facingMode: { ideal: camera.facing } }); } catch (e) { if (refused(e)) throw e; stream = await open({}); }
    if (ask !== camera.asking) { stopTracks(stream); return; }
    let track = stream.getVideoTracks()[0];
    const seen = facingOf(track.getSettings(), track.label);
    // the one picked by name keeps its side; otherwise a device that gave a camera facing the other way gets the
    // best one facing the way asked for, by name
    if (wanted && track.getSettings().deviceId === wanted) { if (seen) camera.facing = seen; }
    else if (seen !== camera.facing) {
      await listCameras();
      if (ask !== camera.asking) { stopTracks(stream); return; }
      const best = bestCamera(camera.facing);
      if (best && best.deviceId !== track.getSettings().deviceId) {
        stopTracks(stream);
        try { stream = await open({ deviceId: { exact: best.deviceId } }); } catch (e) { stream = await open({}); }
        if (ask !== camera.asking) { stopTracks(stream); return; }
        track = stream.getVideoTracks()[0];
      }
    }
    const set = track.getSettings();
    track.onended = () => { if (camera.stream === stream) say('The camera stopped. Check its cable, or choose another source.'); };
    camera.stream = stream; camera.id = set.deviceId || null; camera.lens = zoomRange(track);
    // mirrored only when it is known to face the player, as in 1.1; a webcam or capture card of unknown facing is not
    S.camStage.mirror = set.facingMode === 'user' || /facing front|front camera/i.test(track.label);
    applyZoom();
    camera.video.srcObject = stream;
    await camera.video.play();
    await listCameras();
  }
  function pickFacing(f) {
    camera.facing = f; camera.zoom = 0; store.set('cameraFacing', f); store.set('camera', null);
    startCamera().catch(cameraFailed).then(buildPage);
  }
  function pickCamera(id) {
    camera.zoom = 0; store.set('camera', id);
    startCamera().catch(cameraFailed).then(buildPage);
  }
  // the Zoom fader is a control like any other (tap its number to reset it, MIDI can learn it), kept 0 to 100
  const camZoom = { id: 'cam.zoom', kind: 'float', zero: 0, spec: { NAME: 'zoom', LABEL: 'Zoom', MIN: 0, MAX: 1, DEFAULT: 0 },
    get: () => camera.zoom, norm: () => camera.zoom,
    set: v => { camera.zoom = Math.min(1, Math.max(0, v)); applyZoom(); refresh(); }, setNorm: n => camZoom.set(n), rest: () => camZoom.set(0) };
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener('devicechange', async () => {
      await listCameras();
      if (S.source === 'camera' && showing('Panel')) buildPage();
    });
  }

  async function buildChain(keepValues) {
    const key = S.source;
    if (SOURCES[key].synth) S.synth = key;   // Source, Synth comes back to the one last played
    let next;
    if (key === 'camera') {
      if (!camera.video) {
        camera.video = document.createElement('video'); camera.video.muted = true; camera.video.playsInline = true;
        S.camStage = engine.CameraStage(camera.video);
      }
      // a camera that did not start is asked for again next time; meanwhile its stage shows black
      if (!camera.stream) await startCamera().catch(cameraFailed);
      cameraNote();
      if (key !== S.source) { if (!S.fade) stopCamera(); return; }
      next = S.camStage;
    } else if (key === 'ndi') {
      if (!S.ndiStage) { S.ndiStage = engine.CameraStage(ndiIn.frame); S.ndiStage.mirror = false; }
      startNdiIn();
      next = S.ndiStage;
    } else {
      next = await stageFor(key);
      if (key !== S.source) return;
      if (keepValues && keepValues.gen) Object.assign(next.values, keepValues.gen);
    }
    const chain = [crossfadeTo(S.gen, next)];
    S.gen = next;
    // leaving the camera turns it off, once a fade from it has finished
    if (key !== 'camera' && !S.fade) stopCamera();
    if (key !== 'ndi' && !S.fade) stopNdiIn();
    if (!S.drift) {
      driftISF = driftISF || MothlightCore.parseISF(await isfText('mothlight-trails.fs'));
      S.drift = engine.Stage(driftISF, { history: 'drift' });
    }
    if (!S.colour) {
      colourISF = colourISF || MothlightCore.parseISF(await isfText('mothlight-colour.fs'));
      S.colour = engine.Stage(colourISF);
    }
    if (keepValues && keepValues.drift) Object.assign(S.drift.values, oldDelay(keepValues.drift));
    if (keepValues && keepValues.colour) Object.assign(S.colour.values, keepValues.colour);
    checked(S.rig); checked(S.drift); checked(S.colour);
    if (S.gen.isf) checked(S.gen);
    fitPalette();
    S.drift.values.hueturn = 0;   // and so does this
    // Nightbloom.Trails carries on through a source change, so its trails fade across too
    if (S.driftOn) {
      if (engine.chain.indexOf(S.drift) < 0) S.drift.alloc();
      chain.push(S.drift);
    }
    chain.push(S.colour);
    engine.setChain(chain, true);
    $('clear').classList.toggle('idle', !S.driftOn); $('clear').setAttribute('aria-disabled', String(!S.driftOn));
    buildTabs();
    save();
  }

  // ---- state saving ------------------------------------------------------------------------------------------
  function snapshot() {
    const gens = {};
    for (const k of ['osc', 'modular']) gens[k] = S.stages[k] ? S.stages[k].values : S.saved[k];
    return JSON.parse(JSON.stringify({ source: S.source, driftOn: S.driftOn, detail: S.detail, gens, rig: S.rig.values,
      gen: S.gen && S.gen.values || {}, drift: S.drift ? S.drift.values : {}, colour: S.colour ? S.colour.values : {} }));
  }
  let saveTimer = 0;
  function save() { clearTimeout(saveTimer); saveTimer = setTimeout(() => store.set('state', snapshot()), 400); }

  async function restore(snap) {
    const sourceChanged = snap.source !== S.source;
    S.source = snap.source in SOURCES ? snap.source : 'osc';
    S.driftOn = snap.driftOn !== false;
    Object.assign(S.rig.values, snap.rig || {});
    phase.cycle = 0;
    if (snap.detail && snap.detail !== S.detail) { S.detail = snap.detail; engine.setScale(S.detail); }
    if (sourceChanged || !S.gen || engine.chain.indexOf(S.drift) < 0 === S.driftOn) await buildChain(snap);
    else {
      if (S.gen.values) Object.assign(S.gen.values, snap.gen || {});
      Object.assign(S.drift.values, oldDelay(snap.drift) || {}); Object.assign(S.colour.values, snap.colour || {});
      checked(S.rig); checked(S.drift); checked(S.colour);
      if (S.gen.isf) checked(S.gen);
      fitPalette();
      buildPage(); save();
    }
  }

  // ---- controls ----------------------------------------------------------------------------------------------
  // Every setting is a parameter with an id: "gen.name", "drift.name", "colour.name" or "rig.name". A parameter exists
  // whether or not its page is showing, so a mapped knob always works. "mem:N" and "act:name" are the buttons.
  const controls = {};
  function control(id, c) { controls[id] = c; c.id = id; return c; }
  const params = new WeakMap();
  let views = [];   // redraws for what is on the page now
  function refresh() { views.forEach(v => v()); }

  function inputOf(stage, name) { return stage.isf.inputs.find(i => i.NAME === name); }
  function curveOf(name, spec) {
    const lo = spec.MIN, hi = spec.MAX, span = hi - lo, kind = CURVES[name];
    if (kind === 'slow') return { value: n => lo + span * n * n, norm: v => Math.sqrt((v - lo) / span) };
    if (kind === 'top') return { value: n => lo + span * (1 - (1 - n) * (1 - n)), norm: v => 1 - Math.sqrt(1 - (v - lo) / span) };
    if (kind === 'middle') return {
      value: n => { const u = n * 2 - 1; return hi * Math.sign(u) * u * u; },
      norm: v => 0.5 + Math.sign(v) * Math.sqrt(Math.abs(v) / hi) / 2 };
    return { value: n => lo + span * n, norm: v => (v - lo) / span };
  }
  function param(id) {
    if (id === 'cam.zoom') return camZoom;
    const dot = id.indexOf('.'), stage = S[id.slice(0, dot)], name = id.slice(dot + 1);
    if (!stage || !stage.isf) return null;
    let all = params.get(stage);
    if (!all) params.set(stage, all = {});
    if (all[name]) return all[name];
    const spec = inputOf(stage, name);
    if (!spec) return null;
    const c = { id, spec, kind: spec.TYPE === 'long' ? 'long' : 'float', get: () => +stage.values[name] };
    const changed = () => { refresh(); save(); };
    if (c.kind === 'long') {
      c.set = v => {
        stage.values[name] = v;
        if (name === 'delaystyle') queueMicrotask(buildPage);   // Frames and Time each belong to one style
        changed();
      };
      // a knob or a mapped button steps through the options on offer only (D49)
      const offered = () => spec.VALUES.filter(v => !(HIDE_OPTION[id] && HIDE_OPTION[id](v)));
      c.setNorm = n => { const o = offered(); c.set(o[Math.min(o.length - 1, Math.floor(n * o.length))]); };
      c.press = () => { const o = offered(); c.set(o[(o.indexOf(c.get()) + 1) % o.length]); };
    } else {
      const curve = curveOf(name, spec);
      c.norm = () => curve.norm(c.get());
      c.set = v => {
        v = Math.min(spec.MAX, Math.max(spec.MIN, v));
        stage.values[name] = spec.WHOLE ? Math.round(v) : v;
        changed();
      };
      c.setNorm = n => c.set(curve.value(n));
      c.rest = () => { c.set(spec.DEFAULT); };
      c.zero = spec.MIN < 0 ? 0.5 : 0;
    }
    return all[name] = c;
  }

  // Numbers a VJ can read (D46): every fader shows 0 to 100 of its own travel, and one whose middle is its rest point
  // (Speed both ways, Hue cycle) shows -100 to 100 with 0 there. Where a real unit means more, it shows that instead:
  // Time in seconds, Frames in frames. A whole-number setting shows its own number.
  // Frames shows the frames that really play: a big drawing holds fewer back (5 at 1920 x 1080), and then it says max
  const playedFrames = v => { const m = S.drift && S.drift.framesMax, n = Math.round(v); return m && n > m ? m + ' f max' : n + ' f'; };
  const UNITS = { echotime: v => v.toFixed(2) + ' s', frames: playedFrames };
  const travel = c => c.zero ? Math.round((c.norm() - 0.5) * 200) : Math.round(c.norm() * 100);
  function fmt(c) {
    const unit = UNITS[c.id.slice(c.id.indexOf('.') + 1)];
    if (unit) return unit(c.get());
    if (c.spec.WHOLE) return String(Math.round(c.get()));
    return String(travel(c) || 0);
  }
  // A second tap straight after the first puts a fader or pad back
  function tapTwice(rest) {
    let last = 0, x = 0, y = 0;
    return e => {
      const now = performance.now(), twice = now - last < 300 && Math.hypot(e.clientX - x, e.clientY - y) < 24;
      last = twice ? 0 : now; x = e.clientX; y = e.clientY;
      if (twice) rest();
      return twice;
    };
  }

  // Keyboards and screen readers: arrows nudge, Shift for bigger steps, Home and End go to the ends
  function nudgeKey(e) {
    const step = e.shiftKey ? 0.1 : 0.01;
    return { ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: 0.1, PageDown: -0.1 }[e.key] || 0;
  }
  const clamp01 = v => Math.min(1, Math.max(0, v));

  function makeFader(id) {
    const c = param(id);
    if (!c) return null;
    const el = document.createElement('div'); el.className = 'fader';
    // the number is also the way back (D51): tap it and the fader returns to where it starts
    const num = document.createElement('button'); num.type = 'button'; num.className = 'num back';
    num.setAttribute('aria-label', 'Put ' + c.spec.LABEL + ' back');
    num.onclick = e => { if (learnPick(c, track, e) || asleep(track)) return; c.latch = false; c.rest(); };
    const track = document.createElement('div'); track.className = 'track';
    const fill = document.createElement('i'); fill.className = 'fill';
    const cap = document.createElement('i'); cap.className = 'cap';
    const lab = document.createElement('span'); lab.className = 'caption'; lab.textContent = c.spec.LABEL;
    track.append(fill, cap); el.append(num, track, lab);
    track.tabIndex = 0; track.setAttribute('role', 'slider'); track.setAttribute('aria-label', c.spec.LABEL);
    track.setAttribute('aria-valuemin', '0'); track.setAttribute('aria-valuemax', '100');
    function draw() {
      const n = c.norm(), a = Math.min(n, c.zero), b = Math.max(n, c.zero);
      el.classList.toggle('idle', idleOf(id));
      cap.style.top = (100 - n * 100) + '%';
      fill.style.top = (100 - b * 100) + '%'; fill.style.bottom = (a * 100) + '%';
      num.textContent = fmt(c);
      num.classList.toggle('moved', Math.abs(c.get() - c.spec.DEFAULT) > 1e-6);   // underlined while there is somewhere to go back to
      // a screen reader hears what the fader shows, with its unit in full
      track.setAttribute('aria-valuenow', String(Math.round(n * 100)));
      track.setAttribute('aria-valuetext', num.textContent.replace(/ f( max)?$/, ' frames$1').replace(/ s$/, ' seconds'));
    }
    track.addEventListener('keydown', e => {
      const d = nudgeKey(e), ends = { Home: 0, End: 1 }[e.key], back = e.key === 'Delete' || e.key === 'Backspace';
      if (!d && ends === undefined && !back) return;
      e.preventDefault();
      if (learnPick(c, track, e)) return;
      if (asleep(track)) return;
      c.latch = false;
      if (back) c.rest(); else c.setNorm(ends !== undefined ? ends : clamp01(c.norm() + d));
    });
    const twice = tapTwice(c.rest);
    track.addEventListener('pointerdown', e => {
      if (learnPick(c, track, e)) return;
      if (asleep(track)) return;
      track.setPointerCapture(e.pointerId); track.classList.add('held'); c.latch = false;
      const r = track.getBoundingClientRect();
      const move = ev => c.setNorm(1 - Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)));
      if (twice(e)) track.onpointermove = null; else { move(e); track.onpointermove = move; }
      track.onpointerup = track.onpointercancel = () => { track.classList.remove('held'); track.onpointermove = null; };
    });
    views.push(draw); draw();
    return el;
  }

  function makePad(p) {
    const cx = param(p.x), cy = param(p.y);
    if (!cx || !cy) return null;
    const box = document.createElement('div'); box.className = 'padbox';
    // the pad's name and numbers are also the way back (D51): tap them and the pad centres
    const nums = document.createElement('button'); nums.type = 'button'; nums.className = 'padnums back';
    nums.setAttribute('aria-label', 'Centre ' + p.label);
    nums.onclick = e => { if (learnPick(cx, pad, e, cy) || asleep(pad)) return; cx.latch = cy.latch = false; cx.set(0); cy.set(0); };
    const lab = document.createElement('span'); lab.className = 'caption'; lab.textContent = p.label;
    const num = document.createElement('span'); num.className = 'num-small';
    nums.append(lab, num);
    const pad = document.createElement('div'); pad.className = 'pad';
    for (const axis of ['h', 'v']) { const i = document.createElement('i'); i.className = axis; pad.append(i); }
    for (const side of ['top', 'bottom', 'left', 'right']) {
      const s = document.createElement('span'); s.className = 'edge ' + side; s.textContent = p[side]; pad.append(s);
    }
    const dot = document.createElement('i'); dot.className = 'dot'; pad.append(dot);
    box.append(nums, pad);
    pad.tabIndex = 0; pad.setAttribute('role', 'group');
    pad.setAttribute('aria-label', p.label + '. Arrow keys move it, Delete centres it');
    function draw() {
      const sleeping = idleOf(p.x) || idleOf(p.y);   // a pad greys out as a whole, its name with it (D43)
      pad.classList.toggle('idle', sleeping); nums.classList.toggle('idle', sleeping);
      dot.style.left = (cx.norm() * 100) + '%'; dot.style.top = (100 - cy.norm() * 100) + '%';
      // in the pad's own words and in the order its name gives, -100 to 100 on each axis with 0 at the centre (D46):
      // "In 13 · Right 5"
      const say = (c, minus, plus) => { const k = travel(c); return !k ? '0' : k < 0 ? minus + ' ' + -k : plus + ' ' + k; };
      const h = say(cx, p.left, p.right), v = say(cy, p.bottom, p.top);
      nums.classList.toggle('moved', h !== '0' || v !== '0');
      num.textContent = '';
      for (const part of p.yFirst ? [v, h] : [h, v]) { const s = document.createElement('span'); s.textContent = part; num.append(s); }
    }
    pad.addEventListener('keydown', e => {
      const d = nudgeKey(e), across = e.key === 'ArrowLeft' || e.key === 'ArrowRight', back = e.key === 'Delete' || e.key === 'Backspace';
      if (!d && !back) return;
      e.preventDefault();
      if (learnPick(cx, pad, e, cy) || asleep(pad)) return;
      cx.latch = cy.latch = false;
      if (back) { cx.set(0); cy.set(0); }
      else if (across) cx.setNorm(clamp01(cx.norm() + d)); else cy.setNorm(clamp01(cy.norm() + d));
    });
    const twice = tapTwice(() => { cx.set(0); cy.set(0); });
    pad.addEventListener('pointerdown', e => {
      if (learnPick(cx, pad, e, cy) || asleep(pad)) return;
      pad.setPointerCapture(e.pointerId); pad.classList.add('held'); cx.latch = cy.latch = false;
      const r = pad.getBoundingClientRect(), clamp = v => Math.min(1, Math.max(0, v));
      const move = ev => { cx.setNorm(clamp((ev.clientX - r.left) / r.width)); cy.setNorm(1 - clamp((ev.clientY - r.top) / r.height)); };
      if (twice(e)) pad.onpointermove = null; else { move(e); pad.onpointermove = move; }
      pad.onpointerup = pad.onpointercancel = () => { pad.classList.remove('held'); pad.onpointermove = null; };
    });
    views.push(draw); draw();
    return box;
  }

  function makeChoice(id) {
    const c = param(id);
    if (!c) return null;
    const row = document.createElement('div'); row.className = 'choice';
    const lab = document.createElement('span'); lab.className = 'caption'; lab.textContent = c.spec.LABEL;
    const seg = document.createElement('div'); seg.className = 'seg';
    const btns = c.spec.VALUES.map((v, k) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = c.spec.LABELS[k];
      b.onclick = e => { if (learnPick(c, seg, e)) return; if (asleep(b)) return; c.set(v); };
      seg.append(b); return b;
    });
    const draw = () => {
      row.classList.toggle('idle', idleOf(id));
      btns.forEach((b, k) => {
        b.setAttribute('aria-pressed', String(c.spec.VALUES[k] === Math.round(c.get())));
        if (DEAD_OPTION[id]) b.classList.toggle('idle', DEAD_OPTION[id](c.spec.VALUES[k]));
        if (HIDE_OPTION[id]) b.hidden = HIDE_OPTION[id](c.spec.VALUES[k]);
      });
    };
    views.push(draw); row.append(lab, seg); draw();
    return row;
  }

  function makeLocalChoice(label, options, get, set) {
    const row = document.createElement('div'); row.className = 'choice';
    const lab = document.createElement('span'); lab.className = 'caption'; lab.textContent = label;
    const seg = document.createElement('div'); seg.className = 'seg local';
    const btns = options.map(([text, v]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = text;
      b.onclick = () => { if (!asleep(b)) set(v); }; seg.append(b); return [b, v];
    });
    btns.forEach(([b, v]) => b.setAttribute('aria-pressed', String(get() === v)));
    row.append(lab, seg); return row;
  }

  // The tab row is the same for every source (D64): Source, the source's own panel (Osc, Camera or NDI), Trails, Warp,
  // Colour and LFO, in signal order. Output, presets, MIDI and Random live in Menu.
  const TABS = ['Source', 'Panel', 'Trails', 'Warp', 'Colour', 'LFO'];
  const panelName = () => SOURCES[S.source].panel || 'Osc';
  // pages saved by 1.1 and earlier come back as the 1.2 page that holds them (Transform was renamed Move in 0.5.3)
  const OLD_PAGES = { Osc: 'Panel', 'Osc A': 'Panel', 'Osc B': 'Panel', Mix: 'Panel', Camera: 'Panel', NDI: 'Panel', Move: 'Warp', Transform: 'Warp', Output: 'Source' };
  const OLD_PARTS = { 'Osc A': 'A', 'Osc B': 'B', Mix: 'Mix' };
  const savedPage = store.get('page', 'Source');
  let open = TABS.indexOf(savedPage) >= 0 ? savedPage : OLD_PAGES[savedPage] || 'Source';
  let part = OLD_PARTS[savedPage] || store.get('oscPart', 'A');
  if (PARTS.indexOf(part) < 0) part = 'A';
  let menuAt = null;   // the Menu page showing, or null with Menu closed
  const cues = {};   // the scroll cues, filled in below once their parts exist
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  function buildTabs() {
    showRandom();
    const tabs = $('tabs'); tabs.textContent = '';
    TABS.forEach(key => {
      const t = el('button', 'tab', key === 'Panel' ? panelName() : key); t.type = 'button'; t.setAttribute('role', 'tab');
      t.setAttribute('aria-selected', String(key === open));
      // with Trails off its two tabs grey out but stay, and still open, so Trails can be turned back on (D43)
      t.classList.toggle('idle', !S.driftOn && (key === 'Trails' || key === 'Warp'));
      t.onclick = () => { open = key; store.set('page', open); buildTabs(); $('page').scrollTop = 0; };
      tabs.append(t);
    });
    buildPage();
  }
  const showing = key => !menuAt && open === key;
  function buildPage() {
    if (menuAt) { buildMenu(); return; }
    views = []; queueMicrotask(() => { if (cues.page) cues.page(); });   // the scroll cue reads the page once it is built
    const page = $('page'), pin = $('pin'); page.textContent = ''; pin.textContent = '';
    let spec = null;
    if (open === 'Source') sourcePage(page);
    else if (open === 'Panel' && S.source === 'camera') cameraPanel(page);
    else if (open === 'Panel' && S.source === 'ndi') ndiPanel(page);
    else if (open === 'Panel') {
      pin.append(oscPin());
      const pages = SOURCES[S.source].pages;
      spec = pages.length > 1 ? pages[PARTS.indexOf(part)] : pages[0];
    } else if (open === 'Trails') {
      pin.append(makeLocalChoice('Trails', [['On', true], ['Off', false]], () => S.driftOn, v => { if (v !== S.driftOn) { S.driftOn = v; buildChain(); } }));
      spec = DRIFT_PAGES[0];
    } else spec = open === 'Warp' ? DRIFT_PAGES[1] : open === 'Colour' ? COLOUR_PAGES[0] : LFO_PAGES[0];
    pin.hidden = !pin.children.length;
    if (spec) renderSpec(page, spec);
  }
  // the controls of one page: its choices, then its faders, then its pads
  function renderSpec(page, p) {
    const box = el('div', 'choices');
    (p.longs || []).forEach(id => { const c = makeChoice(id); if (c) box.append(c); });
    if (box.children.length) page.append(box);
    let faders = null;
    if (p.floats) {
      faders = el('div', 'faders');
      if (p.label === 'LFO') faders.classList.add('pairs');   // LFO 1's two faders, then LFO 2's, kept apart (D53)
      // only the delay fader of the style chosen: Frames for Frames, Time for Smear
      const other = id => id === (smearing() ? 'drift.frames' : 'drift.echotime');
      p.floats.filter(id => !other(id)).forEach(id => { const f = makeFader(id); if (f) faders.append(f); });
      page.append(faders);
    }
    if (p.pads) {
      const pads = el('div', 'pads');
      p.pads.forEach(d => { const f = makePad(d); if (f) pads.append(f); });
      page.append(pads);
    }
    return faders;
  }
  // Source picks only Synth, Camera or NDI; Solo or Duo is chosen in the Osc panel
  function sourcePage(page) {
    const opts = [['Synth', 'synth'], ['Camera', 'camera']].concat(SOURCES.ndi ? [['NDI', 'ndi']] : []);
    const row = makeLocalChoice('Source', opts, () => SOURCES[S.source].synth ? 'synth' : S.source, v => {
      const want = v === 'synth' ? S.synth : v;
      if (want !== S.source || (v === 'camera' && !camera.stream)) { S.source = want; buildChain(); }
    });
    row.classList.add('big');
    const box = el('div', 'choices'); box.append(row); page.append(box);
    const help = el('div', 'sourcehelp');
    const line = (name, text) => { const p = el('p', 'say'); p.append(el('b', '', name), ': ' + text); help.append(p); };
    line('Synth', 'Nightbloom draws the pattern, Solo or Duo.');
    line('Camera', 'this device’s camera.');
    if (SOURCES.ndi) line('NDI', 'a picture from another app on the same network.');
    page.append(help);
  }
  // Solo | Duo and, with Duo, A | B | Mix share one row pinned at the top of the Osc panel, so they stay in reach
  function oscPin() {
    const row = el('div', 'pinrow');
    const sd = el('div', 'seg local sd'); sd.setAttribute('role', 'group'); sd.setAttribute('aria-label', 'Solo or Duo');
    [['Solo', 'osc'], ['Duo', 'modular']].forEach(([text, key]) => {
      const b = el('button', '', text); b.type = 'button'; b.setAttribute('aria-pressed', String(S.source === key));
      b.onclick = () => { if (key !== S.source) { S.source = key; buildChain(); } };
      sd.append(b);
    });
    row.append(sd);
    if (S.source === 'modular') {
      const parts = el('div', 'parts'); parts.setAttribute('role', 'group'); parts.setAttribute('aria-label', 'Duo part');
      PARTS.forEach(p => {
        const b = el('button', '', p); b.type = 'button'; b.setAttribute('aria-pressed', String(part === p));
        if (p !== 'Mix') b.setAttribute('aria-label', 'Osc ' + p);
        b.onclick = () => { part = p; store.set('oscPart', p); buildPage(); $('page').scrollTop = 0; };
        parts.append(b);
      });
      row.append(parts);
    }
    return row;
  }
  // the Camera panel: Front or Back, and one Zoom fader with a line on which zoom this camera has
  function cameraPanel(page) {
    let fb;
    if (camera.list.length > 1 && !hasFacing()) {
      // cameras that do not say which way they face (a computer with two): a short list by name, as in 1.1
      fb = makeLocalChoice('Camera', camera.list.map((d, k) => [cameraName(d, k), d.deviceId]), () => camera.id, pickCamera);
      fb.classList.add('stack', 'list');
    } else {
      fb = makeLocalChoice('Camera', [['Front', 'user'], ['Back', 'environment']], () => camera.facing, pickFacing);
      fb.classList.add('big');
      // one camera only (most computers): the other side has nothing to pick, so it greys out where it is (D43)
      if (camera.list.length < 2) fb.querySelectorAll('button').forEach((b, k) => b.classList.toggle('idle', ['user', 'environment'][k] !== camera.facing));
    }
    const box = el('div', 'choices'); box.append(fb); page.append(box);
    const row = el('div', 'faders camrow'), f = makeFader('cam.zoom'), note = el('div', 'camnote');
    const kind = el('p', 'say');
    if (!camera.stream) kind.textContent = 'Zoom works once the camera is on.';
    else if (camera.lens) kind.append(el('b', '', 'Lens zoom.'), ' This camera zooms with its own lens.');
    else kind.append(el('b', '', 'Crop zoom:'), ' this camera has no lens zoom, so Nightbloom crops into the picture, which gets softer as you zoom in.');
    note.append(kind, el('p', 'say', '0 is the widest view, 100 the closest.'));
    row.append(f, note); page.append(row);
  }
  // the NDI panel: which source, and the Discovery Server
  function ndiPanel(page) {
    const from = ndiIn.list.length ? makeLocalChoice('From', ndiIn.list.map(n => [n, n]), () => ndiIn.name, pickNdiIn)
      : makeLocalChoice('From', [['None found yet', '']], () => null, () => {});
    from.classList.add('stack', 'list');
    if (!ndiIn.list.length) from.querySelector('button').classList.add('idle');
    const box = el('div', 'choices'); box.append(from, discoveryChoice()); page.append(box, ndiInNote());
  }

  // ---- Menu: home base. It opens over the controls area, so the picture, the presets and the bottom bar stay -------
  const MENU = { presets: 'Presets', output: 'Output', midi: 'MIDI', random: 'Random', recordings: 'Recordings',
    backups: 'Backups and updates', install: 'Put it on your home screen', play: 'How to play', about: 'About' };
  // the text pages (D76): their content lives in index.html, kept in #docs while closed, so its ids stay wired
  const DOCS = { backups: 'docBackups', install: 'docInstall', play: 'docPlay', about: 'docAbout' };
  // a text page goes back to #docs whenever it is not the open page, so its buttons and notes are never lost
  const stowDocs = () => $('menuPage').querySelectorAll(':scope > .doc').forEach(d => $('docs').append(d));
  function setMenu(at) {
    const was = menuAt; menuAt = at || null;
    if (menuAt !== 'play') document.body.classList.remove('firstlook');   // the first-open dim lifts for good (D76)
    if (!menuAt) stowDocs();
    $('menuPanel').hidden = !menuAt;
    $('helpOpen').setAttribute('aria-expanded', String(!!menuAt)); $('helpOpen').setAttribute('aria-pressed', String(!!menuAt));
    $('menuPage').scrollTop = 0;
    // what Menu covers cannot be reached by keys or a screen reader while it is open
    for (const id of ['tabs', 'panelBox']) { const e = $(id); e.inert = !!menuAt; if (menuAt) e.setAttribute('aria-hidden', 'true'); else e.removeAttribute('aria-hidden'); }
    buildPage();
    // focus goes to Back or Close, never to a button that saves over or clears something
    if (menuAt) $('menuBack').focus({ preventScroll: true });
    else if (was) $('helpOpen').focus({ preventScroll: true });
  }
  $('helpOpen').onclick = () => setMenu(menuAt ? null : 'home');
  $('menuBack').onclick = () => setMenu(menuAt === 'home' ? null : 'home');
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !e.defaultPrevented && menuAt) { e.preventDefault(); setMenu(menuAt === 'home' ? null : 'home'); }
  });
  function buildMenu() {
    views = []; queueMicrotask(() => { if (cues.menu) cues.menu(); });
    const body = $('menuPage'), crumb = $('menuCrumb'), top = body.scrollTop;
    // a text page has nothing to rebuild: one already open stays exactly as it is (Random, a preset recall), so the
    // focus, an open paste box, its text and any selection are kept
    if (DOCS[menuAt] && $(DOCS[menuAt]).parentElement === body) return;
    // a text page can be scrolled by keys (arrows, Page Down) once the page itself has the focus
    if (DOCS[menuAt]) body.tabIndex = 0; else body.removeAttribute('tabindex');
    // a rebuild after Save, Rename or Clear keeps the focus on that button, or the row's Save, or Back
    const active = document.activeElement;
    const had = active && active.closest && active.closest('#menuPage') ? active.dataset.key || '-' : null;
    stowDocs();
    body.textContent = ''; crumb.textContent = '';
    if (menuAt === 'home') crumb.append(el('b', '', 'Menu'));
    else crumb.append('Menu › ', el('b', '', MENU[menuAt]));
    $('menuBack').textContent = menuAt === 'home' ? 'Close' : 'Back';
    if (menuAt === 'home') menuHome(body);
    else if (menuAt === 'presets') menuPresets(body);
    else if (menuAt === 'output') menuOutput(body);
    else if (menuAt === 'midi') menuMidi(body);
    else if (menuAt === 'random') menuRandom(body);
    else if (menuAt === 'recordings') menuRecordings(body, had);
    else if (DOCS[menuAt]) body.append($(DOCS[menuAt]));
    body.scrollTop = top;   // setMenu has already put a newly opened page at its top
    if (had) {
      const find = k => k && body.querySelector('[data-key="' + k + '"]');
      (find(had) || find('save' + had.replace(/\D/g, '')) || $('menuBack')).focus({ preventScroll: true });
    }
  }
  function menuHome(body) {
    const list = el('div', 'mlist');
    const item = (title, sub, go) => {
      const b = el('button', 'mitem'); b.type = 'button';
      const words = el('span', 'mwords'); words.append(el('b', '', title), el('span', '', sub));
      b.append(words, el('i', '', '›')); b.onclick = go; list.append(b);
    };
    item('Presets', 'Save, name and clear P1 to P8', () => setMenu('presets'));
    item('Output', 'Mode, detail' + (window.nxOut ? ', video out' : '') + (window.nxNdi ? ', NDI® out' : ''), () => setMenu('output'));
    item('MIDI', 'Learn, see and clear the map', () => setMenu('midi'));
    item('Random', 'What Random may change', () => setMenu('random'));
    if (shelf.use) item('Recordings', 'Save, share or delete what you recorded', () => setMenu('recordings'));
    item('Backups and updates', ready ? 'Version ' + ready.version + ' is ready' : 'Back up, restore, check for updates', () => setMenu('backups'));
    if (!SHELL) item('Put it on your home screen', 'Install it, then it opens with no internet', () => setMenu('install'));
    item('How to play', 'Light safety, the controls and the keys', () => setMenu('play'));
    item('About', 'Who made it, support this app, the version', () => setMenu('about'));
    body.append(list, el('p', 'ver', 'NXLX.Systems · version ' + (self.MOTHLIGHT_VERSION || '') + ' · ' + (SHELL ? 'App' : 'Web')));
  }
  function menuPresets(body) {
    const names = readNames(), box = el('div', 'plist');
    mems.forEach((m, k) => {
      const row = el('div', 'prow');
      row.append(el('b', '', 'P' + (k + 1)), el('span', 'nm' + (m ? '' : ' empty'), m ? names[k] || 'Saved' : 'Empty'));
      const acts = el('span', 'acts');
      const act = (text, label, go) => { const b = el('button', 'btn sm', text); b.type = 'button'; b.onclick = go;
        b.setAttribute('aria-label', label); b.dataset.key = text.toLowerCase() + k; acts.append(b); };
      // saving over a saved preset asks first, like Clear
      act('Save', 'Save to P' + (k + 1), () => { if (mems[k] && !confirm('Save over P' + (k + 1) + '? Its old settings go, and this cannot be undone.')) return; storeMem(k); buildMenu(); });
      if (m) act('Rename', 'Rename P' + (k + 1), () => {
        const typed = prompt('A name for P' + (k + 1) + ' (it shows here in Menu).', names[k] || '');
        if (typed === null) return;
        const n = readNames(); n[k] = typed.trim().slice(0, 40); store.set('memNames', n); buildMenu();
      });
      if (m) act('Clear', 'Clear P' + (k + 1), () => {
        if (!confirm('Clear P' + (k + 1) + '? Its settings go, and this cannot be undone.')) return;
        mems = readMems(); mems[k] = null; store.set('mems', mems);
        const n = readNames(); n[k] = ''; store.set('memNames', n);
        if (lastMem === k) lastMem = -1;
        buildMems(); buildMenu();
      });
      row.append(acts); box.append(row);
    });
    body.append(box, el('p', 'say', 'Tap a tile in the preset row to recall it. Holding a tile saves to it too.'));
  }
  function menuOutput(body) {
    const p = OUTPUT_PAGES[0], box = el('div', 'choices');
    const mode = makeChoice('colour.mode'); if (mode) box.append(mode);   // none while the synth has not built
    const detail = makeLocalChoice('Detail', DETAIL, () => S.detail, v => { S.detail = v; slow = 0; engine.setScale(v); buildPage(); save(); });
    // Video out holds its own size, and the setting comes back after; a recording keeps one size for the whole take
    detail.classList.toggle('idle', videoOut.on || rec.on);
    box.append(detail);
    // Invert, Video out and NDI out side by side, so the page fits a small window with no scrolling (D64)
    const small = [makeChoice('colour.invert')].filter(Boolean);
    if (window.nxOut) { const vo = makeLocalChoice('Video out', [['Off', false], ['On', true]], () => videoOut.on, setVideoOut);
      vo.classList.toggle('idle', rec.on); small.push(vo); }   // Video out sets the drawing size, so it waits for the take to end
    if (window.nxNdi) small.push(makeLocalChoice('NDI® out', [['Off', false], ['On', true]], () => ndiOut.on, setNdiOut));
    if (small.length > 1) { const trio = el('div', 'trio'); small.forEach(c => { c.classList.add('stack'); trio.append(c); }); box.append(trio); }
    else if (small.length) box.append(small[0]);
    if (window.nxNdi && window.nxNdiIn && window.nxNdiIn.setDiscovery) box.append(discoveryChoice());
    body.append(box);
    const where = el('p', 'num-small', videoOut.text()); where.id = 'outInfo'; where.hidden = !videoOut.on; body.append(where);
    const faders = renderSpec(body, { floats: p.floats }) || el('div', 'faders');
    if (!faders.parentNode) body.append(faders);
    // beside the faders, so the page stays the same height with Video out on
    const info = el('div', 'num-small'); info.id = 'renderInfo';
    const gi = engine.info(), sz = engine.size, dr = S.drift;
    const line = el('p', '', 'Drawing ' + sz[0] + ' x ' + sz[1] + ', WebGL ' + gi.webgl + '. '
      + (dr && dr.framesMax ? 'Frames reaches ' + Math.min(60, dr.framesMax) + ' back. ' : '')
      + (dr && dr.historySeconds ? 'Smear keeps ' + dr.historySeconds.toFixed(0) + ' s.' : 'Smear needs WebGL 2.'));
    line.title = gi.gpu + ', ' + gi.precision + ' precision';
    info.append(line);
    if (window.nxNdi) info.append(ndiNote());
    faders.append(info);
  }
  function menuMidi(body) {
    const go = el('button', 'btn big', 'MIDI learn'); go.type = 'button'; go.id = 'learnGo';
    go.onclick = () => { setMenu(null); setLearning(true); };
    const state = el('p', 'say');
    state.textContent = !SHELL && !navigator.requestMIDIAccess ? 'This browser has no Web MIDI, so a controller cannot be learnt here. Chrome or Edge on a computer, or Chrome on Android, have it.'
      : ports ? (ports === 1 ? '1 MIDI device connected.' : ports + ' MIDI devices connected.') : 'No MIDI device connected yet.';
    body.append(go, el('p', 'say', 'Tap MIDI learn, tap a control, then move a knob. Tap Done at the top to finish.'), state);
    midiMap = store.get('midi', {});   // another tab may have learnt since
    const keys = Object.keys(midiMap);
    const list = el('div', 'plist');
    keys.sort((a, b) => controlName(midiMap[a]).localeCompare(controlName(midiMap[b]))).forEach(key => {
      const row = el('div', 'prow wide');
      const [kind, ch, n] = key.split(':');
      row.append(el('span', 'nm', controlName(midiMap[key])), el('span', 'num-small', (kind === 'cc' ? 'Knob ' : 'Note ') + n + ', ch ' + (+ch + 1)));
      const clear = el('button', 'btn sm', 'Clear'); clear.type = 'button'; clear.dataset.key = 'map:' + key;
      clear.setAttribute('aria-label', 'Clear the mapping for ' + controlName(midiMap[key]));
      clear.onclick = () => { midiMap = store.get('midi', {}); delete midiMap[key]; store.set('midi', midiMap); buildMenu(); };
      const acts = el('span', 'acts'); acts.append(clear); row.append(acts); list.append(row);
    });
    if (keys.length) {
      body.append(el('p', 'caption', 'The map'), list);
      const all = el('button', 'btn', 'Clear the whole map'); all.type = 'button';
      all.onclick = () => { if (confirm('Clear every mapped knob and button? This cannot be undone.')) { midiMap = {}; store.set('midi', midiMap); buildMenu(); } };
      const row = el('div', 'helpbtns'); row.append(all); body.append(row);
    } else body.append(el('p', 'say', 'Nothing is mapped yet.'));
  }
  // what a mapped knob moves, in the words on screen
  const ACT_NAMES = { freeze: 'Freeze', fade: 'Fade', clear: 'Clear', random: 'Random', perform: 'Perform', record: 'Record', black: 'Blackout' };
  const WARP_IDS = ['drift.mirror', 'drift.turn', 'drift.zoom', 'drift.shiftx', 'drift.shifty'];
  function controlName(id) {
    if (id.startsWith('mem:')) return 'Preset P' + (+id.slice(4) + 1);
    if (id.startsWith('act:')) return ACT_NAMES[id.slice(4)] || id.slice(4);
    const name = id.slice(id.indexOf('.') + 1), group = id.slice(0, id.indexOf('.'));
    // a control of the source not playing (Duo's, while Solo plays) is named from that source's shader
    const other = group === 'gen' && Object.keys(genISF).map(k => genISF[k].inputs.find(i => i.NAME === name)).find(Boolean);
    const c = param(id) || (other ? { spec: other } : null);
    const outIds = OUTPUT_PAGES[0].longs.concat(OUTPUT_PAGES[0].floats);
    const where = group === 'gen' ? (name.startsWith('a_') ? 'Osc A' : name.startsWith('b_') ? 'Osc B' : 'Osc') : group === 'cam' ? 'Camera' : group === 'drift' ? (WARP_IDS.indexOf(id) >= 0 ? 'Warp' : 'Trails')
      : group === 'colour' ? (outIds.indexOf(id) >= 0 ? 'Output' : 'Colour') : name === 'cycle' ? 'Colour' : 'LFO';
    return where + ', ' + (c ? c.spec.LABEL : name);
  }
  function menuRandom(body) {
    const box = el('div', 'choices'); box.append(makeRandomRow()); body.append(box);
    body.append(el('p', 'say', 'Random only changes the groups lit here, and never Output. With Camera or NDI it leaves Osc alone; with Trails off, Trails and Warp.'));
  }

  // ---- presets -----------------------------------------------------------------------------------------------
  function readMems() { const m = store.get('mems', null); return Array.isArray(m) && m.length === 8 ? m : new Array(8).fill(null); }
  // names live in Menu only, in their own key, so the presets themselves keep the format of 1.1 (D64)
  function readNames() { const n = store.get('memNames', null); return Array.isArray(n) && n.length === 8 ? n.map(x => typeof x === 'string' ? x : '') : new Array(8).fill(''); }
  let mems = readMems(), lastMem = -1;
  function buildMems() {
    const box = $('mems'); box.textContent = '';
    mems.forEach((m, k) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'mem' + (m ? '' : ' empty');
      const t = document.createElement('b'); t.textContent = 'P' + (k + 1);
      const s = document.createElement('small'); s.textContent = m ? 'Saved' : 'Empty';
      const bar = document.createElement('i'); bar.className = 'hold';
      b.append(t, s, bar); b.setAttribute('aria-pressed', String(k === lastMem));
      b.setAttribute('aria-label', 'Preset ' + (k + 1) + (m ? ', saved. Enter recalls it, Shift and Enter saves over it' : ', empty. Shift and Enter saves it'));
      b.addEventListener('keydown', e => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        if (e.repeat || learnPick(controls['mem:' + k], b, e)) return;
        if (e.shiftKey) storeMem(k); else recallMem(k);
      });
      let timer = 0, held = false, t0 = 0;
      const anim = () => { if (!timer) return; bar.style.width = Math.min(100, (performance.now() - t0) / 6) + '%'; requestAnimationFrame(anim); };
      b.addEventListener('pointerdown', e => {
        if (learnPick(controls['mem:' + k], b, e)) return;
        held = false; t0 = performance.now(); requestAnimationFrame(anim);
        timer = setTimeout(() => { held = true; timer = 0; bar.style.width = '0'; storeMem(k); }, 600);
      });
      const up = () => { if (timer) { clearTimeout(timer); timer = 0; bar.style.width = '0'; if (!held) recallMem(k); } };
      b.addEventListener('pointerup', up); b.addEventListener('pointerleave', () => { if (timer) { clearTimeout(timer); timer = 0; bar.style.width = '0'; } });
      control('mem:' + k, { kind: 'button', press: () => recallMem(k) });
      box.append(b);
    });
  }
  function storeMem(k) { mems = readMems(); mems[k] = snapshot(); store.set('mems', mems);   // another tab may have saved since
    lastMem = k; buildMems(); if (menuAt === 'presets') buildMenu(); }
  function recallMem(k) { if (!mems[k]) return; lastMem = k; restore(mems[k]); buildMems(); }

  // ---- transport ---------------------------------------------------------------------------------------------
  function action(name, fn) { const b = $(name); control('act:' + name, { kind: 'button', press: fn }); b.addEventListener('click', e => { if (learnPick(controls['act:' + name], b, e)) return; fn(); }); }
  // the three states are set, never only flipped, so a second screen can be given them as they are
  function setFrozen(v) { S.frozen = v; $('freeze').setAttribute('aria-pressed', String(v)); $('chipFrozen').hidden = !v; relay(true); }
  function setFaded(v) { S.faded = v; $('fade').setAttribute('aria-pressed', String(v)); relay(true); }
  let setBlack = () => {};
  action('freeze', () => setFrozen(!S.frozen));
  action('fade', () => setFaded(!S.faded));
  // Clear wipes the trails and keeps them wiped for a moment, so the clean picture shows before they build again
  // (wiped for one frame only, they grew back before anyone could see it). Nothing to clear while Trails are off.
  const CLEAR_HOLD = 300;
  let clearHold = 0;
  function clearTrails() { clearHold = performance.now() + CLEAR_HOLD; engine.clear(); }
  action('clear', () => { if (!S.driftOn) return; clearTrails(); relayClear(); });
  action('random', randomise);
  action('perform', () => setPerform(!S.perform));
  // Record starts only from its own button, or a MIDI button someone mapped to it on purpose: never from a preset or Random
  action('record', () => { if (rec.on) recStop(); else recStart(); });
  // Blackout: hold to black, tap to come back
  (function () {
    const b = $('black'), bar = b.querySelector('.hold'); let timer = 0, t0 = 0;
    const anim = () => { if (!timer) return; bar.style.width = Math.min(100, (performance.now() - t0) / 6) + '%'; requestAnimationFrame(anim); };
    setBlack = v => { S.black = v; S.level = v || S.faded ? 0 : 1; $('chipBlack').hidden = !v; b.setAttribute('aria-pressed', String(v)); relay(true); };
    control('act:black', { kind: 'button', press: () => setBlack(!S.black) });
    b.addEventListener('pointerdown', e => {
      if (learnPick(controls['act:black'], b, e)) return;
      if (S.black) { setBlack(false); return; }
      t0 = performance.now(); timer = setTimeout(() => { timer = 0; bar.style.width = '0'; setBlack(true); }, 600); requestAnimationFrame(anim);
    });
    // from a keyboard, Enter or Space goes to black and back, as a mapped MIDI button does
    b.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      if (e.repeat || learnPick(controls['act:black'], b, e)) return;
      setBlack(!S.black);
    });
    const cancel = () => { if (timer) { clearTimeout(timer); timer = 0; bar.style.width = '0'; } };
    b.addEventListener('pointerup', cancel); b.addEventListener('pointerleave', cancel);
  })();

  // Random stays in the useful middle of each control, and always comes out moving slowly and bright enough to read
  // What Random may change, chosen in Menu, Random and kept on this device. Output is never touched
  const RANDOM_GROUPS = [['osc', 'Osc'], ['trails', 'Trails'], ['transform', 'Warp'], ['colour', 'Colour'], ['lfo', 'LFO']];
  // with Reduce motion set on the device, Random leaves the LFOs alone until it is turned on here
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const randomIn = Object.assign({ osc: true, trails: true, transform: true, colour: true, lfo: !calm }, store.get('random', null));
  const randomLive = g => g === 'osc' ? !picture() : g === 'trails' || g === 'transform' ? S.driftOn : true;
  const randomOn = g => randomIn[g] === true && randomLive(g);
  function showRandom() { $('random').classList.toggle('idle', !RANDOM_GROUPS.some(g => randomOn(g[0]))); }
  function makeRandomRow() {
    const row = document.createElement('div'); row.className = 'choice';
    const lab = document.createElement('span'); lab.className = 'caption'; lab.textContent = 'Random';
    const seg = document.createElement('div'); seg.className = 'seg local';
    RANDOM_GROUPS.forEach(([g, text]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = text;
      const draw = () => { b.setAttribute('aria-pressed', String(randomIn[g] === true)); b.classList.toggle('idle', !randomLive(g)); };
      b.onclick = () => { randomIn[g] = randomIn[g] !== true; store.set('random', randomIn); draw(); showRandom(); };
      seg.append(b); draw();
    });
    row.append(lab, seg); return row;
  }
  // Random also picks Solo or Duo while the synth plays (never to or from Camera or NDI), rolls the values, then looks
  // at the real picture and brings it into a readable range (D63)
  let randomBusy = false;
  async function randomise() {
    if (randomBusy) return;   // a change of source is still being built
    if (randomOn('osc') && !picture() && Math.random() < 0.5) {
      randomBusy = true;
      try { S.source = S.source === 'osc' ? 'modular' : 'osc'; await buildChain(); }
      finally { randomBusy = false; }
    }
    rollValues();
    keepReadable(0);
  }
  // Random's promise is a picture that is never too dark and never blown out. How light it comes out depends on
  // everything at once (the trails' key and feed, Duo's mix, the palette), so after a Random the app reads its own
  // picture once the trails have settled and nudges Brightness until the average sits between DIM and GLARE. A picture
  // that stays near black even at full Brightness is rolled again. A Freeze, Fade, Blackout or another Random stops it.
  const DIM = 50, GLARE = 190;
  let lightCheck = 0, lightBuf = null;
  function meanLight() {
    const [w, h] = engine.size, n = w * h * 4;
    if (!lightBuf || lightBuf.length !== n) lightBuf = new Uint8Array(n);
    engine.readFrame(lightBuf);
    let sum = 0, count = 0;
    for (let k = 0; k < n; k += 28) { sum += lightBuf[k] * 0.3 + lightBuf[k + 1] * 0.59 + lightBuf[k + 2] * 0.11; count++; }
    return sum / count;
  }
  function keepReadable(tries) {
    const my = ++lightCheck;
    setTimeout(() => {
      if (my !== lightCheck) return;
      if (S.fade) { keepReadable(tries); return; }   // a change of source is still fading across
      const c = param('colour.bright');
      if (!c || S.frozen || S.black || S.faded || S.level < 1 || picture() || tries >= 6) return;
      const m = meanLight(), was = c.get();
      if (m >= DIM && m <= GLARE) return;
      if (m < DIM && (m < 6 || was >= 1.85)) { if (tries >= 3) return; rollValues(); }
      else if (m < DIM) c.set(Math.min(1.9, was * Math.min(1.6, Math.pow(DIM * 1.3 / Math.max(m, 8), 0.8))));
      else c.set(Math.max(0.35, was * Math.pow(GLARE * 0.85 / m, 0.8)));
      refresh(); save();
      keepReadable(tries + 1);
    }, tries ? 450 : 900);
  }
  function rollValues() {
    const between = (lo, hi) => lo + Math.random() * (hi - lo);
    const chance = p => Math.random() < p;
    const roll = id => {
      const c = param(id);
      if (!c) return;
      if (c.kind === 'long') c.set(c.spec.VALUES[Math.floor(Math.random() * c.spec.VALUES.length)]);
      else c.setNorm(c.zero ? between(0.3, 0.7) : between(0.2, 0.75));
    };
    const off = id => { const c = param(id); if (c) c.set(0); };
    const d = S.drift.values, r = S.rig.values;
    if (randomOn('osc')) {
      SOURCES[S.source].pages.forEach(p => { p.longs.concat(p.floats).forEach(roll); });
      const mixed = param('gen.mix_mode'), dims = mixed && mixed.get() >= 2;   // Multiply and Difference are dark enough without a window
      if (dims || chance(0.6)) { off('gen.shape'); off('gen.shape_kind'); }
      const win = param('gen.shape_size'); if (win) win.set(between(0.7, 1));   // a small window leaves the frame mostly black
      // Solo's window is a fixed size, and with Black around it the frame is mostly black (brightness 8 to 22 of 255
      // on the Fire), so a Random that keeps a window keeps a glow outside it (D44), never a faint one (D47). Black
      // outside stays his to choose.
      if (S.source === 'osc' && S.gen.values.shape !== 0) {
        const around = param('gen.around'), glow = param('gen.glow');
        if (around) around.set(1);
        if (glow) glow.set(between(0.45, 0.85));
      }
      // Solo's Speed stays slow, either way round, as Duo's two Speeds roll both ways (D81)
      const rate = param('gen.rate'); if (rate) rate.set(between(0.05, 0.3) * (chance(0.5) ? 1 : -1));
    }
    if (randomOn('trails')) {
      roll('drift.edges');
      const lights = S.gen.values.wave !== 3 && chance(0.25);   // keying into the lights swaps them for fading trails, so only the very brightest go
      Object.assign(d, { feed: between(0.86, 0.98), key: lights ? between(0.05, 0.15) : between(0.15, 0.4), keyinto: lights ? 1 : 0, sharpen: chance(0.5) ? 0 : between(0.1, 0.6) });
      Object.assign(d, { echo: chance(0.5) ? 0 : between(0.4, 0.9), echotime: between(0.2, 1), frames: 3 + Math.floor(Math.random() * 18) });
    }
    if (randomOn('transform')) {
      ['drift.zoom', 'drift.turn', 'drift.shiftx', 'drift.shifty'].forEach(roll);
      d.mirror = chance(0.5) ? 0 : 1 + Math.floor(Math.random() * 3);
    }
    if (randomOn('colour')) {
      // Add, Multiply and Heat already run bright, and would blow out at the usual level
      if (!picture()) S.colour.values.palette = 1 + Math.floor(Math.random() * 3);
      const mix = param('gen.mix_mode'), hot = S.colour.values.palette === 3 || (mix && (mix.get() === 1 || mix.get() === 2));
      Object.assign(S.colour.values, { hue: Math.random(), spread: between(0.4, 1.1), contrast: hot ? 1 : 1.25, bright: hot ? 0.85 : S.source === 'modular' ? 1.05 : 1.1, sat: between(0.7, 1.1) });
      r.cycle = chance(0.6) ? 0 : (chance(0.5) ? -1 : 1) * between(0.01, 0.05);
    }
    if (randomOn('lfo')) {
      [1, 2].forEach(n => {
        const open = LFO_TO.map((_, k) => k).filter(k => k > 0 && !lfoDead(k));
        r['lfo' + n + '_to'] = chance(0.5) || !open.length ? 0 : open[Math.floor(Math.random() * open.length)];
        r['lfo' + n + '_shape'] = Math.floor(Math.random() * 3);
        r['lfo' + n + '_rate'] = between(0.03, 0.3);
        r['lfo' + n + '_depth'] = between(0.15, 0.6);
      });
    }
    refresh(); save();
  }
  // Back to a known, readable picture, for the tests (window.mothlight.reset). Presets, MIDI, the source and the output settings stay.
  function resetPatch() {
    const base = stage => Object.assign(stage.values, MothlightCore.defaults(stage.isf));
    const keep = { mode: S.colour.values.mode, invert: S.colour.values.invert, matte: S.colour.values.matte, soft: S.colour.values.soft };
    for (const k in S.stages) base(S.stages[k]);
    if (S.stages.osc) S.stages.osc.values.spread = 0;
    base(S.drift); S.drift.values.hueturn = 0;
    base(S.colour); Object.assign(S.colour.values, keep);
    Object.assign(S.rig.values, MothlightCore.defaults(RIG.isf));
    phase.cycle = 0;
    engine.clear(); buildPage(); save();
  }

  // ---- perform, full screen, wake lock -----------------------------------------------------------------------
  let wake = null, backTimer = 0;
  async function setPerform(on) {
    if (on) goFullscreen();   // first, while the tap still counts as the person's own: a browser only allows it then
    S.perform = on; document.body.classList.toggle('perform', on);
    if (on) document.body.classList.remove('firstlook');
    $('back').hidden = true;
    try { if (on && navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); else if (wake) { wake.release(); wake = null; } } catch (e) {}
  }
  canvas.addEventListener('pointerdown', () => {
    if (!S.perform) return;
    $('back').hidden = false; clearTimeout(backTimer); backTimer = setTimeout(() => { $('back').hidden = true; }, 3000);
  });
  $('back').onclick = () => setPerform(false);
  document.addEventListener('visibilitychange', async () => { if (S.perform && !document.hidden && navigator.wakeLock) try { wake = await navigator.wakeLock.request('screen'); } catch (e) {} });

  const rootEl = document.documentElement;
  const isFull = () => document.fullscreenElement || document.webkitFullscreenElement;
  // the NXLX Panel launcher, when the Android app finds it on this device: back to the node's panel, Nightbloom keeps running
  if (SHELL && window.nxPanel && nxPanel.here()) {
    $('panel').hidden = false;
    $('panel').onclick = () => nxPanel.open();
    window.mothlightPanelFailed = () => say('The NXLX Panel did not open. Open it from its icon.');
  }
  // The full screen button in the pink bar (D82) is Perform, and where the old Full screen word button showed (a
  // browser with full screen, not the apps, not an upright phone) the same tap also asks the browser for full screen.
  // It stays full screen after Show controls, as the old button did, so the Fire's browser keeps its bars hidden.
  const UPRIGHT_PHONE = '(max-width:700px) and (min-height:521px)';
  async function goFullscreen() {
    const goFull = rootEl.requestFullscreen || rootEl.webkitRequestFullscreen;
    if (SHELL || !goFull || isFull() || matchMedia('(display-mode: fullscreen)').matches || matchMedia(UPRIGHT_PHONE).matches) return;
    try { const p = goFull.call(rootEl); if (p && p.then) await p; } catch (e) { return; }
    try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } catch (e) {}
  }

  // ---- Record (D85): the clean picture to a video file ---------------------------------------------------------
  // The drawing canvas only (no controls, no messages, no REC chip), 30 frames a second, no sound, at the drawing
  // size. MP4 (H.264) where the browser can make it, else WebM. Nothing is uploaded: on the web the file is saved the
  // way a backup is (the share sheet where there is one, else a download); the Windows app writes it straight into
  // Videos\Nightbloom, a second at a time, through nxVideo (windows/shim.js), so a long take never sits in memory.
  // Where Record shows, the one switch: the web and the Windows app now; the Android and iOS apps in later releases
  // (Android with a chunk bridge and the Save screen, iOS natively), so they hide it for now.
  const UA = navigator.userAgent, UA_APP = UA.split('NXLXMothlight/')[1] || '';
  const SHELL_KIND = !SHELL ? 'web' : /\bWindows\b/.test(UA_APP) ? 'windows' : /Android/.test(UA) ? 'android' : 'ios';
  const RECORD_IN = { web: true, windows: true, android: false, ios: false };
  // H.264 in MP4 first, then WebM; a bare video/mp4 last (an older Safari, whose MP4 is always H.264)
  const REC_TYPES = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.4d0028', 'video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1',
    'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  const recType = () => { try { return window.MediaRecorder && MediaRecorder.isTypeSupported ? REC_TYPES.find(t => MediaRecorder.isTypeSupported(t)) || '' : ''; } catch (e) { return ''; } };
  // a phone or tablet: a touch screen and no mouse or trackpad. The Windows app is always a computer
  const handheld = SHELL_KIND === 'web' && matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches;
  // a weak device (the Fire class: 1 or 2 GB, or the Fire's own browser) records with Detail held at Half: 512 x 288
  // on the Fire 7, and no extra drawing, where a scaled copy of the picture would cost a second draw every frame
  const weak = (navigator.deviceMemory && navigator.deviceMemory <= 2) || /\bSilk\/|; KF[A-Z]{3,6}\b/.test(UA);
  // the most a take on the web may hold in memory before it stops and saves by itself (the Windows app writes as it
  // goes, so it keeps the time limit only)
  const MB = 1048576;
  const rec = {
    can: RECORD_IN[SHELL_KIND] && !OUT && !!canvas.captureStream && !!recType(),
    on: false, saving: false, take: null, timer: 0, seq: 0, type: '',
    weak, limitMs: (handheld ? 10 : 30) * 60000, warnMs: 60000, watchMs: 30000,   // then it stops and saves by itself, a minute's warning first
    capBytes: (handheld ? 500 : 1536) * MB,
    sink: null,   // a test hook: given (blob, name) instead of saving, so a test sees the file with no real download
    // the settings as they stand, for the tests: the limits, the cap, and how this device was read
    settings() { return { limitMs: this.limitMs, warnMs: this.warnMs, capBytes: this.capBytes, handheld, weak: this.weak, kind: SHELL_KIND, disk: !!window.nxVideo }; }
  };
  $('record').hidden = !rec.can;
  const mmss = ms => { const s = Math.floor(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  // the title gives its place to MIDI learn's bar or the REC chip
  function showTitle() { document.querySelector('.place h1').hidden = learning || rec.on || rec.saving; $('recBar').hidden = !(rec.on || rec.saving); }
  function recShow() {
    const b = $('record'), t = rec.take;
    b.setAttribute('aria-pressed', String(rec.on));
    b.disabled = rec.saving;   // until the last take is saved, so two takes never meet
    b.setAttribute('aria-label', rec.on ? 'Stop recording' : rec.saving ? 'Saving the recording' : 'Record');
    b.title = rec.on ? 'Stop recording and save the file' : rec.saving ? 'Saving the recording' : 'Record the picture to a video file';
    const time = rec.saving ? 'SAVING' : mmss(rec.on && t ? performance.now() - t.t0 : 0);
    $('recTime').textContent = time; $('recMarkTime').textContent = time;
    document.body.classList.toggle('recording', rec.on || rec.saving);   // the REC mark over the picture alone
    showTitle();
    if (menuAt === 'output') buildPage();   // Detail and Video out rest while it records
  }
  // the size goes back after a take: the hold lets go, and Detail returns to the setting (a preset recalled during
  // the take may have changed it); the automatic Detail drop starts counting afresh
  function release(t) {
    if (t.released) return;
    t.released = true;
    if (t.wake) { t.wake.release().catch(() => {}); t.wake = null; }
    engine.holdSize(false);
    if (engine.scale !== S.detail) engine.setScale(S.detail);
    slow = 0;
  }
  // ---- Recordings (D87): on the web every piece of a take is written into this browser's own storage as it comes, so
  // a take is kept with no question asked, and what was written outlives a closed page. Menu, Recordings lists them.
  // Where the storage is missing, full or too slow, the take (still held in memory) is saved the older way.
  const shelf = {
    use: rec.can && SHELL_KIND === 'web' && !!window.indexedDB, waitMs: 10000, liveMs: 10000, db: null,
    open() {
      if (!this.db) this.db = new Promise((ok, no) => {
        const q = indexedDB.open('nightbloom-recordings', 1);
        q.onupgradeneeded = () => { q.result.createObjectStore('takes', { keyPath: 'id' }); q.result.createObjectStore('pieces'); };
        q.onsuccess = () => { q.result.onversionchange = () => { q.result.close(); this.db = null; }; q.result.onclose = () => { this.db = null; }; ok(q.result); };
        q.onerror = () => no(q.error); q.onblocked = () => no(new Error('blocked'));
      }).catch(e => { this.db = null; throw e; });
      return this.db;
    },
    // one transaction: resolved only when it is committed. A connection the browser has dropped (Safari does, behind
    // another app) is opened afresh, once; an aborted transaction stored nothing, so running it again is safe
    async run(mode, work) {
      for (let again = false; ; again = true) {
        const db = await this.open();
        try {
          return await new Promise((ok, no) => {
            const x = db.transaction(['takes', 'pieces'], mode), out = {};
            x.oncomplete = () => ok(out.value); x.onabort = () => no(out.error || x.error || new Error('not stored')); x.onerror = () => {};
            work(x.objectStore('takes'), x.objectStore('pieces'), out, x);
          });
        } catch (e) {
          if (again || !/^(InvalidState|Unknown)Error$/.test(e && e.name)) throw e;
          if (this.db && await this.db.catch(() => null) === db) this.db = null;
          try { db.close(); } catch (e2) {}
        }
      }
    },
    // the row and its piece change together. A row deleted meanwhile (another window) stops the take's writing
    change(id, fn) {
      return this.run('readwrite', (takes, pieces, out, x) => { takes.get(id).onsuccess = e => {
        const row = e.target.result;
        if (!row) { out.error = new Error('deleted'); x.abort(); return; }
        fn(row, pieces); row.seen = Date.now(); takes.put(row);
      }; });
    },
    begin(t) {
      t.key = t.name + '-' + Math.random().toString(36).slice(2, 8); t.kept = 0; t.n = 0;
      t.shelf = this.run('readwrite', takes => takes.put({ id: t.key, name: t.name, type: t.type, at: Date.now(), seen: Date.now(), n: 0, bytes: 0, done: false }));
      t.shelf.catch(e => { t.shelfBad = e; });
    },
    piece(t, blob) {
      // its place and the length so far are fixed here, so a write that runs twice cannot store a piece twice
      t.shelf = t.shelf.then(() => blob.arrayBuffer()).then(buf => { const i = t.n, sum = t.kept + buf.byteLength;
        return this.change(t.key, (row, pieces) => { pieces.put(buf, [t.key, i]); row.n = i + 1; row.bytes = sum; }).then(() => { t.n = i + 1; t.kept = sum; }); });
      t.shelf.catch(e => { t.shelfBad = e; });
    },
    // 'kept': the whole take is stored. 'failed': it is not. 'slow': no answer yet (t.all still tells, later). The wait
    // counts only while the page is in view: a page behind another app gets no answers
    end(t, size) {
      t.all = t.shelf.then(() => { if (t.kept !== size) throw new Error('not whole'); return this.change(t.key, row => { row.done = true; row.late = !!t.late; row.away = !!t.away; }); });
      return new Promise(r => {
        const step = Math.min(1000, this.waitMs / 4); let left = this.waitMs;
        const clock = setInterval(() => { if (document.hidden || (left -= step) > 0) return; clearInterval(clock); r('slow'); }, step);
        t.all.then(() => { clearInterval(clock); r('kept'); }, e => { t.shelfBad = e; clearInterval(clock); r('failed'); });
      });
    },
    // what a failed write left behind: nothing at all goes away, a part says that it is one
    leave(t) {
      return this.run('readwrite', (takes, pieces) => { takes.get(t.key).onsuccess = e => { const row = e.target.result; if (!row) return; if (!row.n) takes.delete(t.key); else { row.part = true; takes.put(row); } }; }).catch(() => {});
    },
    list() { return this.run('readonly', (takes, pieces, out) => { takes.getAll().onsuccess = e => { out.value = e.target.result.sort((a, b) => b.at - a.at); }; }); },
    // one piece at a time, each handed to the browser as a Blob, so a long take is not all in the page at once. Only the
    // latest file is kept ready (for Share's second tap)
    ready: null,
    async file(row) {
      if (this.ready && this.ready.id === row.id) return this.ready.file;
      this.ready = null;
      const parts = [];
      for (let i = 0; i < row.n; i++) {
        const buf = await this.run('readonly', (takes, pieces, out) => { pieces.get([row.id, i]).onsuccess = e => { out.value = e.target.result; }; });
        if (!buf) throw new Error('a piece of it is missing');
        parts.push(new Blob([buf]));
      }
      const file = new File(parts, row.name, { type: row.type });
      this.ready = { id: row.id, file };
      return file;
    },
    drop(id) { return this.run('readwrite', (takes, pieces) => { takes.delete(id); pieces.delete(IDBKeyRange.bound([id, 0], [id, Infinity])); }); }
  };
  rec.shelf = shelf;   // for the tests
  const sizeText = n => n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1000)) + ' KB';
  function download(file) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  // the page in Menu. A row is named by its file; the list is read afresh each time the page opens or a take ends
  let recsSay = '';
  async function menuRecordings(body, had) {
    const box = el('div', 'plist'), info = el('p', 'say', 'Reading the list.'); info.id = 'recsInfo'; info.setAttribute('role', 'status');
    body.append(box, info, el('p', 'say', 'Recordings stay in this browser on this device until you delete them. Clearing the website\'s data deletes them, and a browser may clear them by itself, so save the ones you want to keep.'));
    let rows;
    try { rows = await shelf.list(); } catch (e) { info.textContent = 'This browser does not let Nightbloom keep recordings. A take is sent to your downloads instead.'; return; }
    if (!box.isConnected) return;
    const said = recsSay; recsSay = '';
    info.textContent = (said ? said + ' ' : '') + (rows.length ? rows.length + (rows.length === 1 ? ' recording, ' : ' recordings, ') + sizeText(rows.reduce((n, r) => n + r.bytes, 0)) + '.' : 'No recordings yet. Tap Record, then Stop.');
    for (const row of rows) {
      const live = !row.done && !row.part && Date.now() - row.seen < shelf.liveMs, e = el('div', 'prow recrow');
      const name = el('span', 'nm', row.name.replace(/^nightbloom-/, '')); name.title = row.name;
      const words = el('span', 'recwords'); e.append(words);
      words.append(name, el('span', 'num-small', sizeText(row.bytes) + (live ? ', recording' : row.done ? row.late ? ', cut short' : '' : row.part ? ', part only: the whole take was handed to your browser' : ', cut short')));
      const acts = el('span', 'acts');
      const act = (text, go) => { const b = el('button', 'btn sm', text); b.type = 'button'; b.dataset.key = text.toLowerCase() + ':' + row.id; b.setAttribute('aria-label', text + ' ' + row.name);
        b.onclick = async () => { if (b.dataset.busy) return; b.dataset.busy = '1'; b.setAttribute('aria-disabled', 'true'); try { await go(); } catch (err) { info.textContent = 'That did not work: ' + (err && err.message || err) + '. The recording is still here.'; } delete b.dataset.busy; b.removeAttribute('aria-disabled'); }; acts.append(b); };
      const load = () => shelf.file(row);
      if (!live && row.n) {
        act('Save', async () => { info.textContent = 'Reading it.'; download(await load()); shelf.ready = null; info.textContent = 'Handed to your browser. It stays in this list until you delete it.'; });
        let can = false; try { can = !!navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(1)], row.name, { type: row.type })] }); } catch (err) {}
        if (can) act('Share', async () => {
          info.textContent = 'Reading it.';
          const file = await load();
          try { await navigator.share({ files: [file] }); shelf.ready = null; info.textContent = 'Shared. It stays in this list until you delete it.'; }
          // a long take takes a while to read, and the browser then wants a fresh tap: the file is ready for it
          catch (err) { info.textContent = err.name === 'AbortError' ? 'Not shared. The recording is still here.' : err.name === 'NotAllowedError' ? 'It is ready now. Tap Share once more.' : 'It could not be shared here. Use Save.'; }
        });
      }
      if (!live) act('Delete', async () => { if (!confirm('Delete ' + row.name + '? This cannot be undone.')) return; await shelf.drop(row.id); if (shelf.ready && shelf.ready.id === row.id) shelf.ready = null; recsSay = 'Deleted ' + row.name + '.'; buildMenu(); });
      e.append(acts); box.append(e);
    }
    // the rows come after buildMenu has put the focus on Back: it goes back to the same button if that is still there
    const back = had && document.activeElement === $('menuBack') && body.querySelector('[data-key="' + CSS.escape(had) + '"]');
    if (back) back.focus({ preventScroll: true });
  }
  function recStart() {
    if (!rec.can || rec.on || rec.saving) return;
    const type = recType(), d = new Date(), p2 = v => String(v).padStart(2, '0');
    // everything about one take lives in its own object, so a late piece of one take can never land in the next
    const t = { id: ++rec.seq, bytes: 0, chunks: [], queue: Promise.resolve(), failed: '', warned: false, camSaid: false, saved: false };
    t.done = new Promise(r => { t.finish = () => { if (rec.take === t) { rec.take = null; rec.saving = false; recShow(); } r(); }; });
    // one size for the whole take: a weak device drops to Half first, then the size is held (Detail, presets, Video
    // out, the automatic Detail drop, the window and the screen all wait until Stop)
    if (rec.weak && !videoOut.on && S.detail > 0.5) engine.setScale(0.5);
    engine.holdSize(true);
    let stream, mr;
    try {
      stream = canvas.captureStream(30);
      mr = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: engine.size[0] >= 1280 ? 8e6 : 4e6 });
    } catch (e) {
      if (stream) stream.getTracks().forEach(x => x.stop());
      release(t); say('Recording did not start: ' + (e.message || e)); return;
    }
    t.type = (mr.mimeType || type).split(';')[0];
    t.webm = !/mp4/.test(t.type);
    t.name = 'nightbloom-' + d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + '-' + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds()) + (t.webm ? '.webm' : '.mp4');
    t.disk = !!(window.nxVideo && nxVideo.begin) && !rec.sink;
    t.mr = mr; t.stream = stream;
    t.keep = shelf.use && !t.disk && !rec.sink;
    mr.ondataavailable = e => {
      if (!e.data || !e.data.size) return;
      t.bytes += e.data.size;
      if (!t.disk) { if (t.saved) return; t.chunks.push(e.data); if (t.keep) shelf.piece(t, e.data); return; }
      if (t.failed) return;
      // in order, one after another: each piece as base64 text, the only kind the web view's messages carry
      const piece = e.data;
      t.queue = t.queue.then(() => piece.arrayBuffer()).then(buf => {
        const u = new Uint8Array(buf); let s = '';
        for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
        if (!t.failed) nxVideo.chunk(t.id, btoa(s));
      });
    };
    mr.onstop = () => recSave(t);
    mr.onerror = e => { say('Recording stopped: ' + ((e && e.error && e.error.message) || 'the browser could not go on') + '. What was recorded is being saved.'); if (rec.take === t) recStop(); };
    if (t.disk) { videoTakes[t.id] = t; nxVideo.begin(t.id, t.name); }
    if (t.keep) shelf.begin(t);
    try { mr.start(1000); }   // a piece a second, so what was handed over can be saved if the end never comes
    catch (e) {
      stream.getTracks().forEach(x => x.stop());
      release(t);
      if (t.disk) { delete videoTakes[t.id]; nxVideo.end(t.id); }
      if (t.keep) t.shelf.then(() => shelf.drop(t.key)).catch(() => {});
      say('Recording did not start: ' + (e.message || e)); return;
    }
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { if (t.released) w.release().catch(() => {}); else t.wake = w; }, () => {});
    t.t0 = performance.now();
    rec.take = t; rec.on = true; rec.type = t.type;
    rec.timer = setInterval(recTick, 250);
    recShow();
    recTick();
  }
  function recTick() {
    const t = rec.take;
    if (!rec.on || !t) return;
    const ms = performance.now() - t.t0, time = mmss(ms);
    const bytes = t.bytes;
    $('recTime').textContent = time; $('recMarkTime').textContent = time;
    // the camera's picture goes into the file: said once a take, when it starts or when Camera is picked during it
    if (S.source === 'camera' && !t.camSaid) { t.camSaid = true; say('The camera picture is in the recording.', true, null, true); }
    // a minute's warning before the time limit, or before a take in memory reaches its cap at the rate so far
    const full = !t.disk && ms > 2000 && bytes + bytes / ms * rec.warnMs >= rec.capBytes;
    if (!t.warned && (ms >= rec.limitMs - rec.warnMs || full)) {
      t.warned = true;
      say(ms >= rec.limitMs - rec.warnMs ? 'Recording stops by itself in ' + Math.round(Math.min(rec.warnMs, rec.limitMs) / 1000) + ' s, at ' + mmss(rec.limitMs) + ', and the file is saved.'
        : 'Recording stops by itself in about a minute, when the file reaches the size this device can hold, and it is saved.', true, null, true);
    }
    if (ms >= rec.limitMs || (!t.disk && bytes >= rec.capBytes)) recStop();
  }
  // Stop: the take is saved, and Record waits (it shows Saving) until that is done. Gives a promise of the save
  function recStop() {
    const t = rec.take;
    if (!rec.on || !t) return t ? t.done : Promise.resolve();
    rec.on = false; rec.saving = true; clearInterval(rec.timer); rec.timer = 0;
    t.stopped = true;
    try { if (t.mr.state !== 'inactive') t.mr.stop(); else recSave(t); } catch (e) { recSave(t); }
    // a browser may be slow to send the stop event (6 s seen in Safari), or never send it: after a wait, counted only
    // while the page is in view, what was handed over is saved, so Record never stays on Saving. With nothing in hand
    // it says so, and a file that still comes later is saved then
    if (!t.saved && !t.disk) {
      const step = Math.min(1000, rec.watchMs / 4); let left = rec.watchMs;
      t.watch = setInterval(() => {
        if (t.saved) { clearInterval(t.watch); return; }
        if (document.hidden || (left -= step) > 0) return;
        clearInterval(t.watch);
        if (t.bytes) { t.late = true; recSave(t); }
        else { say('The browser has not handed over the recording. If it still comes, it is saved then.'); t.finish(); }
      }, step);
    }
    t.stream.getTracks().forEach(x => x.stop());
    release(t);
    recShow();
    return t.done;
  }
  // a page in the background stops drawing, and a phone may freeze it: a take in memory stops and is saved
  document.addEventListener('visibilitychange', () => { const t = rec.take; if (document.hidden && rec.on && t && !t.disk) { t.away = true; recStop(); } });
  // the Windows app's answers, by take: a failure during a take (the file could not be made or written) stops it at
  // once; the answer to end() says where the file went, or why it did not
  const videoTakes = {};
  window.nxVideoSaved = (ok, file, folder, id, final) => {
    const t = videoTakes[id];
    if (!t) return;
    if (!final) { t.failed = folder || 'the file could not be written'; if (rec.take === t && rec.on) recStop(); return; }
    delete videoTakes[id];
    if (ok && !t.failed) savedNote(t, 'Saved', file, 'In ' + folder);
    else say('The recording could not be saved' + (t.failed || folder ? ': ' + (t.failed || folder) : '') + '.' + (file ? ' What was written before that is in ' + file + '.' : ''));
    t.finish();
  };
  // a take the Windows app closed when the page reloaded mid-take: said on the next load
  window.nxVideoKept = (file, folder) => say('A recording was cut short when the page reloaded. What was recorded is kept', true, [['file', file], ['sub', 'In ' + folder]], true);
  const savedNote = (t, title, file, where) => say(title, true, [['file', file]].concat(where ? [['sub', where]] : [], t.away ? [['sub', 'It stopped when the page went to the background.']] : [], t.late ? [['sub', 'The browser did not finish the file, so the end may be missing.']] : [],
    t.webm ? [['sub', 'WebM: this browser cannot make MP4. QuickTime does not open it; VLC and web browsers do.']] : []), true);
  // once the recorder has handed over its last piece
  function recSave(t) {
    if (t.saved) return;
    t.saved = true;
    clearInterval(t.watch);
    // a very short take can end before the encoder has made anything (the Windows app's H.264 starts in a second or two)
    const empty = () => say('Nothing was recorded: the take was too short. Record for a few seconds or more.');
    if (t.disk) {
      if (!t.bytes && !t.failed) { delete videoTakes[t.id]; t.queue.then(() => nxVideo.end(t.id), () => nxVideo.end(t.id)); empty(); t.finish(); return; }
      t.queue.then(() => nxVideo.end(t.id), e => { t.failed = t.failed || 'part of it could not be handed over (' + (e && e.message || e) + ')'; nxVideo.end(t.id); });
      return;
    }
    const blob = new Blob(t.chunks, { type: t.type });
    t.chunks = [];
    if (!blob.size) { if (t.keep) t.shelf.then(() => shelf.drop(t.key)).catch(() => {}); empty(); t.finish(); return; }
    if (rec.sink) { rec.sink(blob, t.name); savedNote(t, 'Saved', t.name); t.finish(); return; }
    if (!t.keep) { saveVideo(blob, t).then(t.finish, t.finish); return; }
    const keptNote = () => { savedNote(t, 'Saved in Recordings', t.name, 'Menu, Recordings: save it to your device or share it'); };
    const relist = () => { if (menuAt === 'recordings') buildMenu(); };
    shelf.end(t, blob.size).then(async how => {
      if (how !== 'kept') {
        await saveVideo(blob, t);
        // a slow store may still manage it: then the take is in both places, and the note says so
        if (how === 'failed') await shelf.leave(t); else t.all.then(keptNote, () => shelf.leave(t)).then(relist);
        return;
      }
      keptNote();
      // asked of the browser quietly, so it is less likely to clear them; Firefox would ask the person, so not there
      if (navigator.storage && navigator.storage.persist && !/Firefox/.test(UA)) navigator.storage.persist().catch(() => {});
    }).then(t.finish, t.finish).then(relist);
  }
  // the backups' road: the share sheet where it takes a file, else a download. If the share sheet is closed or
  // refused (a stop at the time limit has no tap to allow it), the file downloads instead
  // a page behind another app has no tap and shows no question, so the file waits until it is back in view, unless the
  // page is about to reload
  let leaving = false; const letGo = [];
  const inView = () => !document.hidden || leaving ? Promise.resolve() : new Promise(r => { letGo.push(r); document.addEventListener('visibilitychange', () => { if (!document.hidden) r(); }); });
  async function saveVideo(blob, t) {
    await inView();
    const file = new File([blob], t.name, { type: blob.type });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); savedNote(t, 'Shared', t.name); return; }
    } catch (e) { /* closed or refused: download it instead */ }
    download(file);
    savedNote(t, 'Handed to your browser', t.name, (t.keep ? 'Recordings could not keep it. ' : '') + 'If your browser asks, choose Download, or it is lost');
  }
  // anything that would leave the page (a lost graphics chip, a restore, an update) first stops a take and waits for
  // its file, so it is not lost; then a moment for the download to start
  function afterTake(go) {
    const t = rec.take;
    if (!t) { go(); return; }
    leaving = true; letGo.splice(0).forEach(r => r());
    const wait = rec.on ? recStop() : t.done;
    Promise.race([wait, new Promise(r => setTimeout(r, 20000))]).then(() => setTimeout(go, 1000));
  }
  // a tab closed, or the page left, mid-take: the browser asks first (the take in memory would be lost)
  window.addEventListener('beforeunload', e => { if (rec.on || rec.saving) { e.preventDefault(); e.returnValue = ''; } });

  // ---- MIDI with Learn and pick-up ---------------------------------------------------------------------------
  const midiHeld = {};
  let midiMap = store.get('midi', {}), learning = false, learnTarget = null, learnNext = null, learntKey = null, ports = 0;
  const unmark = () => document.querySelectorAll('.target').forEach(x => x.classList.remove('target'));
  // A greyed-out control does nothing right now, so it does not move either (his word, D43): touch, mouse, keys and
  // MIDI all leave it alone until it wakes. MIDI learn can still pick it, so a knob can be mapped ahead of time.
  function asleep(el) { return !learning && !!el.closest('.idle'); }
  function idleNow(c) { return !!(c && c.id && idleOf(c.id)); }
  // next: the second axis of a pad, which takes the next knob moved
  function learnPick(c, el, e, next) {
    if (!learning || !c) return false;
    if (e) { e.preventDefault(); e.stopPropagation(); }
    unmark();
    learnTarget = c; learnNext = next || null; learntKey = null; el.classList.add('target');
    $('learnHint').textContent = next ? 'Knob for across' : 'Move a knob';
    return true;
  }
  // Learn MIDI itself is not a control a knob can take, so this button always ends Learn
  function setLearning(on) {
    learning = on; learnTarget = learnNext = null;
    document.body.classList.toggle('learning', on);
    unmark();
    $('learnBar').hidden = !on; showTitle();
    $('learnHint').textContent = 'Tap a control';
    if (on && !SHELL && !navigator.requestMIDIAccess) say('This browser has no Web MIDI, so a controller cannot be learnt here.');
    else if (on) connectMidi().then(ok => {   // the browser asks for MIDI here, the first time, not when the app opens
      if (!learning) return;
      if (ok === 'blocked') say('MIDI is blocked for this page. Allow it in the browser\'s site settings, then try MIDI learn again.');
      else if (!ok) say('MIDI is not available here. Tap Done to finish.');
      else if (!ports) say('No MIDI device is connected yet. Tap Done to finish.', true);
    });
  }
  $('learnDone').addEventListener('click', () => setLearning(false));   // MIDI learn starts in Menu, MIDI (D64)
  function onMidi(ev) {
    const [st, d1, d2] = ev.data; const type = st & 0xf0, ch = st & 0x0f;
    let key = null, val = 0, press = false;
    if (type === 0xb0) { key = 'cc:' + ch + ':' + d1; val = d2 / 127; press = d2 > 63; }
    else if (type === 0x90 && d2 > 0) { key = 'note:' + ch + ':' + d1; press = true; }
    else return;
    if (learning && learnTarget) {
      if (key === learntKey) return;   // the same knob still turning after the first axis of a pad
      midiMap = store.get('midi', {});   // another tab may have learnt since
      for (const k in midiMap) if (midiMap[k] === learnTarget.id) delete midiMap[k];
      midiMap[key] = learnTarget.id; store.set('midi', midiMap);
      learntKey = key; learnTarget = learnNext; learnNext = null;
      if (learnTarget) { $('learnHint').textContent = 'Knob for up/down'; return; }
      unmark(); $('learnHint').textContent = 'Tap a control';
      return;
    }
    const id = midiMap[key];
    const c = !id ? null : id.indexOf(':') > 0 ? controls[id] : param(id);
    if (!c || idleNow(c)) return;
    if (key.startsWith('cc:') && c.setNorm) {
      // pick-up: a knob takes over only once it passes the value the control already has
      if (!c.latch) { if (c.kind === 'long' || Math.abs(val - c.norm()) < 0.04) c.latch = true; else return; }
      c.setNorm(val);
    } else if (press && c.press && !midiHeld[key]) c.press();
    if (key.startsWith('cc:')) midiHeld[key] = press;
  }
  // the native shell passes MIDI bytes in here (Android MidiManager, iOS CoreMIDI)
  window.nxMidi = bytes => onMidi({ data: bytes });
  window.nxMidiPorts = n => { ports = n; if (menuAt === 'midi') buildMenu(); };
  // MIDI in the browser: asked for the first time MIDI learn is tapped, so a first open shows no browser question.
  // Once allowed, it connects by itself on every later open, so mapped knobs work straight away.
  let midiAccess = null;
  function connectMidi() {
    if (SHELL || !navigator.requestMIDIAccess) return Promise.resolve(true);
    if (!midiAccess) midiAccess = navigator.requestMIDIAccess().then(acc => {
      const hook = () => {
        ports = 0; acc.inputs.forEach(i => { i.onmidimessage = onMidi; ports++; });
        if (menuAt === 'midi') buildMenu();
      };
      acc.onstatechange = hook; hook();
      return true;
    }, e => { midiAccess = null; return e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'blocked' : false; });
    return midiAccess;
  }
  if (!SHELL && navigator.requestMIDIAccess && navigator.permissions)
    navigator.permissions.query({ name: 'midi' }).then(s => s.state === 'granted', () => false).then(kept => {
      if (kept) connectMidi();
      else if (Object.keys(midiMap).length) say('To use your MIDI controller, open Menu, MIDI and tap MIDI learn once to reconnect it.', true);
    });

  // ---- video out: the shell serves the picture on the network for a mixer to pull --------------------------------
  const videoOut = {
    on: false, clients: 0, url: '', jobs: null, made: 0, sent: 0, last: 0,
    text() {
      if (!this.url) return 'No network address: join Wi-Fi, or use a USB link.';
      return 'Mixer address ' + this.url + '. ' + (this.clients === 1 ? '1 mixer receiving.' : this.clients + ' mixers receiving.');
    }
  };
  const OUT_FPS = 30, OUT_SIZE = [512, 288];
  function showVideoOut() {
    const w = $('outInfo');
    if (w) { w.hidden = !videoOut.on; w.textContent = videoOut.text(); if (cues.menu) cues.menu(); }
  }
  function setVideoOut(on) {
    const url = on ? window.nxOut.start() : (window.nxOut.stop(), '');
    if (on && url === null) { say('Video out did not start: its port is in use.'); on = false; }
    videoOut.on = on; videoOut.url = url || ''; videoOut.clients = 0;
    store.set('videoOut', on);
    // a mixer gets the same size whatever the tablet's screen is showing, so the Detail setting rests meanwhile
    engine.setFixedSize(on ? OUT_SIZE : null);
    showVideoOut();
    if (menuAt === 'output') buildPage();
  }
  // from the shell, whenever a mixer connects or leaves
  window.nxOutClients = n => { videoOut.clients = n; showVideoOut(); };

  // ---- NDI out (the iOS app, where it is built in): the picture as an NDI source called Nightbloom ---------------
  // The app reads the picture after each drawn frame and sends it; the page only turns it on and off and says who
  // is watching. NDI asks for a link to ndi.video and its trademark notice near the setting.
  const ndiOut = { on: false, clients: 0 };
  function ndiNote() {
    const state = ndiOut.on ? 'Sending as Nightbloom on this network. ' + (ndiOut.clients === 1 ? '1 receiver.' : ndiOut.clients + ' receivers.') + ' ' : '';
    const p = ndiMark(state); p.id = 'ndiInfo';
    return p;
  }
  function showNdiOut() {
    const old = $('ndiInfo'); if (old) old.replaceWith(ndiNote());
  }
  function setNdiOut(on) {
    if (!window.nxNdi) return;
    if (on) window.nxNdi.start(); else window.nxNdi.stop();
    ndiOut.on = on; ndiOut.clients = 0;
    store.set('ndiOut', on);
    showNdiOut();
    if (menuAt === 'output') buildPage();
  }
  // from the app, whenever a receiver connects or leaves
  window.nxNdiClients = n => { ndiOut.clients = n; showNdiOut(); };

  // ---- NDI in (the iOS app, where it is built in): another NDI source as the picture, like the camera ------------
  // The app finds the sources on the network, receives the chosen one and keeps its newest frame; the page asks for
  // it once per drawn frame and hands the raw pixels to the same stage the camera uses. The screen page reads the same
  // frames, so a connected screen shows NDI in too; only the controls start and stop the receiving.
  const ndiIn = { frame: { readyState: 0, videoWidth: 0, videoHeight: 0, pixels: null, fresh: false },
    seq: 0, busy: false, on: false, list: [], name: OUT ? null : store.get('ndiSource', null) };
  function startNdiIn() {
    if (OUT || !window.nxNdiIn || ndiIn.on) return;
    ndiIn.on = true; window.nxNdiIn.start(ndiIn.name || '');
  }
  function stopNdiIn() {
    if (OUT || !window.nxNdiIn || !ndiIn.on) return;
    ndiIn.on = false; window.nxNdiIn.stop();
  }
  function pickNdiIn(name) {
    ndiIn.name = name; store.set('ndiSource', name);
    if (window.nxNdiIn && !OUT) { ndiIn.on = true; window.nxNdiIn.start(name); }
    buildPage();
  }
  // from the app: the sources it can see, and the one it is receiving
  window.nxNdiSources = (list, current) => {
    ndiIn.list = Array.isArray(list) ? list : []; if (current) ndiIn.name = current;
    if (S.source === 'ndi' && showing('Panel')) buildPage();
  };
  function pullNdiIn() {
    const st = S.ndiStage;
    if (!st || ndiIn.busy || !(S.gen === st || (S.fade && (S.fade.a === st || S.fade.b === st)))) return;
    ndiIn.busy = true;
    fetch('/__ndiin?seq=' + ndiIn.seq).then(r => {
      if (r.status !== 200) return;
      const size = (r.headers.get('X-Size') || '').split('x').map(Number), seq = Number(r.headers.get('X-Seq'));
      return r.arrayBuffer().then(b => {
        if (!(size[0] > 0 && size[1] > 0) || b.byteLength < size[0] * size[1] * 4) return;
        const f = ndiIn.frame;
        f.pixels = new Uint8Array(b, 0, size[0] * size[1] * 4); f.videoWidth = size[0]; f.videoHeight = size[1];
        f.readyState = 4; f.fresh = true; ndiIn.seq = seq;
      });
    }).catch(() => {}).then(() => { ndiIn.busy = false; });
  }
  // NDI asks for its trademark notice and a link to ndi.video wherever NDI is chosen
  function ndiMark(before) {
    const p = document.createElement('p'); p.className = 'num-small';
    const a = document.createElement('a'); a.href = 'https://ndi.video/'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'ndi.video';
    p.append((before || '') + 'NDI\u00ae is a registered trademark of Vizrt NDI AB, ', a, '.');
    return p;
  }
  // An NDI Discovery Server: on a network that uses one, NDI sources register with it and do not announce themselves,
  // so the app needs its address to find them (and to be found). Kept on this device by the app, not in backups.
  function discoveryChoice() {
    const now = (window.nxNdiIn && window.nxNdiIn.discovery) || '';
    return makeLocalChoice('Discovery', [[now || 'None', 'set']], () => '', () => {
      const typed = prompt('NDI Discovery Server address, if your network uses one (for example 10.0.0.20). Leave it empty for none.', now);
      if (typed === null) return;
      const a = typed.trim();
      if (a && !/^[A-Za-z0-9.:\-\[\],]+$/.test(a)) { say('That is not an address: use numbers like 10.0.0.20, or a computer name.'); return; }
      if (a === now) return;
      window.nxNdiIn.setDiscovery(a);
      buildPage();
      say('Saved. Close Nightbloom and open it again to use the new discovery setting.');
    });
  }
  function ndiInNote() {
    const p = ndiMark(ndiIn.list.length ? '' : 'Looking for NDI sources on this network. ');
    p.id = 'ndiInInfo'; return p;
  }
  // Two workers turn frames into JPEG, so the drawing thread only reads the picture out. Nothing runs until a mixer is
  // pulling. A frame that finishes after a newer one is dropped.
  function outWorker() {
    const job = { worker: new Worker('out-worker.js'), buf: null, idle: true };
    job.worker.onmessage = e => {
      job.buf = e.data.buf; job.idle = true;
      if (videoOut.on && e.data.n > videoOut.sent) { videoOut.sent = e.data.n; window.nxOut.frame(e.data.jpeg); }
    };
    job.worker.onerror = e => { job.idle = true; say('Video out stopped: ' + e.message); };
    return job;
  }
  function sendFrame(now) {
    const o = videoOut;
    if (!o.clients || now - o.last < 1000 / OUT_FPS - 4) return;
    if (!o.jobs) o.jobs = [outWorker(), outWorker()];
    const job = o.jobs.find(j => j.idle);
    if (!job) return;
    const [w, h] = engine.size, bytes = w * h * 4;
    if (!job.buf || job.buf.byteLength !== bytes) job.buf = new ArrayBuffer(bytes);
    engine.readFrame(new Uint8Array(job.buf));
    job.idle = false; o.last = now;
    job.worker.postMessage({ w, h, n: ++o.made, buf: job.buf }, [job.buf]);
    job.buf = null;
  }

  // A lost graphics context cannot be repaired in place: save, then come back with a new one
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    const last = store.get('lost', 0), now = Date.now();
    store.set('lost', now);
    if (now - last < 10000) { say('The graphics chip stopped twice. Close the app and open it again.'); return; }
    store.set('state', snapshot());
    afterTake(() => location.reload());   // a take is stopped and saved first (D85)
  });

  // Browser tabs share their saved presets and MIDI map: each tab keeps its own picture, and these stay the same in all of them
  window.addEventListener('storage', e => {
    if (e.key === null || e.key === STORE + ':mems' || e.key === STORE + ':memNames') { mems = readMems(); buildMems(); if (menuAt === 'presets') buildMenu(); }
    if (e.key === null || e.key === STORE + ':midi') midiMap = store.get('midi', {});
  });

  // ---- speed clocks and LFOs: added up here so moving a speed never jumps the picture --------------------------------
  const phase = { a: 0, b: 0, cycle: 0, lfo: [0, 0], round: [0, 0] };
  // how fast each clock turned on the last frame, in turns a second: the second screen uses these to work out where
  // the phone's clocks are by now (D55)
  const rates = { a: 0, b: 0, cycle: 0, lfo: [0, 0], round: [0, 0] };
  // Flash limit for the Angle LFO. Turning a pattern of stripes moves the stripes past each pixel, and the pixels far
  // from the centre move the most: with many bands even a slow turn swept stripes past them over 20 times a second.
  // So the Angle LFO may only turn as fast as keeps every pixel to 3 light-dark changes a second, counting the
  // oscillator's own Speed in those 3. This gives that fastest turn, in turns a second, for the playing source.
  // The Angle fader and a MIDI knob on it are the player's own hand and are not slowed.
  const TRAILS_LFO_MAX = 0.4;   // swings a second, for an LFO on Zoom or Turn
  const FAR = Math.hypot(16 / 9 / 2, 0.5);   // the corner of the 16:9 drawing: the pixel a turn moves the most
  function angleSpeedLimit() {
    const g = S.gen && S.gen.values;
    if (!g) return 0;
    let perTurn, left;   // stripes swept past the farthest pixel in one whole turn, and the changes a second still free
    if (S.source === 'modular') {
      // Duo's Angle LFO turns Osc A: Lines move by distance, Rays and Spiral by their number of arms
      const f = g.a_freq, form = g.a_form;
      perTurn = form === 1 ? 0 : form === 2 ? Math.ceil(f) : form === 3 ? Math.ceil(f * 0.5) : 6.2831853 * FAR * f;
      left = 3 - Math.abs(g.a_rate);
    } else {
      // Solo: Osc A is always lines. With Lines chosen, Osc B turns too and bends A, by up to Bend's top of 0.6.
      // Speed takes up to 0.98 of the rate, and the shader's own slow drift of the angle takes up to half of what is
      // left (the same sums as in mothlight-solo.fs)
      const hz = Math.min(g.rate, 3), perRad = FAR * (g.bands + (g.form === 0 ? 0.6 * Math.PI * (g.bands * 0.66 + 1) : 0));
      perTurn = 6.2831853 * perRad;
      left = 3 - 0.98 * hz;
      left -= Math.min(perRad * 0.0474 * hz, left / 2);
    }
    return perTurn > 0 ? Math.max(0, left) / perTurn : Infinity;
  }
  function modulate(dt) {
    const v = S.rig.values, gens = Object.keys(S.stages).map(k => S.stages[k]);
    // both LFOs may be on Angle: they share the limit
    const onAngle = [1, 2].filter(n => LFO_TO[v['lfo' + n + '_to']][0] === 'Angle').length;
    const angleMax = onAngle ? angleSpeedLimit() / onAngle : Infinity;
    for (const stage of gens.concat(S.drift, S.colour)) stage.mods = {};
    const full = S.stages.modular;
    if (full) {
      rates.a = full.values.a_rate; rates.b = full.values.b_rate;
      phase.a = (phase.a + dt * rates.a) % 1; phase.b = (phase.b + dt * rates.b) % 1;
      full.uniforms = { nx_on: 1, nx_pa: phase.a, nx_pb: phase.b };
    }
    [1, 2].forEach((n, k) => {
      const to = LFO_TO[v['lfo' + n + '_to']];
      // Zoom and Turn swing the whole trail back and forth: above TRAILS_LFO_MAX swings a second, with many bands,
      // large areas flashed more than 3 times a second (test/flash.mjs), so those two go no faster
      const rate = to[1] === 'drift' && to[0] !== 'Key' ? Math.min(v['lfo' + n + '_rate'], TRAILS_LFO_MAX) : v['lfo' + n + '_rate'];
      rates.lfo[k] = rate; rates.round[k] = 0;
      phase.lfo[k] = (phase.lfo[k] + dt * rate) % 1;
      if (!to[1]) return;
      const stage = S[to[1]], name = stage.isf && to[2].find(x => inputOf(stage, x));
      if (!name) return;
      const spec = inputOf(stage, name);
      const shape = v['lfo' + n + '_shape'], sign = shape === 2 ? -1 : 1;
      const capped = to[0] === 'Angle';
      if (shape && to.length > 4) {
        // a ramp round the circle turns at a steady speed: no faster than the limit
        const speed = capped ? Math.min(rate * to[4], angleMax) : rate * to[4];
        rates.round[k] = speed;
        phase.round[k] = (phase.round[k] + dt * speed) % 1;
        stage.mods[name] = (stage.mods[name] || 0) + sign * phase.round[k];
      } else {
        const wave = shape ? sign * (ramp(phase.lfo[k]) * 2 - 1) : Math.sin(phase.lfo[k] * 6.2831853);
        let size = v['lfo' + n + '_depth'] * (spec.MAX - spec.MIN) * to[3];
        // a sine swing turns fastest as it passes the middle, at 2 pi x Speed x its size: a fast swing gets smaller
        if (capped) size = Math.min(size, angleMax / (6.2831853 * rate));
        stage.mods[name] = (stage.mods[name] || 0) + wave * size;
      }
      if (to.length > 4) {   // past either end of a circle is just further round it
        const was = stage.values[name], turned = was + stage.mods[name];
        stage.mods[name] = turned - Math.floor(turned) - was;
      }
    });
    rates.cycle = v.cycle;
    phase.cycle = (phase.cycle + dt * v.cycle) % 1;
    if (OUT) followPhone(dt);
    const hue = S.colour.values.hue + (S.colour.mods.hue || 0) + phase.cycle;
    S.colour.mods.hue = hue - Math.floor(hue) - S.colour.values.hue;
  }

  // ---- the frame loop ----------------------------------------------------------------------------------------
  let frames = 0, fpsT = performance.now(), slow = 0, lastNow = 0;
  function loop(now) {
    const t = now / 1000, step = Math.min(0.25, (now - lastNow) / 1000);
    if (!S.frozen) modulate(Math.min(0.1, step));
    if (S.fade && !S.frozen) {
      S.fade.amount = Math.min(1, S.fade.amount + step / CROSSFADE);
      if (S.fade.amount >= 1) endFade();
    }
    lastNow = now;
    pullNdiIn();
    if (!S.black) S.level = Math.min(1, Math.max(0, S.level + (S.faded ? -1 : 1) * step / FADE));
    engine.level = S.level;
    if (performance.now() < clearHold) engine.clear();
    try { engine.render(t, S.frozen); sendFrame(now); } catch (e) { say('Drawing stopped: ' + e.message); return; }
    relay(false);
    frames++;
    if (now - fpsT >= 1000) {
      const fps = frames * 1000 / (now - fpsT); frames = 0; fpsT = now;
      $('fps').textContent = fps.toFixed(0) + ' fps';
      // keep it smooth: three slow seconds in a row lower the detail one step
      // (a hidden page is not slow drawing, and under 12 is the browser holding frames back)
      slow = fps < 40 && fps >= 12 && !document.hidden ? slow + 1 : 0;
      if (slow >= 3 && S.detail > 0.5 && S.autoDetail && !videoOut.on && !rec.on) {   // a recording keeps one size
        S.detail = S.detail > 0.75 ? 0.75 : 0.5; engine.setScale(S.detail); slow = 0; save();
        if (!S.perform) say('Detail lowered to ' + (S.detail === 0.75 ? 'three quarters' : 'half') + ' to keep the picture smooth. Change it in Menu, Output.', true);
        if (menuAt === 'output') buildPage();
      }
    }
    requestAnimationFrame(loop);
  }

  // ---- Scroll cues: an area that does not show everything says so, and never moves anything for you (a scripted
  // scroll overshot on iPhone and sent the tabs and the Help text off the screen). A thin track at the edge shows where
  // you are and how much there is; a quiet line under the area says "Scroll for more" until the end, then "End".
  // The line keeps its row the whole time the area overflows, so nothing jumps as you scroll.
  function scrollCue(area, note, track) {
    const thumb = track.firstElementChild, box = track.parentElement;
    function update() {
      const size = area.clientHeight, full = area.scrollHeight, pos = area.scrollTop;
      const scrolls = getComputedStyle(area).overflowY !== 'visible' && full > size + 1;
      box.classList.toggle('scrolls', scrolls);
      note.hidden = !scrolls; track.hidden = !scrolls;
      if (!scrolls) return;
      const say = pos + size >= full - 2 ? 'End' : 'Scroll for more \u25BE';
      if (note.textContent !== say) note.textContent = say;
      const room = track.clientHeight, h = Math.min(room, Math.max(24, room * size / full));
      thumb.style.height = h + 'px';
      thumb.style.transform = 'translateY(' + ((room - h) * Math.min(1, Math.max(0, pos / (full - size)))) + 'px)';
    }
    area.addEventListener('scroll', update, { passive: true });
    if (self.ResizeObserver) new ResizeObserver(() => requestAnimationFrame(update)).observe(area);   // next frame: no resize loop
    window.addEventListener('resize', update);
    return update;
  }
  cues.page = scrollCue($('page'), $('pageMore'), $('pageTrack'));
  cues.menu = scrollCue($('menuPage'), $('menuMore'), $('menuTrack'));
  cues.page();
  if (document.fonts) document.fonts.ready.then(() => { cues.page(); cues.menu(); });   // text wraps differently once the fonts load

  $('helpVersion').textContent = self.MOTHLIGHT_VERSION || '';

  // ---- updates and backups, the way Phase Ten Scorekeeper does them -------------------------------------------
  // The installed app changes only when Update now is tapped (see sw.js). A backup is everything this app stores in
  // this browser: settings, presets, the MIDI map. A safety copy is kept before an update or a restore replaces it.
  const VERSION = self.MOTHLIGHT_VERSION || '0';
  const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
  const online = !SHELL && /^https?:$/.test(location.protocol);
  const note = (id, text) => { $(id).textContent = text; $(id).hidden = !text; if (cues.menu) cues.menu(); };   // a longer page may now scroll
  let ready = null;   // the newer version, once a check has found one
  async function checkForUpdate() {
    try {
      const res = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) return 'offline';
      const v = await res.json();
      return v && newer(v.version, VERSION) ? v : 'current';
    } catch (e) { return 'offline'; }
  }
  function showReady(v) {
    ready = v; $('updGo').hidden = false; if (menuAt === 'home') buildMenu();
    note('updNote', 'Version ' + v.version + ' is ready. Tap Update now to get it.' + (v.notes ? ' ' + v.notes : ''));
  }
  $('updCheck').onclick = async () => {
    note('updNote', 'Checking for updates\u2026');
    const r = await checkForUpdate();
    if (r === 'offline') note('updNote', 'Could not check. Either there is no internet, or this copy was opened from a downloaded file. A downloaded copy updates when you download it again.');
    else if (r === 'current') { note('updNote', 'You have the newest version, ' + VERSION + '. If something seems wrong, tap Fetch the app again to get a fresh copy.'); $('updAgain').hidden = false; }
    else showReady(r);
  };
  // what belongs to this one device stays out of a backup: install state, the chosen camera, Video out, Help seen
  const DEVICE_ONLY = ['installed', 'camera', 'cameraFacing', 'oscPart', 'videoOut', 'ndiOut', 'ndiSource', 'helpSeen', 'lost'];
  function ownKeys() {
    const ks = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(STORE + ':') && !DEVICE_ONLY.includes(k.slice(STORE.length + 1))) ks.push(k); } } catch (e) {}
    return ks;
  }
  function backupText() {
    const data = {};
    try { for (const k of ownKeys()) data[k.slice(STORE.length + 1)] = localStorage.getItem(k); } catch (e) {}
    // the app id stays 'Mothlight No.01' (D67): versions before 1.2.1 accept only that one, so their players can still restore new backups
    return JSON.stringify({ app: 'Mothlight No.01', version: VERSION, saved: new Date().toISOString(), data }, null, 1);
  }
  function keepSafetyCopy(name) { try { localStorage.setItem('mothlight.' + name, backupText()); } catch (e) {} }
  // the worker fetches every file again and puts them in place only once all have arrived; then the page reloads
  async function fetchAgain(version) {
    note('updNote', 'Fetching the app\u2026');
    const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
    if (!sw) { afterTake(() => location.reload()); return; }   // not kept on this device yet: a reload is already fresh
    const answer = await new Promise(done => {
      const ch = new MessageChannel(); ch.port1.onmessage = e => done(e.data || {});
      setTimeout(() => done({ ok: false, why: 'no answer' }), 60000);
      sw.postMessage({ do: 'refresh', version }, [ch.port2]);
    });
    if (!answer.ok) { console.warn('update:', answer.why); note('updNote', 'Could not fetch the app. Nothing changed, and the version you have still works. Try again on a steady connection.'); return; }
    keepSafetyCopy('beforeUpdate'); store.frozen = true;
    const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
    if (reg) await reg.update().catch(() => {});
    afterTake(() => location.reload());   // a take is saved first (D85)
  }
  $('updGo').onclick = () => { if (ready && confirm('Update to version ' + ready.version + '? Your settings, presets and MIDI map stay as they are.')) fetchAgain(ready.version); };
  $('updAgain').onclick = () => { if (confirm('Fetch a fresh copy of version ' + VERSION + '? Your settings, presets and MIDI map stay as they are.')) fetchAgain(VERSION + '-' + Date.now()); };
  async function autoCheck() {
    if (!online || ready || !navigator.onLine) return;
    const r = await checkForUpdate();
    if (r && typeof r === 'object') showReady(r);
  }
  if (online) { autoCheck(); document.addEventListener('visibilitychange', () => { if (!document.hidden) autoCheck(); }); }
  else { $('updRow').hidden = true; $('updAbout').textContent = SHELL ? 'This copy updates with the app it came in.'
    : 'This copy was opened from a downloaded file. It updates by downloading it again; the web address updates from here.'; }

  $('bkSave').onclick = async () => {
    const d = new Date(), p2 = v => String(v).padStart(2, '0');
    const name = 'nightbloom-backup-' + d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + '.json';   // the local date (1.2.7)
    // the Android app's web view has no downloads and no share sheet: the app asks where with the system's Save
    // screen, and only its answer says whether a file was made (D65)
    if (window.nxFile && nxFile.save) {
      window.nxFileSaved = (ok, saved) => note('bkNote', ok ? 'Backup saved as ' + (saved || name) + '. Keep it somewhere safe.' : 'No backup was saved.');
      note('bkNote', 'Choose where to save the backup.');
      nxFile.save(name, backupText());
      return;
    }
    const file = new File([backupText()], name, { type: 'application/json' });
    try {
      // the file alone: a title or text is shared as well, and "Save to Files" on an iPhone or iPad saves it as a
      // second, stray text file beside the backup
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); note('bkNote', 'Backup shared. Keep it somewhere safe.'); return; }
    } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    note('bkNote', 'Backup saved as ' + name + '. Keep it somewhere safe.');
  };
  const BACKUP_APPS = ['Mothlight No.01', 'Nightbloom No.01'];   // the id backups are written with, and the new name (D67)
  function restoreFrom(text) {
    let b;
    try {
      text = String(text || '').replace(/^\uFEFF/, '').trim();
      if (text.length > 1000000) throw new Error('too big');
      const s = text.indexOf('{'), e = text.lastIndexOf('}');   // extra text around it (a pasted message) is fine
      if (s < 0 || e < s) throw new Error('no backup');
      b = JSON.parse(text.slice(s, e + 1));
      if (!b || !BACKUP_APPS.includes(b.app) || !b.data || typeof b.data !== 'object' || Object.values(b.data).some(v => typeof v !== 'string'))
        throw new Error('no backup');
      for (const k in b.data) {
        if (DEVICE_ONLY.includes(k)) { delete b.data[k]; continue; }
        const v = JSON.parse(b.data[k]);
        if ((k === 'midi' && (!v || typeof v !== 'object' || Array.isArray(v))) || (k === 'mems' && !Array.isArray(v))) throw new Error('damaged');
      }
    } catch (e) { note('bkNote', 'That is not a Nightbloom backup, so nothing was changed.'); return; }
    const when = b.saved ? new Date(b.saved).toLocaleString() : 'an unknown date';
    if (!confirm('Replace the settings, presets and MIDI map on this device with the backup from ' + when + '? You can undo this afterwards.')) return;
    keepSafetyCopy('beforeRestore'); store.frozen = true;
    const old = {}; for (const k of ownKeys()) old[k] = localStorage.getItem(k);
    try {
      for (const k in old) localStorage.removeItem(k);
      for (const k in b.data) localStorage.setItem(STORE + ':' + k, b.data[k]);
    } catch (e) {   // put back exactly what was there, then carry on as before
      try { for (const k of ownKeys()) localStorage.removeItem(k); for (const k in old) localStorage.setItem(k, old[k]); } catch (e2) {}
      store.frozen = false; console.warn('restore:', e); note('bkNote', 'The backup could not be stored, so nothing was changed.'); return;
    }
    afterTake(() => location.reload());   // a take is saved first (D85)
  }
  const readFile = f => f.text ? f.text() : new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsText(f); });
  $('bkFile').onchange = ev => {
    const input = ev.target, f = input.files && input.files[0];
    if (!f) return;
    readFile(f).then(restoreFrom).catch(e => { console.warn('read:', e); note('bkNote', 'Could not read that file, so nothing was changed.'); }).finally(() => { input.value = ''; });
  };
  $('bkLoad').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('bkFile').click(); } };
  function showPaste(text) {
    $('pasteArea').hidden = false; $('pasteBox').value = text || ''; $('pasteBox').readOnly = !!text; $('pasteGo').hidden = !!text;
    $('pasteBox').focus(); if (text) $('pasteBox').select();
    if (cues.menu) cues.menu();
  }
  $('bkCopy').onclick = async () => {
    const text = backupText();
    try { await navigator.clipboard.writeText(text); note('bkNote', 'Backup copied. Paste it into a note or a message to keep it.'); $('pasteArea').hidden = true; }
    catch (e) { note('bkNote', 'Copying was not allowed here. Select all of the text below and copy it.'); showPaste(text); }
  };
  $('bkPaste').onclick = () => { note('bkNote', 'Paste the backup text below, then tap Restore from text.'); showPaste(''); };
  $('pasteGo').onclick = () => restoreFrom($('pasteBox').value);
  // the settings from before the last restore, kept on this device: restoring them is itself undoable
  try { $('bkUndo').hidden = !localStorage.getItem('mothlight.beforeRestore'); } catch (e) {}
  $('bkUndo').onclick = () => { let t = null; try { t = localStorage.getItem('mothlight.beforeRestore'); } catch (e) {} if (t) restoreFrom(t); };
  $('pasteCancel').onclick = () => { $('pasteArea').hidden = true; note('bkNote', ''); $('bkPaste').focus(); };
  // Escape in the paste box closes the box, as Cancel does, and leaves the page open
  $('pasteBox').addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); $('pasteCancel').click(); } });

  // ---- a first open shows Menu, How to play, so the light safety note is the first thing read (D76). The preview
  // is dimmed behind it, as the old Help panel dimmed it, until the person leaves How to play or taps Perform. The dim
  // is on the page only: the picture itself, the output window, AirPlay and NDI are never dimmed
  if (!OUT && !store.get('helpSeen', false)) { store.set('helpSeen', true); document.body.classList.add('firstlook'); setMenu('play'); }

  // ---- install as an app (home-screen icon, opens full screen) ------------------------------------------------
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('install').hidden = SHELL || !!store.get('installed', false); });
  window.addEventListener('appinstalled', () => { installEvt = null; $('install').hidden = true; say('Nightbloom is installed. Open it from its icon, online or offline.', true); });
  $('install').onclick = async () => {
    if (!installEvt) return;
    installEvt.prompt();
    try { const c = await installEvt.userChoice; if (c && c.outcome === 'accepted') store.set('installed', true); } catch (e) {}
    installEvt = null; $('install').hidden = true;
  };

  // ---- offline -----------------------------------------------------------------------------------------------
  if (!SHELL && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { $('offReady').hidden = false; if (window.mothlight) mothlight.offline = true; }).catch(() => {});
  }

  // ---- a second screen (the iOS app) ---------------------------------------------------------------------------
  // The controls send one kind of message, always complete: the settings and the Blackout, Fade and Freeze states as
  // they are, never a toggle, so a screen that reloads or is plugged in again cannot be out of step. About 30 a second,
  // and at once when a state changes. Clear goes on its own. Nothing here runs on the web or on Android.
  let screenOn = false, lastSent = '', sentAt = 0;
  function relay(now) {
    if (!screenOn || !toShell || !S.gen) return;
    const t = performance.now();
    if (!now && t - sentAt < 33) return;
    const msg = JSON.stringify({ snap: snapshot(), frozen: S.frozen, faded: S.faded, black: S.black });
    // the settings go when they change; the clocks go at least 5 times a second, so the screen keeps in step
    if (!now && msg === lastSent && t - sentAt < 200) return;
    lastSent = msg; sentAt = t;
    toShell.postMessage(msg.slice(0, -1) + ',"clock":' + JSON.stringify(clockNow()) + '}');
  }
  // The clocks that move the picture (the oscillators, the LFOs, Hue cycle and Solo's own clock) are added up on each
  // page, so the screen's drifted away from the phone's and the colours on the TV were not the phone's (D55). The
  // phone sends where its clocks are, how fast they turn and when, by the wall clock both pages share.
  function clockNow() {
    const g = S.gen;
    return { at: Date.now(), phase, rates, solo: g && g.clockInput ? [g.clock.scaled, MothlightCore.clockRate(g.values[g.clockInput]), SOURCES[S.source].period] : null };
  }
  // On the screen: where the phone's clocks are by now. The screen eases its own clocks there rather than jumping, at
  // most a quarter turn a second on top of their own speed, so a large gap (the phone was in the background) closes
  // over a few seconds with no sudden swing of colour or shape. Only the first time, before the screen has shown
  // anything for long, does it jump straight there.
  let phoneClock = null, followed = false;
  const FOLLOW_MAX = 0.25, FOLLOW_GAIN = 4;
  function followPhone(dt) {
    const c = phoneClock;
    if (!c) return;
    const since = (Date.now() - c.at) / 1000;
    if (since > 2 || since < -1) return;   // nothing new from the phone: keep going on its own
    const ahead = c.frozen ? 0 : Math.max(0, since);
    const jump = !followed; followed = true;
    // mine and theirs go round from 0 to size; the gap is the short way round, in the clock's own units
    const step = (mine, theirs, rate, size) => {
      let gap = (theirs + rate * ahead - mine) % size;
      if (gap > size / 2) gap -= size; else if (gap < -size / 2) gap += size;
      if (!jump) gap = Math.max(-FOLLOW_MAX * dt, Math.min(FOLLOW_MAX * dt, gap * Math.min(1, FOLLOW_GAIN * dt)));
      const v = (mine + gap) % size;
      return v < 0 ? v + size : v;
    };
    const p = c.phase, r = c.rates;
    phase.a = step(phase.a, p.a, r.a, 1); phase.b = step(phase.b, p.b, r.b, 1);
    phase.cycle = step(phase.cycle, p.cycle, r.cycle, 1);
    for (let k = 0; k < 2; k++) {
      phase.lfo[k] = step(phase.lfo[k], p.lfo[k], r.lfo[k], 1);
      phase.round[k] = step(phase.round[k], p.round[k], r.round[k], 1);
    }
    const g = S.gen;
    if (c.solo && g && g.clockInput) {
      const [scaled, rate, period] = c.solo;
      g.clock.scaled = step(g.clock.scaled, scaled, rate, period);
    }
  }
  function relayClear() { if (screenOn && toShell) toShell.postMessage(JSON.stringify({ clear: true })); }
  function screenConnected(on) { screenOn = !!on; $('chipScreen').hidden = !screenOn; lastSent = ''; relay(true); cameraNote(); }
  // the camera stays on this device: a second capture would stop the first and ask on a screen nobody can touch
  function cameraNote() { if (screenOn && S.source === 'camera') say('The camera shows here only. The screen keeps the last pattern.', true); }

  // On the screen: take what the controls sent. Not restore(): this runs 30 times a second, so it never resets the
  // clocks, changes Detail, rebuilds the page or saves. The chain is rebuilt only when the source or Trails change.
  let applying = null, nextMsg = null;
  function apply(msg) {
    if (msg.clear) { clearTrails(); return; }
    if ('frozen' in msg && !!msg.frozen !== S.frozen) setFrozen(!!msg.frozen);
    if ('faded' in msg && !!msg.faded !== S.faded) setFaded(!!msg.faded);
    if ('black' in msg && !!msg.black !== S.black) setBlack(!!msg.black);
    if (msg.clock && msg.clock.phase && msg.clock.rates) phoneClock = Object.assign(msg.clock, { frozen: !!msg.frozen });
    const snap = msg.snap;
    if (!snap) return;
    if (applying) { nextMsg = msg; return; }
    // the camera stays on the phone, so the screen keeps the pattern it had
    const source = snap.source === 'camera' || !(snap.source in SOURCES) ? (S.source in SOURCES && S.source !== 'camera' ? S.source : 'osc')
      : snap.source in SOURCES ? snap.source : 'osc';
    const driftOn = snap.driftOn !== false;
    const keep = { gen: snap.gens && snap.gens[source], drift: snap.drift, colour: snap.colour };
    Object.assign(S.rig.values, snap.rig || {}); checked(S.rig);
    if (!S.gen || source !== S.source || driftOn !== S.driftOn) {
      S.source = source; S.driftOn = driftOn;
      applying = buildChain(keep).catch(e => console.warn('screen:', e)).then(() => {
        applying = null;
        if (nextMsg) { const m = nextMsg; nextMsg = null; apply(m); }
      });
      return;
    }
    if (keep.gen && S.gen.isf) { Object.assign(S.gen.values, keep.gen); checked(S.gen); }
    Object.assign(S.drift.values, oldDelay(snap.drift) || {}); checked(S.drift);
    Object.assign(S.colour.values, snap.colour || {}); checked(S.colour); fitPalette();
  }
  // the screen's own size in pixels, from the app (the second web view cannot trust screen.width): kept 16:9, at most
  // 1920 wide, with black bars where the screen's shape differs. Detail plays no part.
  function screenSize(px) {
    const w = Math.max(16, Math.round(Math.min(px[0], px[1] * 16 / 9, 1920) / 2) * 2);
    engine.setFixedSize([w, Math.max(16, Math.round(w * 9 / 32) * 2)]);
  }

  // The first look: with nothing saved on this device, Nightbloom opens on the rainbow bloom, the look behind the icon
  // (D64; every value from release/look/looks/bloom.json). The shaders' own defaults stay as they are for other hosts,
  // a save from 1.1 loads as it was, and Reset (window.mothlight.reset) still goes back to those defaults.
  const FIRST_LOOK = { source: 'osc', driftOn: true,
    gen: { rate: 0.1, bands: 6, angle: 0.12, bend: 0.5, form: 3, wave: 0, shape: 1, around: 0, glow: 0.5, spread: 0 },
    drift: { feed: 0.96, key: 0.3, keyinto: 0, zoom: 0.03, turn: 0, shiftx: 0, shifty: 0, delaystyle: 0, frames: 8, echotime: 0.5, echo: 0, edges: 2, mirror: 3, hueturn: 0, sharpen: 0 },
    colour: { palette: 1, hue: 0.1, spread: 0.9, sat: 1, bright: 1, contrast: 1.3, mode: 0, invert: 0, matte: 0.5, soft: 0.04 },
    rig: { cycle: 0, lfo1_to: 0, lfo1_shape: 0, lfo1_rate: 0.1, lfo1_depth: 0.3, lfo2_to: 0, lfo2_shape: 0, lfo2_rate: 0.1, lfo2_depth: 0.3 } };
  // ---- start -------------------------------------------------------------------------------------------------
  (async function start() {
    const saved = store.get('state', null);
    const first = saved ? null : JSON.parse(JSON.stringify(FIRST_LOOK));
    if (first) { Object.assign(S.rig.values, first.rig); S.saved = { osc: first.gen }; }
    if (saved) { S.source = saved.source in SOURCES && saved.source !== 'camera' && saved.source !== 'ndi' ? saved.source : 'osc'; S.driftOn = saved.driftOn !== false; S.detail = DETAIL.some(d => d[1] === saved.detail) ? saved.detail : 0.5; S.saved = saved.gens || {}; Object.assign(S.rig.values, saved.rig || {}); }
    engine.setScale(S.detail);
    if (OUT) {
      const q = new URLSearchParams(location.search), px = [Number(q.get('w')), Number(q.get('h'))];
      if (px[0] > 0 && px[1] > 0) screenSize(px);
    }
    const failed = e => e.missing ? 'The synth files did not load. Open Nightbloom from its web address, not from a downloaded file.'
      : 'This device\'s graphics could not build the synth: ' + String(e.message || e).split('\n')[0] + '. Try another browser.';
    try { await buildChain(saved || first); }
    catch (e) {
      // a saved state should never leave a black screen, so try once more from the defaults
      if (!saved || e.missing) { say(failed(e)); return; }
      store.set('state', null);
      S.source = 'osc'; S.driftOn = true; S.saved = {}; S.stages = {}; S.gen = null; S.fade = null;
      Object.assign(S.rig.values, MothlightCore.defaults(RIG.isf));
      try { await buildChain(); say('The saved settings did not load, so Nightbloom started fresh. Presets are kept.'); }
      catch (e2) { say(failed(e2)); return; }
    }
    buildMems();
    if (window.nxOut && store.get('videoOut', false)) setVideoOut(true);
    if (window.nxNdi && !OUT && store.get('ndiOut', false)) setNdiOut(true);
    if (window.nxNdi) {   // NDI's notice belongs in About too
      const about = document.createElement('p'); about.className = 'num-small';
      const a = document.createElement('a'); a.href = 'https://ndi.video/'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'ndi.video';
      about.append('NDI out uses NDI\u00ae. NDI\u00ae is a registered trademark of Vizrt NDI AB, ', a, '.');
      $('helpVersion').parentElement.before(about);
    }
    window.mothlight = { S, engine, controls, camera, videoOut, param, modulate, randomise, reset: resetPatch, midi: () => midiMap,
      snapshot, apply, screenSize, screen: screenConnected, push: () => relay(true), ndiIn, menu: setMenu, offline: !$('offReady').hidden,
      record: rec };   // record.sink and record.limitMs are test hooks (test/devices.mjs)
    if (toShell) toShell.postMessage(JSON.stringify({ ready: OUT ? 'screen' : 'controls' }));
    requestAnimationFrame(loop);
    setTimeout(() => { stageFor('osc').then(() => stageFor('modular')).catch(() => {}); }, 1000);
  })();
})();
