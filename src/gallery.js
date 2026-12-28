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
  let shown = [];

  // Works missing the detail being sorted on always go last.
  const by = key => (a, b) => !a[key] - !b[key] || collate(a[key], b[key]);
  const sorts = {
    newest: (a, b) => yearOf(b) - yearOf(a),
    oldest: (a, b) => !yearOf(a) - !yearOf(b) || yearOf(a) - yearOf(b),
    title: by('title'), medium: by('medium'), series: by('series'),
    custom: () => 0,
  };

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

  const picture = (w, sizes) => `<img src="${w.img.small.src}" srcset="${w.img.small.src} ${w.img.small.w}w, ${w.img.medium.src} ${w.img.medium.w}w" sizes="${sizes}" width="${w.w}" height="${w.h}" alt="" loading="lazy">`;
  // "sizes" is the width drawn, so portrait works are scaled down from the cell size.
  const drawn = (w, cell) => `${Math.round(cell * Math.min(1, w.w / w.h))}px`;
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
    const words = $('search').value.toLowerCase().split(/\s+/).filter(Boolean);
    const list = works.filter(w => {
      const text = [w.title, w.year, w.medium, w.dimensions, w.series, w.notes, ...w.tags].join(' ').toLowerCase();
      return [...picked].every(t => w.tags.includes(t)) && words.every(q => text.includes(q));
    }).sort((a, b) => sorts[settings.sort](a, b) || a.order - b.order);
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
    p.style.top = `${Math.max(0, Math.min(y, innerHeight - p.offsetHeight - 8))}px`;
  }
  const togglePopup = (w, x, y) => ($('popup').hidden ? popup(w, x, y) : hidePopup());
  document.addEventListener('contextmenu', e => {
    const w = current ?? workAt(e);
    if ($('popup').contains(e.target)) return;
    if (!w) return hidePopup();
    e.preventDefault();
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
  let current = null, pushed = false, opener = null, idle;
  const viewer = $('viewer'), art = $('art'), bar = $('bar'), caption = $('caption');
  const setHash = (method, hash) => { try { history[method](null, '', hash || location.pathname + location.search); } catch {} };

  function fit() {
    if (!current) return;
    const scale = Math.min(viewer.clientWidth / current.w, viewer.clientHeight / current.h, 1);
    art.style.width = `${current.w * scale}px`;
    art.style.height = `${current.h * scale}px`;
  }
  function show(w) {
    if (!current) opener = document.activeElement;
    current = w;
    hidePopup();
    viewer.hidden = false;
    $('page').inert = true;
    document.documentElement.style.overflow = 'hidden';
    art.removeAttribute('src'); // never leave the previous work on screen while the next one loads
    art.style.backgroundImage = `url("${w.img.small.src}")`;
    art.onload = () => { art.style.backgroundImage = ''; };
    art.src = w.img.full.src;
    art.alt = w.title;
    fit();
    caption.innerHTML = label(w);
    const list = around(), i = list.indexOf(w);
    $('count').textContent = `${i + 1} of ${list.length}`;
    for (const step of [1, -1]) new Image().src = list.at((i + step) % list.length).img.full.src;
  }
  const around = () => (shown.includes(current) ? shown : works);
  function open(w) {
    show(w);
    setHash('pushState', `#${w.slug}`);
    pushed = true;
    viewer.focus();
    // The first time, show the controls for a moment so people learn where they are.
    let seen = true;
    try { seen = sessionStorage.getItem('seen'); sessionStorage.setItem('seen', '1'); } catch {}
    if (!seen) { reveal(true, true, matchMedia('(hover: hover)').matches ? 'both' : 0); setTimeout(() => reveal(false, false), 1800); }
  }
  function step(n) {
    const list = around();
    const w = list.at((list.indexOf(current) + n) % list.length);
    show(w);
    setHash('replaceState', `#${w.slug}`);
  }
  function hide() {
    if (!current) return;
    current = null;
    pushed = false;
    hidePopup();
    endDrag();
    for (const old of viewer.querySelectorAll('.leaving')) old.remove();
    reveal(false, false);
    viewer.hidden = true;
    $('page').inert = false;
    document.documentElement.style.overflow = '';
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    opener?.focus?.({ preventScroll: true });
  }
  function close() {
    const back = pushed;
    hide();
    if (back) history.back(); else setHash('replaceState', '');
  }
  function route() {
    const w = works.find(x => x.slug === location.hash.slice(1));
    if (!w) hide(); else if (w !== current) show(w);
  }
  addEventListener('popstate', route);
  addEventListener('hashchange', route);
  addEventListener('resize', fit);

  // side: -1 shows the left arrow, 1 the right one, 'both' both.
  function reveal(top, corner, side = 0) {
    $('left').classList.toggle('show', side === -1 || side === 'both');
    $('right').classList.toggle('show', side === 1 || side === 'both');
    bar.classList.toggle('show', top);
    caption.classList.toggle('show', corner);
  }
  viewer.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || dragging) return;
    viewer.classList.remove('idle');
    clearTimeout(idle);
    const top = e.clientY < 90 || bar.contains(e.target);
    const corner = caption.contains(e.target) || (e.clientX > innerWidth - Math.min(320, innerWidth / 3) && e.clientY > innerHeight - Math.min(200, innerHeight / 3));
    const edge = Math.min(160, Math.max(80, innerWidth * 0.12));
    const side = top || corner ? 0 : e.clientX < edge ? -1 : e.clientX > innerWidth - edge ? 1 : 0;
    reveal(top, corner, side);
    if (!top && !corner && !side) idle = setTimeout(() => viewer.classList.add('idle'), 1500);
  });
  viewer.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') reveal(false, false); });

  // Swipe with a finger, drag with the mouse, or swipe sideways on a trackpad to change the work.
  // A tap on a touch screen shows or hides the controls.
  let start = null, dragging = false;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  function slide(n, from = 0) {
    const old = art.cloneNode(), width = viewer.clientWidth;
    art.style.transform = '';
    step(n);
    if (calm.matches) return;
    old.removeAttribute('id');
    old.className = 'leaving';
    old.alt = '';
    viewer.prepend(old);
    const timing = { duration: 260, easing: 'ease-out' };
    old.animate({ transform: [`translateX(${from}px)`, `translateX(${-n * width}px)`] }, timing).onfinish = () => old.remove();
    art.animate({ transform: [`translateX(${from + n * width}px)`, 'none'] }, timing);
  }
  function endDrag() {
    start = null;
    dragging = false;
    viewer.classList.remove('dragging');
    art.style.transform = '';
  }
  viewer.addEventListener('pointerdown', e => {
    endDrag(); // a second finger means pinching, not swiping
    const mouse = e.pointerType === 'mouse';
    if (!e.isPrimary || e.button !== 0 || bar.contains(e.target) || e.target.closest('.arrow') || (mouse && caption.contains(e.target))) return;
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
    } else if (!mouse && Math.hypot(dx, e.clientY - y) < 10 && held < 400 && !closedPopup && !caption.contains(e.target)) {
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
  $('close').addEventListener('click', close);
  $('prev').addEventListener('click', () => slide(-1));
  $('next').addEventListener('click', () => slide(1));
  $('left').addEventListener('click', () => slide(-1));
  $('right').addEventListener('click', () => slide(1));
  $('info').addEventListener('click', info);
  $('full').addEventListener('click', fullscreen);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('popup').hidden) return hidePopup();
    if (!current || e.ctrlKey || e.metaKey || e.altKey) return;
    const action = { Escape: close, ArrowRight: () => slide(1), ArrowLeft: () => slide(-1), i: info, f: () => document.fullscreenEnabled && fullscreen() }[e.key];
    if (action) { e.preventDefault(); action(); }
  });

  render();
  route();
}
