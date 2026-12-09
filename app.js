'use strict';
(() => {
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];
  const source = window.CASE_DATA.cases;
  const cases = source;
  const overlays = window.VIDEO_OVERLAYS || {};
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const video = $('#case-video');
  const canvas = $('#video-overlay');
  const ctx = canvas.getContext('2d');
  const colors = ['#91afe0', '#91afe0', '#91afe0', '#91afe0', '#91afe0', '#91afe0', '#91afe0'];
  const shortTasks = {'3D detection':'Detection','3D grounding':'Find an object','3D captioning':'Describe an object','Spatial reasoning':'Spatial questions'};
  let current, mode = 'ours', layerIndex = 0, routingFrame = 0, paused = reducedMotion.matches;
  let layerTimer = null, inView = false, lastDrawnFrame = -1, playRequest = 0;
  const rows = [];
  let videoFetch = null, videoBlobUrl = null;
  const path = value => value;
  const percentage = value => `${(value * 100).toFixed(2)}%`;
  const thumb = c => c.frames[c.selected_frame || 0].thumbnail || c.frames[c.selected_frame || 0].src;
  const modeLabel = key => ({ours:'Model prediction',gt:'Ground truth',target:'Given target',input:'Input only'}[key]);
  function poster(c) {
    const f = c.frames[c.selected_frame || 0];
    return c.task === '3D detection' ? f.src : f.ours || (c.task === '3D captioning' ? f.gt : null) || f.src;
  }
  function makeBars() {
    $('#expert-bars').replaceChildren(); rows.length = 0;
    current.routing.experts.forEach((name, i) => {
      const row = document.createElement('div'); row.className = 'expert-row';
      const label = document.createElement('span'); label.className = 'expert-name'; label.textContent = name;
      if (name === 'Image') label.title = 'The original image encoder';
      if (name === 'SD') label.title = 'Stable Diffusion';
      const track = document.createElement('div'); track.className = 'bar-track';
      const fill = document.createElement('div'); fill.className = 'bar-fill'; fill.style.setProperty('--bar-color', colors[i % colors.length]);
      track.append(fill);
      const value = document.createElement('span'); value.className = 'bar-value';
      row.append(label, track, value); $('#expert-bars').append(row); rows.push({row,fill,value});
    });
  }
  function renderLayer() {
    const layer = current.routing.layers[layerIndex];
    const weights = layer.weights[routingFrame];
    rows.forEach(({row,fill,value},i) => {
      fill.style.width = `${Math.max(0,Math.min(1,weights[i]))*100}%`;
      value.textContent = percentage(weights[i]); row.classList.toggle('selected',weights[i] > 0);
    });
    $$('[data-layer]').forEach(button => button.setAttribute('aria-pressed',String(Number(button.dataset.layer) === layerIndex)));
    const selected = weights.map((weight,i) => ({name:current.routing.experts[i],weight})).filter(e => e.weight > 0).sort((a,b) => b.weight-a.weight);
    const summary = $('#layer-summary'); summary.replaceChildren();
    const title = document.createElement('strong'); title.textContent = `Layer ${layer.layer}`;
    summary.append(title, ` selects ${selected.map(e => e.name).join(', ')}.${layer.injection[routingFrame] === 0 ? ' No visual update at this layer.' : ''}`);
    $('#injection-value').textContent = percentage(layer.injection[routingFrame]);
  }
  function updateTimer() {
    clearInterval(layerTimer); layerTimer = null;
    $('#selection').classList.toggle('is-paused', paused || !inView || document.hidden);
    $('#pause-layers').textContent = paused ? 'Play layers' : 'Pause';
    $('#pause-layers').setAttribute('aria-pressed',String(paused));
    if (!paused && inView && !document.hidden) layerTimer = setInterval(() => { layerIndex = (layerIndex + 1) % current.routing.layers.length; renderLayer(); }, 2400);
  }
  function renderGallery(task = 'all') {
    const gallery = $('#case-gallery'); gallery.replaceChildren();
    const visible = cases.filter(c => task === 'all' || c.task === task);
    for (const c of visible) {
      const button = document.createElement('button'); button.dataset.case = c.id; button.setAttribute('aria-pressed',String(current?.id === c.id));
      const img = document.createElement('img'); img.src = poster(c); img.alt = ''; img.loading = 'lazy';
      const taskLabel = document.createElement('span'); taskLabel.className = 'film-task'; taskLabel.textContent = shortTasks[c.task];
      const title = document.createElement('span'); title.className = 'film-title'; title.textContent = c.title;
      button.append(img,taskLabel,title); button.addEventListener('click',() => selectCase(c)); gallery.append(button);
    }
    if (!visible.includes(current) && visible.length) selectCase(visible[0]);
  }
  function conciseQuestion(c) {
    if (c.task === '3D grounding') return c.question.split('Text: ')[1]?.split('\nOutput')[0] || c.question;
    if (c.task === '3D detection') return 'Find the objects and their 3D boxes from four views of the room.';
    return c.question;
  }
  function answer(c) {
    if(c.task === '3D detection') return 'Two couches and a table. Predicted 3D boxes are shown in the video.';
    if(c.task === '3D grounding') return `Bathtub located. 3D IoU: ${c.iou.toFixed(3)}.`;
    const option = (c.options || []).find(option => option.startsWith(`${c.ours}.`));
    return option ? option.replace(/^[A-Z]\.\s*/, '') : c.ours;
  }
  async function loadVideo(c, request) {
    if (videoFetch) videoFetch.abort();
    if (videoBlobUrl) { URL.revokeObjectURL(videoBlobUrl); videoBlobUrl = null; }
    if (!c.video_parts) { video.src = path(c.video); video.load(); return; }
    const controller = new AbortController(); videoFetch = controller;
    video.removeAttribute('src'); video.load();
    $('#video-label').textContent = 'Loading video…';
    try {
      const parts = await Promise.all(c.video_parts.map(async url => {
        const response = await fetch(url, {signal:controller.signal});
        if (!response.ok) throw new Error('Video unavailable');
        return response.arrayBuffer();
      }));
      if (request !== playRequest) return;
      videoBlobUrl = URL.createObjectURL(new Blob(parts, {type:'video/mp4'}));
      video.src = videoBlobUrl; video.load();
    } catch (error) {
      if (error.name !== 'AbortError' && request === playRequest) $('#video-label').textContent = 'Video could not load. Select this example to retry.';
    }
  }
  function selectCase(c) {
    current = c; routingFrame = c.selected_frame || 0; layerIndex = 0; lastDrawnFrame = -1; playRequest++;
    video.pause(); canvas.hidden = true; ctx.clearRect(0,0,canvas.width,canvas.height);
    const data = overlays[c.id]; canvas.width = data?.width || 1296; canvas.height = data?.height || 968; mode = data ? (data.modes.ours ? 'ours' : 'target') : 'input';
    $('#case-title').textContent = c.title;
    $('#case-task').textContent = c.task;
    $('#case-question').textContent = conciseQuestion(c); $('#case-answer').textContent = answer(c);
    $('#routing-input-image').src = path(thumb(c));
    $('#routing-input-label').textContent = `Weights for input ${routingFrame+1} / ${c.frames.length}`;
    $('#video-note').textContent = data ? (c.task === '3D captioning' ? 'Given target box; the caption is the model output. Input-view preview: 0.6 s per image.' : 'Recorded 3D predictions projected into each view. Input-view preview: 0.6 s per image; not continuous tracking.') : 'Original video. The model uses 32 sampled inputs; the chart shows one of those inputs.';
    const controls = $('#overlay-controls'); controls.replaceChildren();
    for (const key of data ? [...Object.keys(data.modes),'input'] : ['input']) {
      const button = document.createElement('button'); button.dataset.mode = key; button.textContent = modeLabel(key); button.setAttribute('aria-pressed',String(key === mode));
      button.addEventListener('click',() => { mode = key; lastDrawnFrame = -1; $$('[data-mode]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.mode === mode))); drawOverlay(); }); controls.append(button);
    }
    video.poster = path(thumb(c)); loadVideo(c, playRequest);
    $('#video-stage').style.aspectRatio = data ? `${data.width}/${data.height}` : '4/3';
    $('#video-stage').style.setProperty('--video-aspect', data ? data.width / data.height : 4 / 3);
    $$('[data-case]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.case === c.id)));
    makeBars(); renderLayer(); updateTimer();
  }
  function inputAtTime(time) {
    const data = overlays[current.id];
    if (data) return Math.min(current.frames.length-1,Math.max(0,Math.floor((time + 0.0001)/data.secondsPerFrame)));
    let nearest = 0;
    current.frames.forEach((frame,i) => { if (Math.abs(frame.time_seconds-time) < Math.abs(current.frames[nearest].time_seconds-time)) nearest = i; });
    return nearest;
  }
  function trace(points,closed) {
    ctx.beginPath(); points.forEach(([x,y],i) => i ? ctx.lineTo(x,y) : ctx.moveTo(x,y)); if (closed) ctx.closePath();
  }
  function drawOverlay(decodedTime) {
    if (!current) return;
    const frame = inputAtTime(typeof decodedTime === 'number' ? decodedTime : video.currentTime || 0);
    if (frame === lastDrawnFrame) return; lastDrawnFrame = frame;
    const data = overlays[current.id]; const drawings = data?.modes[mode]?.[frame];
    ctx.clearRect(0,0,canvas.width,canvas.height); canvas.hidden = !drawings;
    $('#video-label').textContent = data ? `${modeLabel(mode)} · View ${frame+1} / ${current.frames.length}` : 'Original scene video';
    if (!drawings) return;
    const scale = canvas.width / 1296;
    for (const box of drawings) {
      ctx.fillStyle = box.color; ctx.globalAlpha = .08;
      box.faces.forEach(face => { trace(face,true); ctx.fill(); }); ctx.globalAlpha = 1;
      ctx.strokeStyle = '#101e24'; ctx.lineWidth = 5 * scale;
      box.segments.forEach(segment => { trace(segment,false); ctx.stroke(); });
      ctx.strokeStyle = box.color; ctx.lineWidth = 2.6 * scale;
      box.segments.forEach(segment => { trace(segment,false); ctx.stroke(); });
    }
    const placed = [];
    for (const box of drawings) {
      ctx.font = `${22 * scale}px -apple-system, BlinkMacSystemFont, sans-serif`;
      const width = ctx.measureText(box.label).width + 25 * scale, height = 34 * scale;
      const x = Math.max(5,Math.min(canvas.width-width-5,box.anchor[0]));
      let y = Math.max(55*scale,Math.min(canvas.height-height-60*scale,box.anchor[1]-height-8*scale));
      for (let n=0;n<8 && placed.some(p => x < p.x+p.w && x+width > p.x && y < p.y+height && y+height > p.y);n++) y = Math.min(canvas.height-height-60*scale,y+height+5*scale);
      placed.push({x,y,w:width});
      ctx.fillStyle = '#12212bef'; ctx.fillRect(x,y,width,height);
      ctx.fillStyle = box.color; ctx.fillRect(x,y,4*scale,height);
      ctx.fillStyle = '#fff'; ctx.fillText(box.label,x+13*scale,y+24*scale);
    }
  }
  function maybePlay() {
    if (!inView || reducedMotion.matches || document.hidden) return;
    const request = playRequest;
    video.play().catch(() => { if (request === playRequest) $('#video-label').textContent = 'Press play to watch the example'; });
  }
  video.addEventListener('loadedmetadata',() => {
    if (video.videoWidth && video.videoHeight) {
      $('#video-stage').style.aspectRatio = `${video.videoWidth}/${video.videoHeight}`;
      $('#video-stage').style.setProperty('--video-aspect',video.videoWidth / video.videoHeight);
    }
    const data = overlays[current.id];
    video.currentTime = data ? routingFrame * data.secondsPerFrame : current.frames[routingFrame].time_seconds || 0;
    lastDrawnFrame = -1; drawOverlay(); maybePlay();
  });
  video.addEventListener('timeupdate',drawOverlay); video.addEventListener('seeked',() => { lastDrawnFrame=-1; drawOverlay(); });
  // Browser frame callbacks track the actual decoded frame rather than a wall-clock timer.
  if ('requestVideoFrameCallback' in video) {
    const onFrame = (_now,metadata) => {
      // Use mediaTime for exact frame boundary alignment when playback is under load.
      const previous = lastDrawnFrame;
      const actual = inputAtTime(metadata.mediaTime);
      if (previous !== actual) { lastDrawnFrame = -1; drawOverlay(metadata.mediaTime); }
      video.requestVideoFrameCallback(onFrame);
    };
    video.requestVideoFrameCallback(onFrame);
  }
  $('#pause-layers').addEventListener('click',() => { paused = !paused; updateTimer(); });
  $$('[data-layer]').forEach(button => button.addEventListener('click',() => { layerIndex = Number(button.dataset.layer); renderLayer(); updateTimer(); }));
  $$('[data-task]').forEach(button => button.addEventListener('click',() => { $$('[data-task]').forEach(b => b.setAttribute('aria-pressed',String(b===button))); renderGallery(button.dataset.task); }));
  $('#gallery-prev').addEventListener('click',() => $('#case-gallery').scrollBy({left:-416,behavior:reducedMotion.matches?'instant':'smooth'}));
  $('#gallery-next').addEventListener('click',() => $('#case-gallery').scrollBy({left:416,behavior:reducedMotion.matches?'instant':'smooth'}));
  $('#enlarge-method').addEventListener('click',() => $('#lightbox').showModal());
  $('#close-lightbox').addEventListener('click',() => $('#lightbox').close());
  $('#lightbox').addEventListener('click',event => {if(event.target === $('#lightbox')) $('#lightbox').close();});
  $('#copy-citation').addEventListener('click',async () => {
    try { await navigator.clipboard.writeText($('#bibtex').textContent); $('#copy-status').textContent = 'Copied.'; }
    catch {const range = document.createRange();range.selectNodeContents($('#bibtex'));const selection=getSelection();selection.removeAllRanges();selection.addRange(range);$('#copy-status').textContent='Citation selected. Press Ctrl+C or ⌘C to copy.';}
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {inView = entries[0].isIntersecting; updateTimer(); if(inView) maybePlay(); else video.pause();},{threshold:0.12}).observe($('.case-workspace'));
    const navLinks = $$('.topbar nav a');
    const observer = new IntersectionObserver(entries => {for(const entry of entries) if(entry.isIntersecting) navLinks.forEach(a => {const active=a.hash===`#${entry.target.id}`;a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');});},{rootMargin:'-12% 0px -55% 0px',threshold:0});
    navLinks.forEach(a => observer.observe($(a.hash)));
  } else { inView=true; }
  document.addEventListener('visibilitychange',() => {updateTimer();if(document.hidden)video.pause();else maybePlay();});
  reducedMotion.addEventListener('change',event => {paused=event.matches;updateTimer();if(event.matches)video.pause();});
  renderGallery(); updateTimer();
})();
