// Constellation: lines draw on the map, the map fades, and the shape lifts into a floating paper card.
const SVG = 'http://www.w3.org/2000/svg';
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const lines = L.layerGroup().addTo(map);
let current = null;
let run = 0; // Changes whenever something is cancelled, so old timers do nothing.

// Shortest set of lines joining every item (a minimum spanning tree), growing from the first.
function tree(items, distance) {
  const joined = items.slice(0, 1);
  const rest = items.slice(1);
  const edges = [];
  while (rest.length) {
    let best;
    joined.forEach((a) => rest.forEach((b) => {
      const d = distance(a, b);
      if (!best || d.length < best.length) best = { a, b, ...d };
    }));
    edges.push(best);
    joined.push(best.b);
    rest.splice(rest.indexOf(best.b), 1);
  }
  return edges;
}
const onMap = (a, b) => ({ length: map.distance([a.lat, a.lng], [b.lat, b.lng]) });
const onCard = (a, b) => ({ length: Math.hypot(a.x - b.x, a.y - b.y) });
const inArea = (area) => entries.filter((e) => e.area.toLowerCase() === area.toLowerCase());

// Fits one group of memories into a box, keeping its shape, and nudges overlapping dots apart.
function fit(group, cx, cy, width, height) {
  const squash = Math.cos(group[0].lat * Math.PI / 180);
  const raw = group.map((e) => ({ entry: e, x: e.lng * squash, y: -e.lat }));
  const xs = raw.map((p) => p.x);
  const ys = raw.map((p) => p.y);
  const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
  let scale = Math.min(width / (Math.max(...xs) - Math.min(...xs) || Infinity),
    height / (Math.max(...ys) - Math.min(...ys) || Infinity));
  if (!Number.isFinite(scale)) scale = 0;
  const dots = raw.map((p) => ({ entry: p.entry, x: cx + (p.x - midX) * scale, y: cy + (p.y - midY) * scale }));
  for (let pass = 0; pass < 60; pass++) {
    dots.forEach((a, i) => dots.slice(i + 1).forEach((b) => {
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d >= 30) return;
      const ux = d ? (b.x - a.x) / d : 1;
      const uy = d ? (b.y - a.y) / d : 0;
      const push = (30 - d) / 2;
      a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
    }));
  }
  return dots;
}

// Where each area sits on the card for "Everything": rough positions, not true distances.
const PLACES = { tokyo: [185, 135, 220, 150], kamakura: [135, 345, 140, 90], honolulu: [470, 300, 150, 130] };

function shapeFor(area) {
  if (area !== 'All') {
    const dots = fit(inArea(area), 320, 230, 480, 330);
    return { dots, edges: tree(dots, onCard) };
  }
  const groups = Object.entries(PLACES)
    .map(([name, box]) => ({ group: inArea(name), box }))
    .filter((g) => g.group.length)
    .map((g) => fit(g.group, ...g.box));
  const edges = groups.flatMap((dots) => tree(dots, onCard));
  // Join the areas through their closest pair of dots.
  tree(groups, (g, h) => {
    let best;
    g.forEach((from) => h.forEach((to) => {
      const length = onCard(from, to).length;
      if (!best || length < best.length) best = { length, from, to };
    }));
    return best;
  }).forEach((link) => edges.push({ a: link.from, b: link.to }));
  return { dots: groups.flat(), edges };
}

const card = document.createElement('dialog');
card.className = 'card';
card.setAttribute('aria-label', 'Constellation');
card.innerHTML = `
  <header><h2></h2><button type="button" class="x">Back to map</button></header>
  <div class="scope"></div>
  <svg viewBox="0 0 640 460" role="group" aria-label="Memories as dots joined by lines"></svg>
  <div class="note" aria-live="polite"></div>`;
document.body.appendChild(card);
const sky = card.querySelector('svg');
const note = card.querySelector('.note');

function el(name, attributes, parent) {
  const node = document.createElementNS(SVG, name);
  Object.entries(attributes).forEach(([k, v]) => node.setAttribute(k, v));
  parent.appendChild(node);
  return node;
}

// The back of the card, shown like the writing side of a postcard.
const back = document.createElement('div');
back.className = 'back';
back.hidden = true;
card.appendChild(back);
let turning = false;

// Turns the card edge-on, swaps sides while it cannot be seen, then finishes the turn.
function turn(change) {
  if (turning) return;
  if (still()) { change(); return; }
  turning = true;
  const side = (angle) => ({ transform: `perspective(1400px) rotateY(${angle}deg)` });
  card.animate([side(0), side(90)], { duration: 300, easing: 'ease-in' }).onfinish = () => {
    change();
    card.animate([side(-90), side(0)], { duration: 300, easing: 'ease-out' }).onfinish = () => { turning = false; };
  };
}

