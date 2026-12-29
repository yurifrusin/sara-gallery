{
  const $ = id => document.getElementById(id);
  const { site, works } = JSON.parse($('data').textContent);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const collate = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }).compare;
  const yearOf = w => Number(w.year.match(/\d{4}/)?.[0] ?? 0);

  // ---- Gallery ----
  const settings = { view: site.view, sort: site.sort, group: site.group };
  try { Object.assign(settings, JSON.parse(localStorage.getItem('gallery'))); } catch {}
  const picked = new Set();
  let shown = [], rendered = false;

  // Works missing the detail being sorted on always go last.
  const by = key => (a, b) => !a[key] - !b[key] || collate(a[key], b[key]);
  const sorts = {
    newest: (a, b) => yearOf(b) - yearOf(a),
    oldest: (a, b) => !yearOf(a) - !yearOf(b) || yearOf(a) - yearOf(b),
    title: by('title'), medium: by('medium'), series: by('series'),
    custom: () => 0,
  };

  const inOrder = (a, b) => sorts[settings.sort](a, b) || a.order - b.order;

  function groups(list) {
    const key = settings.group;
    if (key === 'none') return [['', list]];
    const map = new Map();
    for (const w of list) {
      const names = key === 'tags' ? w.tags : [key === 'year' ? String(yearOf(w) || '') : w[key]];
      for (const n of names.length ? names : ['']) map.set(n, [...(map.get(n) ?? []), w]);
    }
    const direction = key === 'year' && settings.sort !== 'oldest' ? -1 : 1;
    return [...map].sort(([a], [b]) => !a - !b || direction * collate(a, b)).map(([n, l]) => [n || 'Not specified', l]);
  }

  const picture = (w, sizes) => `<img src="${w.thumb.small.src}" srcset="${w.thumb.small.src} ${w.thumb.small.w}w, ${w.thumb.medium.src} ${w.thumb.medium.w}w" sizes="${sizes}" width="${w.thumb.medium.w}" height="${w.thumb.medium.h}" alt="" loading="lazy">`;
  // "sizes" is the width drawn, so portrait works are scaled down from the cell size.
  const drawn = (w, cell) => `${Math.round(cell * Math.min(1, w.thumb.medium.w / w.thumb.medium.h))}px`;
  const cells = { xl: 560, large: 300, medium: 180, small: 110, list: 32 };

  const grid = list => `<div class="grid ${settings.view}">${list.map(w => `
    <button class="item" data-slug="${w.slug}">
      <span class="frame">${picture(w, drawn(w, cells[settings.view]))}</span>
      <span class="name">${esc(w.title)}${w.year ? ` <span class="year">${esc(w.year)}</span>` : ''}</span>
    </button>`).join('')}</div>`;

  const table = list => `<table><thead><tr><th></th><th>Title</th><th>Year</th><th>Medium</th>
    <th class="dimensions">Size</th><th class="series">Series</th><th class="tags-col">Tags</th></tr></thead><tbody>${list.map(w => `
    <tr data-slug="${w.slug}"><td>${picture(w, '40px')}</td><td><button>${esc(w.title)}</button></td><td>${esc(w.year)}</td><td>${esc(w.medium)}</td>
    <td class="dimensions">${esc(w.dimensions)}</td><td class="series">${esc(w.series)}</td><td class="tags-col">${esc(w.tags.join(', '))}</td></tr>`).join('')}</tbody></table>`;

  function render() {
    rendered = true;
    const words = $('search').value.toLowerCase().split(/\s+/).filter(Boolean);
    const list = works.filter(w => {
      const text = [w.title, w.year, w.medium, w.dimensions, w.series, w.notes, ...w.tags].join(' ').toLowerCase();
      return [...picked].every(t => w.tags.includes(t)) && words.every(q => text.includes(q));
    }).sort(inOrder);
    const parts = groups(list);
    // Previous and Next follow the order on screen.
    shown = [...new Set(parts.flatMap(([, l]) => l))];
    $('works').innerHTML = list.length ? parts.map(([name, l]) => `<section>${name ? `<h2>${esc(name)}<span>${l.length}</span></h2>` : ''}${settings.view === 'details' ? table(l) : grid(l)}</section>`).join('')
      : `<p class="empty">${works.length ? 'No works match.' : 'No works yet.'}</p>`;
    $('tags-button').classList.toggle('on', picked.size > 0);
  }

  for (const id of ['view', 'sort', 'group']) {
    if (![...$(id).options].some(o => o.value === settings[id])) settings[id] = $(id).options[0].value;
    $(id).value = settings[id];
    $(id).addEventListener('change', () => {
      settings[id] = $(id).value;
      try { localStorage.setItem('gallery', JSON.stringify(settings)); } catch {}
      render();
    });
  }
  $('search').addEventListener('input', render);

  const allTags = [...new Set(works.flatMap(w => w.tags))].sort(collate);
  $('tags-button').hidden = !allTags.length;
  $('tags').innerHTML = allTags.map(t => `<button aria-pressed="false" data-tag="${esc(t)}">${esc(t)}</button>`).join('');
  $('tags-button').addEventListener('click', () => {
    $('tags').hidden = !$('tags').hidden;
    $('tags-button').setAttribute('aria-expanded', String(!$('tags').hidden));
  });
  $('tags').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const on = !picked.has(b.dataset.tag);
    picked[on ? 'add' : 'delete'](b.dataset.tag);
    b.setAttribute('aria-pressed', String(on));
    render();
  });
  const workAt = e => works.find(w => w.slug === e.target.closest('[data-slug]')?.dataset.slug);
  $('works').addEventListener('click', e => { const w = workAt(e); if (w) open(w); });

  // ---- Details popup (right click) ----
  const label = w => `<div class="label"><strong>${esc(w.title)}</strong>
    ${[w.year, w.medium, w.dimensions, w.series].filter(Boolean).map(t => `<p>${esc(t)}</p>`).join('')}
    ${w.notes ? `<p class="notes">${esc(w.notes)}</p>` : ''}${w.tags.length ? `<p class="tags">${esc(w.tags.join(', '))}</p>` : ''}</div>`;
  const hidePopup = () => { $('popup').hidden = true; };
  function popup(w, x, y) {
    const p = $('popup');
    p.innerHTML = label(w);
    p.hidden = false;
    p.style.left = `${Math.max(0, Math.min(x, innerWidth - p.offsetWidth - 8))}px`;
    const floor = current && $('strip').classList.contains('show') ? $('strip').getBoundingClientRect().top : innerHeight; // keep clear of the filmstrip
    p.style.top = `${Math.max(0, Math.min(y, floor - p.offsetHeight - 8))}px`;
  }
  const togglePopup = (w, x, y) => ($('popup').hidden ? popup(w, x, y) : hidePopup());
  document.addEventListener('contextmenu', e => {
    const w = current ?? workAt(e);
    if ($('popup').contains(e.target)) return;
    if (!w) return hidePopup();
    e.preventDefault();
    if ($('strip').contains(e.target)) return;
    if (current) togglePopup(w, e.clientX, e.clientY); else popup(w, e.clientX, e.clientY);
  });
  // Remember whether this press closed the popup, so the same tap does not also toggle the bars.
  let closedPopup = false;
  document.addEventListener('pointerdown', e => {
    closedPopup = false;
    if (e.button !== 0 || $('popup').hidden || $('popup').contains(e.target) || e.target.id === 'info') return;
    hidePopup();
    closedPopup = true;
  });
  addEventListener('scroll', hidePopup, { passive: true });

  // ---- Full view ----
  // The front page (no #) is a slideshow of the whole collection; #gallery lists the works;
  // #name-of-work is one work opened from the gallery or from a link.
  let current = null, mode = 'gallery', pushed = false, opener = null, idle;
  const viewer = $('viewer'), art = $('art'), bar = $('bar'), strip = $('strip');
  const setHash = (method, hash) => { try { history[method](null, '', hash || location.pathname + location.search); } catch {} };

  function fit() {
    if (!current) return;
    const scale = Math.min(viewer.clientWidth / current.w, viewer.clientHeight / current.h, 1);
    art.style.width = `${current.w * scale}px`;
    art.style.height = `${current.h * scale}px`;
    tone();
  }
  // Makes each word of the menu, and each arrow, black or white, whichever reads better on the artwork beneath it.
  const canvas = document.createElement('canvas'), ink = canvas.getContext('2d', { willReadFrequently: true });
  const linear = Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 3294.6 : ((i / 255 + 0.055) / 1.055) ** 2.4));
  function tone() {
    if (!current || !art.naturalWidth) return; // runs again once the picture has loaded
    const zoom = 0.5, w = parseFloat(art.style.width), h = parseFloat(art.style.height);
    canvas.width = Math.ceil(viewer.clientWidth * zoom);
    canvas.height = Math.ceil(viewer.clientHeight * zoom);
    ink.fillStyle = getComputedStyle(viewer).backgroundColor;
    ink.fillRect(0, 0, canvas.width, canvas.height);
    ink.drawImage(art, (viewer.clientWidth - w) / 2 * zoom, (viewer.clientHeight - h) / 2 * zoom, w * zoom, h * zoom);
    for (const word of [...bar.children, $('left'), $('right')]) {
      const box = (word.querySelector('svg') ?? word).getBoundingClientRect();
      if (!box.width) continue;
      let light = false, unclear = 1;
      try {
        // Only the middle of the box holds lettering or the arrow.
        const { data } = ink.getImageData(box.left * zoom, (box.top + box.height * 0.25) * zoom, Math.ceil(box.width * zoom), Math.ceil(box.height * 0.5 * zoom));
        let onWhite = 0, onBlack = 0; // how many points each colour of lettering would be hard to read on
        for (let i = 0; i < data.length; i += 4) {
          const brightness = 0.2126 * linear[data[i]] + 0.7152 * linear[data[i + 1]] + 0.0722 * linear[data[i + 2]] + 0.05;
          if (1.05 / brightness < 4.5) onWhite++;
          if (brightness / 0.061 < 4.5) onBlack++;
        }
        light = onWhite < onBlack;
        unclear = Math.min(onWhite, onBlack) / (data.length / 4);
      } catch {} // the browser refused to read the picture: dark lettering with a halo
      word.classList.toggle('light', light);
      word.classList.toggle('halo', unclear > 0.05);
    }
  }
  // From the gallery, stay within what was on screen there; the front page uses everything.
  const around = () => (mode === 'work' && shown.includes(current) ? shown : [...works].sort(inOrder));
  function show(w) {
    current = w;
    hidePopup();
    viewer.hidden = false;
    $('page').inert = true;
    document.documentElement.style.overflow = 'hidden';
    art.removeAttribute('src'); // never leave the previous work on screen while the next one loads
    art.style.backgroundImage = `url("${w.preview}")`;
    art.onload = () => { art.style.backgroundImage = ''; tone(); };
    art.src = w.full;
    art.alt = w.title;
    fit();
    drawStrip();
    const list = around(), i = list.indexOf(w);
    for (const step of [1, -1]) new Image().src = list.at((i + step) % list.length).full;
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  // Puts another work on screen; "move" animates a copy of the old one and the new one.
  function change(w, move) {
    const old = art.cloneNode();
    art.style.transform = '';
    show(w);
    if (mode === 'work') setHash('replaceState', `#${w.slug}`);
    schedule();
    if (calm.matches) return;
    old.removeAttribute('id');
    old.className = 'leaving';
    old.alt = '';
    viewer.prepend(old);
    move(old).onfinish = () => old.remove();
  }
  const fade = w => change(w, old => {
    art.animate({ opacity: [0, 1] }, { duration: 1200, easing: 'ease-in-out' });
    return old.animate({ opacity: [1, 0] }, { duration: 1200, easing: 'ease-in-out' });
  });
  function slide(n, from = 0) {
    const list = around(), width = viewer.clientWidth, timing = { duration: 260, easing: 'ease-out' };
    change(list.at((list.indexOf(current) + n) % list.length), old => {
      art.animate({ transform: [`translateX(${from + n * width}px)`, 'none'] }, timing);
      return old.animate({ transform: [`translateX(${from}px)`, `translateX(${-n * width}px)`] }, timing);
    });
  }

  function open(w) {
    opener = document.activeElement;
    mode = 'work';
    show(w);
    setHash('pushState', `#${w.slug}`);
    pushed = true;
    schedule();
    viewer.focus();
  }
  function hide() {
    mode = 'gallery';
    pushed = false;
    if (!rendered) render();
    if (!current) return;
    current = null;
    hidePopup();
    endDrag();
    for (const old of viewer.querySelectorAll('.leaving')) old.remove();
    reveal(false, false);
    viewer.hidden = true;
    $('page').inert = false;
    document.documentElement.style.overflow = '';
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    opener?.focus?.({ preventScroll: true });
    opener = null;
  }
  function close() {
    if (pushed) history.back(); else location.hash = 'gallery';
  }
  function route() {
    const hash = location.hash.slice(1), w = works.find(x => x.slug === hash);
    if (w) {
      mode = 'work';
      if (w !== current) show(w);
    } else if (hash === 'gallery' || !works.length) {
      hide();
    } else {
      mode = 'front';
      pushed = false;
      if (!current) show(nextAtRandom());
    }
    schedule();
  }
  addEventListener('popstate', route);
  addEventListener('hashchange', route);
  addEventListener('resize', fit);

  // ---- Slideshow ----
  // Works come up in random order, and none returns until all the others have been seen.
  const interval = Math.max(3, Number(site.slideshowSeconds) || 15) * 1000;
  let deck = [], paused = false, timer;
  function nextAtRandom() {
    deck = deck.filter(w => w !== current);
    if (!deck.length) {
      deck = works.filter(w => w !== current || works.length === 1);
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
    }
    return deck.pop();
  }
  const playing = () => mode === 'front' && !paused;
  function schedule(delay = interval) {
    clearTimeout(timer);
    $('play').hidden = works.length < 2;
    $('play').textContent = playing() ? 'Pause' : 'Play';
    tone();
    if (playing() && works.length > 1) timer = setTimeout(advance, delay);
  }
  async function advance() {
    // Hold still while someone is using the controls, reading the details or on another tab.
    const busy = document.hidden || dragging || !$('popup').hidden || viewer.querySelector('.show, :focus-visible:not(#art)');
    if (busy) return schedule(1000);
    const before = current, next = nextAtRandom(), picture = new Image();
    picture.src = next.full;
    await picture.decode().catch(() => {});
    if (playing() && current === before && $('popup').hidden && !dragging) fade(next); else schedule();
  }
  $('play').addEventListener('click', () => {
    if (mode === 'work') { // carry on from this work as the front page
      mode = 'front';
      pushed = false;
      paused = false;
      setHash('pushState', '');
    } else paused = !paused;
    schedule();
  });

  // ---- Filmstrip ----
  let inStrip = '';
  function drawStrip() {
    const list = around(), key = list.map(w => w.slug).join();
    if (key !== inStrip) {
      inStrip = key;
      strip.innerHTML = list.map(w => `<button data-pick="${w.slug}" aria-label="${esc(w.title)}"><img src="${w.thumb.strip.src}" width="${w.thumb.strip.w}" height="${w.thumb.strip.h}" alt="" loading="lazy" draggable="false"></button>`).join('');
    }
    strip.querySelector('[aria-current]')?.removeAttribute('aria-current');
    strip.querySelector(`[data-pick="${current.slug}"]`)?.setAttribute('aria-current', 'true');
    if (!strip.classList.contains('show')) centre();
  }
  function centre() {
    const b = strip.querySelector('[aria-current]');
    if (b) strip.scrollLeft = b.offsetLeft - (strip.clientWidth - b.offsetWidth) / 2;
  }
  strip.addEventListener('click', e => {
    const w = works.find(x => x.slug === e.target.closest('button')?.dataset.pick);
    if (w && w !== current) fade(w);
  });
  strip.addEventListener('wheel', e => {
    e.stopPropagation();
    if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    strip.scrollLeft += e.deltaY * (e.deltaMode ? 30 : 1);
  }, { passive: false });
  // With a mouse, resting near either end runs the film along.
  let run = 0, running = false;
  function roll() {
    running = run !== 0 && strip.classList.contains('show');
    if (!running) return;
    strip.scrollLeft += run;
    requestAnimationFrame(roll);
  }
  strip.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const place = e.clientX / innerWidth, end = 0.12;
    run = place < end ? -10 * (1 - place / end) : place > 1 - end ? 10 * (1 - (1 - place) / end) : 0;
    if (run && !running) roll();
  });
  strip.addEventListener('pointerleave', () => { run = 0; });

  // ---- Controls that appear on hover ----
  // side: -1 shows the left arrow, 1 the right one, 'both' both.
  function reveal(top, bottom, side = 0) {
    $('left').classList.toggle('show', side === -1 || side === 'both');
    $('right').classList.toggle('show', side === 1 || side === 'both');
    if (bottom && !strip.classList.contains('show')) centre();
    if (top && !bar.classList.contains('show')) tone();
    bar.classList.toggle('show', top);
    strip.classList.toggle('show', bottom);
  }
  let mouseAt = null;
  viewer.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || dragging) return;
    // Browsers also send this when the page changes under a mouse that is lying still.
    const moved = mouseAt && (mouseAt.x !== e.clientX || mouseAt.y !== e.clientY);
    mouseAt = { x: e.clientX, y: e.clientY };
    if (!moved) return;
    viewer.classList.remove('idle');
    clearTimeout(idle);
    const top = e.clientY < 90 || bar.contains(e.target);
    const bottom = !top && (strip.contains(e.target) || e.clientY > innerHeight - 90);
    const edge = Math.min(160, Math.max(80, innerWidth * 0.12));
    const side = top || bottom ? 0 : e.clientX < edge ? -1 : e.clientX > innerWidth - edge ? 1 : 0;
    reveal(top, bottom, side);
    if (!top && !bottom && !side) idle = setTimeout(() => viewer.classList.add('idle'), 1500);
  });
  viewer.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') reveal(false, false); });

  // Swipe with a finger, drag with the mouse, or swipe sideways on a trackpad to change the work.
  // A tap on a touch screen shows or hides the controls.
  let start = null, dragging = false;
  function endDrag() {
    start = null;
    dragging = false;
    viewer.classList.remove('dragging');
    art.style.transform = '';
  }
  viewer.addEventListener('pointerdown', e => {
    endDrag(); // a second finger means pinching, not swiping
    const mouse = e.pointerType === 'mouse';
    if (!e.isPrimary || e.button !== 0 || bar.contains(e.target) || e.target.closest('.arrow') || strip.contains(e.target)) return;
    if ((window.visualViewport?.scale ?? 1) > 1.05) return; // zoomed in: moving looks around the work
    start = { x: e.clientX, y: e.clientY, t: e.timeStamp, mouse };
  });
  viewer.addEventListener('pointermove', e => {
    if (!start || !e.isPrimary) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!dragging && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
      dragging = true;
      viewer.classList.add('dragging');
      viewer.setPointerCapture(e.pointerId);
      reveal(false, false);
    }
    if (dragging) art.style.transform = `translateX(${dx}px)`;
  });
  viewer.addEventListener('pointercancel', endDrag);
  viewer.addEventListener('pointerup', e => {
    if (!start || !e.isPrimary) return;
    const { x, y, t, mouse } = start, swiped = dragging;
    const dx = e.clientX - x, held = e.timeStamp - t;
    endDrag();
    if (swiped) {
      // Either a deliberate drag or a short quick flick.
      if (Math.abs(dx) > 60 || (Math.abs(dx) > 25 && held < 250)) slide(dx < 0 ? 1 : -1, dx);
      else if (!calm.matches) art.animate({ transform: [`translateX(${dx}px)`, 'none'] }, { duration: 160, easing: 'ease-out' });
    } else if (!mouse && Math.hypot(dx, e.clientY - y) < 10 && held < 400 && !closedPopup) {
      const on = !bar.classList.contains('show');
      reveal(on, on);
    }
  });
  // One trackpad swipe sends many small wheel events, so wait for them to stop before the next one counts.
  let travelled = 0, spent = false, quiet;
  viewer.addEventListener('wheel', e => {
    if (e.ctrlKey || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    e.preventDefault(); // otherwise the browser may go back a page
    clearTimeout(quiet);
    quiet = setTimeout(() => { travelled = 0; spent = false; }, 150);
    travelled += e.deltaX;
    if (spent || Math.abs(travelled) < 50) return;
    spent = true;
    slide(travelled > 0 ? 1 : -1);
  }, { passive: false });

  const info = () => togglePopup(current, innerWidth, innerHeight);
  const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  $('full').hidden = !document.fullscreenEnabled;
  $('close').addEventListener('click', e => { e.preventDefault(); close(); });
  $('left').addEventListener('click', () => slide(-1));
  $('right').addEventListener('click', () => slide(1));
  $('info').addEventListener('click', info);
  $('full').addEventListener('click', fullscreen);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('popup').hidden) return hidePopup();
    if (!current || e.ctrlKey || e.metaKey || e.altKey) return;
    const action = { Escape: () => mode === 'work' && close(), ArrowRight: () => slide(1), ArrowLeft: () => slide(-1), i: info, f: () => document.fullscreenEnabled && fullscreen() }[e.key];
    if (action) { e.preventDefault(); action(); }
  });

  route();
  // Once per visit, show the controls for a moment so people learn where they are.
  let seen = true;
  try { seen = sessionStorage.getItem('seen'); sessionStorage.setItem('seen', '1'); } catch {}
  if (!seen && current) {
    reveal(true, true, matchMedia('(hover: hover)').matches ? 'both' : 0);
    setTimeout(() => reveal(false, false), 2500);
  }
}
