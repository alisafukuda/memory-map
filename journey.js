// Title page and descent, names that appear as you zoom, and place labels instead of tabs.
const finding = new URLSearchParams(location.search).has('find');

const tools = document.createElement('div');
tools.className = 'tools';
document.querySelector('.map-side').appendChild(tools);
function toolButton(label, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', onClick);
  tools.appendChild(button);
  return button;
}
const areaNames = () => Object.keys(AREA_CENTERS).filter((name) => inArea(name).length);

// ---------- Names appear when you are close; overlapping ones wait for more room ----------
const NAME_ZOOM = 12; // Same point where the area labels disappear.
let labels = [];
const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

function placeNames() {
  const close = map.getZoom() >= NAME_ZOOM;
  const frame = map.getContainer().getBoundingClientRect();
  const taken = [...circles.map(({ circle }) => circle.getElement()),
    ...document.querySelectorAll('.tools button, .legend, .leaflet-control-zoom')]
    .map((node) => node.getBoundingClientRect());
  labels.forEach(({ tip, circle }) => {
    circle.unbindTooltip();
    if (!close || !tip.text) return;
    if (!map.getBounds().contains(circle.getLatLng())) return;
    // Start each label just outside its own circle.
    const r = circle.getElement().getBoundingClientRect().width / 2;
    for (const [direction, offset] of [['top', [0, -r]], ['bottom', [0, r]], ['right', [r, 0]], ['left', [-r, 0]]]) {
      const text = document.createElement('span');
      text.textContent = tip.text;
      circle.bindTooltip(text, { permanent: true, direction, offset, interactive: true, className: 'memory-name' });
      const node = circle.getTooltip().getElement();
      const box = node.getBoundingClientRect();
      const inside = box.left >= frame.left && box.right <= frame.right && box.top >= frame.top && box.bottom <= frame.bottom;
      if (inside && !taken.some((other) => overlaps(box, other))) { taken.push(box); return; }
      circle.unbindTooltip();
    }
  });
}

// ---------- Place names on the map replace the tabs when you are far away ----------
const places = L.layerGroup().addTo(map);

function flyToArea(name) {
  reset();
  fly(inArea(name), () => {});
}

function placeAreas() {
  places.clearLayers();
  const zoom = map.getZoom();
  if (zoom >= 12) return;
  const names = areaNames();
  // Far out, Tokyo and Kamakura sit on top of each other, so they share one label.
  const japan = names.filter((n) => n !== 'Honolulu');
  const groups = zoom < 8 && japan.length > 1 ? [japan, ...names.filter((n) => n === 'Honolulu').map((n) => [n])] : names.map((n) => [n]);
  groups.forEach((group) => {
    const points = group.flatMap(inArea);
    const bounds = L.latLngBounds(points.map((e) => [e.lat, e.lng]));
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = group.join(' · ');
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      reset();
      fly(points, () => {});
    });
    L.marker(bounds.getCenter(), {
      icon: L.divIcon({ html: button, className: 'place', iconSize: [0, 0] }), keyboard: false,
    }).addTo(places);
  });
}

// The constellation button reads the (hidden) selected tab, so keep it matched to what is on screen.
function followView() {
  const center = map.getCenter();
  let area = 'All';
  if (map.getZoom() >= 9) {
    area = areaNames().sort((a, b) =>
      map.distance(center, inArea(a)[0]) - map.distance(center, inArea(b)[0]))[0] || 'All';
  }
  document.querySelectorAll('.areas button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.area === area)));
}

tools.append(document.querySelector('.random'), document.querySelector('.lift-map'));
toolButton('All places', () => { reset(); fly(entries, () => {}); });

// ---------- Title page, then the descent ----------
function begin() {
  labels = circles.map(({ circle, entry }) => ({ circle, tip: { text: entry.name } }));
  circles.forEach(({ circle, entry }) => circle.on('tooltipopen', (event) => {
    event.tooltip.getElement().onclick = () => showEntry(entry);
  }));
  map.on('moveend', () => {
    if (!finding) placeNames();
    placeAreas();
    followView();
  });
  if (finding) return;

  const intro = document.createElement('div');
  intro.className = 'intro';
  intro.innerHTML = '<h1>Map of Memories</h1><button type="button">Enter</button>' +
    '<button type="button" class="skip">Skip intro</button>';
  document.body.classList.add('arriving');
  document.body.appendChild(intro);
  map.invalidateSize();
  map.setView([28, 175], 3, { animate: false });

  const enter = (skip) => {
    intro.classList.add('leaving');
    setTimeout(() => intro.remove(), 900);
    const points = inArea('Tokyo').length ? inArea('Tokyo') : entries;
    const bounds = L.latLngBounds(points.map((e) => [e.lat, e.lng]));
    const arrive = () => {
      document.body.classList.remove('arriving');
      map.invalidateSize();
      const zoom = Math.min(map.getBoundsZoom(bounds, false, L.point(100, 100)), 18);
      map.setView(bounds.getCenter(), zoom, { animate: false });
      placeNames();
    };
    if (skip || matchMedia('(prefers-reduced-motion: reduce)').matches) { arrive(); return; }
    map.once('moveend', arrive);
    map.flyTo(bounds.getCenter(), Math.min(map.getBoundsZoom(bounds, false, L.point(100, 100)), 18), { duration: 5.5 });
  };
  intro.querySelector('button').addEventListener('click', () => enter(false));
  intro.querySelector('.skip').addEventListener('click', () => enter(true));
}
document.addEventListener('memories', begin, { once: true });