function showFront() {
  back.hidden = true;
  card.classList.remove('flipped');
  card.style.minHeight = '';
}

function readMemory(entry, dot) {
  turn(() => {
    card.style.minHeight = card.offsetHeight + 'px';
    const title = document.createElement('h3');
    title.textContent = entry.name;
    title.tabIndex = -1;
    const text = document.createElement('p');
    text.textContent = entry.description;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Turn back';
    button.addEventListener('click', () => turn(() => { showFront(); dot.focus(); }));
    // Right side of the postcard: a stamp with the area, and the place name on the address lines.
    const stamp = document.createElement('div');
    stamp.className = 'stamp';
    stamp.textContent = entry.area;
    const address = document.createElement('div');
    address.className = 'address';
    const lines = document.createElement('div');
    lines.className = 'to';
    lines.append(title);
    address.append(stamp, lines);
    // Left side: your photo, if any, and your words.
    const message = document.createElement('div');
    message.className = 'message';
    if (entry.photo) {
      const photo = document.createElement('img');
      photo.src = 'photos/' + encodeURIComponent(entry.photo);
      photo.alt = 'Photo for ' + entry.name;
      message.append(photo);
    }
    message.append(text);
    const postcard = document.createElement('div');
    postcard.className = 'postcard';
    postcard.append(address, message);
    back.replaceChildren(postcard, button);
    back.hidden = false;
    card.classList.add('flipped');
    title.focus();
  });
}

// Draws the shape. "from" gives each dot's starting spot, so it can drift from the map into place.
function render(area, from) {
  const mine = run;
  const { dots, edges } = shapeFor(area);
  sky.replaceChildren();
  note.textContent = 'Hover over a dot to see its name. Select it to turn the card over.';
  card.querySelector('h2').textContent = area === 'All' ? 'Everything' : area;
  card.querySelectorAll('.scope button').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.scope === area));
  });

  const drawn = edges.map((e) => ({ ...e, node: el('line', { class: 'ink' }, sky) }));
  const marks = dots.map((dot) => {
    const g = el('g', { class: 'dot', tabindex: 0, role: 'button', 'aria-label': dot.entry.name }, sky);
    el('circle', { r: 18, class: 'target' }, g);
    el('circle', { r: 7, class: 'point' }, g);
    return { dot, g };
  });
  const label = el('text', { class: 'name', 'text-anchor': 'middle', visibility: 'hidden' }, sky);

  marks.forEach(({ dot, g }) => {
    const show = () => {
      label.textContent = dot.entry.name;
      label.setAttribute('visibility', 'visible');
      const half = label.getComputedTextLength() / 2 + 6;
      label.setAttribute('x', Math.min(640 - half, Math.max(half, dot.x)));
      label.setAttribute('y', dot.y < 45 ? dot.y + 32 : dot.y - 18);
    };
    const hide = () => label.setAttribute('visibility', 'hidden');
    g.addEventListener('mouseenter', show);
    g.addEventListener('focus', show);
    g.addEventListener('mouseleave', hide);
    g.addEventListener('blur', hide);
    g.addEventListener('click', () => readMemory(dot.entry, g));
    g.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      readMemory(dot.entry, g);
    });
  });

  function place(t) {
    const spot = (dot) => {
      const start = (from && from.get(dot.entry)) || dot;
      return { x: start.x + (dot.x - start.x) * t, y: start.y + (dot.y - start.y) * t };
    };
    marks.forEach(({ dot, g }) => {
      const p = spot(dot);
      g.setAttribute('transform', `translate(${p.x} ${p.y})`);
    });
    drawn.forEach((e) => {
      const a = spot(e.a);
      const b = spot(e.b);
      e.node.setAttribute('x1', a.x); e.node.setAttribute('y1', a.y);
      e.node.setAttribute('x2', b.x); e.node.setAttribute('y2', b.y);
    });
  }

  if (still()) { place(1); return; }
  if (!from) {
    // Switching view: ink the lines in one after another.
    place(1);
    drawn.forEach((e, i) => {
      const length = onCard(e.a, e.b).length;
      e.node.style.strokeDasharray = length;
      e.node.animate([{ strokeDashoffset: length }, { strokeDashoffset: 0 }],
        { duration: 450, delay: i * 250, fill: 'backwards' }).onfinish = () => { e.node.style.strokeDasharray = ''; };
    });
    return;
  }
  place(0);
  const began = performance.now();
  (function step(now) {
    if (mine !== run) return;
    const t = Math.min(1, Math.max(0, (now - began - 300) / 1400));
    place(t * t * (3 - 2 * t));
    if (t < 1) requestAnimationFrame(step);
  })(began);
}

function reset() {
  run++;
  lines.clearLayers();
  $('map').classList.remove('faded');
}

function fly(points, then) {
  const mine = run;
  map.once('moveend', () => { if (mine === run) then(); });
  const bounds = L.latLngBounds(points.map((p) => [p.lat, p.lng]));
  const zoom = Math.min(map.getBoundsZoom(bounds, false, L.point(180, 180)), 18);
  const center = map.unproject(
    map.project(bounds.getNorthWest(), zoom).add(map.project(bounds.getSouthEast(), zoom)).divideBy(2), zoom);
  // Leaflet's flight never finishes if the map is already centered there, so jump instead.
  if (map.latLngToContainerPoint(center).distanceTo(map.getSize().divideBy(2)) < 2) {
    map.setView(center, zoom, { animate: false });
  } else {
    map.flyTo(center, zoom, { duration: 1.6 });
  }
}

// One button per area that has memories, plus Everything.
function scopeButtons() {
  const names = Object.keys(AREA_CENTERS).filter((name) => inArea(name).length);
  card.querySelector('.scope').replaceChildren(...[...names, 'All'].map((name) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.scope = name;
    button.textContent = name === 'All' ? 'Everything' : name;
    button.addEventListener('click', () => { run++; render(name); });
    return button;
  }));
}

// Step 1: draw on the map. Step 2: fade the map. Step 3: lift the shape into the card.
function lift(area) {
  reset();
  const points = area === 'All' ? entries : inArea(area);
  if (!points.length) {
    $('hint').textContent = 'There are no memories to connect here yet.';
    $('hint').hidden = false;
    return;
  }
  // Grow the shape from the open memory if it belongs to this view.
  const start = points.includes(current) && !$('entry').hidden ? current : points[0];
  fly(points, () => {
    const mine = run;
    const edges = tree([start, ...points.filter((p) => p !== start)], onMap);
    // Many lines draw faster, so the whole shape never takes much over four seconds.
    const wait = still() ? 0 : Math.min(400, 4000 / (edges.length || 1));
    edges.forEach((edge, i) => setTimeout(() => {
      if (mine !== run) return;
      const line = L.polyline([[edge.a.lat, edge.a.lng], [edge.b.lat, edge.b.lng]],
        { color: '#2f2a22', weight: 2.5, interactive: false }).addTo(lines);
      const path = line.getElement();
      if (still() || !path) return;
      const length = path.getTotalLength();
      path.style.strokeDasharray = length;
      path.animate([{ strokeDashoffset: length }, { strokeDashoffset: 0 }], 450)
        .onfinish = () => { path.style.strokeDasharray = ''; };
    }, i * wait));
    const drawnBy = edges.length * wait + 600;
    setTimeout(() => { if (mine === run) $('map').classList.add('faded'); }, drawnBy);
    setTimeout(() => {
      if (mine !== run) return;
      scopeButtons();
      card.showModal();
      // Convert each dot's place on screen into the card's drawing coordinates.
      const toCard = sky.getScreenCTM().inverse();
      const box = $('map').getBoundingClientRect();
      const from = new Map(points.map((e) => {
        const p = map.latLngToContainerPoint([e.lat, e.lng]);
        const q = new DOMPoint(box.x + p.x, box.y + p.y).matrixTransform(toCard);
        return [e, { x: q.x, y: q.y }];
      }));
      render(area, from);
    }, drawnBy + (still() ? 0 : 900));
  });
}

card.querySelector('.x').addEventListener('click', () => card.close());
card.addEventListener('close', () => { showFront(); reset(); });

// In the journal, under an open memory.
const journalButton = document.createElement('button');
journalButton.type = 'button';
journalButton.id = 'lift';
journalButton.textContent = 'Lift constellation';
$('close').before(journalButton, ' ');
journalButton.addEventListener('click', () => lift(current.area));

// On the map, available without opening a memory. Uses the selected area button.
const mapButton = document.createElement('button');
mapButton.type = 'button';
mapButton.className = 'lift-map';
mapButton.textContent = 'Lift constellation';
document.querySelector('.map-side').appendChild(mapButton);
mapButton.addEventListener('click', () => {
  const selected = document.querySelector('.areas button[aria-pressed="true"]');
  lift(selected ? selected.dataset.area : 'All');
});

const open = showEntry;
showEntry = (entry) => { current = entry; open(entry); };
$('close').addEventListener('click', reset);
document.querySelectorAll('.areas button').forEach((b) => b.addEventListener('click', reset));
