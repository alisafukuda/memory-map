// Where each button goes if that area has no entries yet.
const AREA_CENTERS = {
  Tokyo: [35.6812, 139.7671],
  Kamakura: [35.3192, 139.5467],
  Honolulu: [21.3069, 202.1417],
};

const STYLES = {
  open: { color: '#a8481f', fillOpacity: 0.22, weight: 3 },
  gone: { color: '#2d5a7b', fillOpacity: 0.28, weight: 3, dashArray: '9 6' },
  unstated: { color: '#6a604e', fillOpacity: 0.22, weight: 3 },
};
const LABELS = { open: 'Still there', gone: 'No longer there', unstated: '' };

const $ = (id) => document.getElementById(id);
const map = L.map('map').setView(AREA_CENTERS.Tokyo, 12);

L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
}).addTo(map);

let entries = [];
const circles = [];

// Keeps circles visible when zoomed far out.
function resizeCircles() {
  circles.forEach(({ circle, entry }) => {
    const metersPerPixel = 156543.03 * Math.cos(entry.lat * Math.PI / 180) / 2 ** map.getZoom();
    circle.setRadius(Math.max(entry.radius, 12 * metersPerPixel));
  });
}

// Writes a memory into the side card (also used while walking past other memories).
function fillCard(entry) {
  $('status').textContent = LABELS[entry.status];
  $('status').className = entry.status;
  $('name').textContent = entry.name;
  $('description').textContent = entry.description;
  const photo = $('photo');
  photo.hidden = !entry.photo;
  if (entry.photo) {
    photo.alt = 'Photo for ' + entry.name;
    photo.src = 'photos/' + encodeURIComponent(entry.photo);
  } else {
    photo.removeAttribute('src');
  }
}

function showEntry(entry) {
  $('hint').hidden = true;
  $('entry').hidden = false;
  fillCard(entry);
  // Street View loads only when asked, so nothing is requested until then.
  currentEntry = entry;
  collapseStreet(); // Defined in street.js.
  $('street').hidden = !(entry.pano && GOOGLE_MAPS_KEY);
  document.querySelector('.journal').scrollTop = 0;
  $('name').focus({ preventScroll: true });
}

let currentEntry = null;
$('street').addEventListener('click', () => toggleStreet(currentEntry)); // Defined in street.js.

$('close').addEventListener('click', () => {
  $('entry').hidden = true;
  $('hint').hidden = false;
});
$('photo').addEventListener('error', () => { $('photo').hidden = true; });

function goTo(area) {
  const wanted = entries.filter((e) => area === 'All' || e.area.toLowerCase() === area.toLowerCase());
  if (wanted.length) {
    map.fitBounds(wanted.map((e) => [e.lat, e.lng]), { padding: [80, 80], maxZoom: 15 });
  } else if (AREA_CENTERS[area]) {
    map.setView(AREA_CENTERS[area], 13);
  }
  document.querySelectorAll('.areas button').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.area === area));
  });
}

document.querySelectorAll('.areas button').forEach((button) => {
  button.addEventListener('click', () => goTo(button.dataset.area));
});
map.on('zoomend', resizeCircles);

// Helper for finding coordinates: add ?find to the end of the page address.
if (new URLSearchParams(location.search).has('find')) {
  $('hint').textContent = 'Click the map to get the Location line for a memory.';
  map.on('click', (event) => {
    const point = event.latlng.wrap();
    L.popup()
      .setLatLng(event.latlng)
      .setContent('Location: ' + point.lat.toFixed(5) + ', ' + point.lng.toFixed(5))
      .openOn(map);
  });
}

function showNotice(message) {
  $('notice').textContent = message;
  $('notice').hidden = false;
}

fetch('memories.txt', { cache: 'no-store' })
  .then((response) => {
    if (!response.ok) throw new Error(response.status);
    return response.text();
  })
  .then((text) => {
    const result = parseMemories(text);
    entries = result.entries;
    // Place Honolulu east of Japan, so views and lines cross the Pacific.
    entries.forEach((e) => { if (e.lng < -30) e.lng += 360; });
    if (result.problems.length) showNotice('Check memories.txt:\n' + result.problems.join('\n'));

    const finding = new URLSearchParams(location.search).has('find');
    entries.forEach((entry) => {
      const circle = L.circle([entry.lat, entry.lng], {
        ...STYLES[entry.status],
        radius: entry.radius,
        interactive: !finding,
      }).addTo(map);
      circles.push({ circle, entry });
      if (finding) return;
      circle.on('click', () => showEntry(entry));

      // Lets keyboard users open a circle too.
      const element = circle.getElement();
      element.setAttribute('tabindex', '0');
      element.setAttribute('role', 'button');
      element.setAttribute('aria-label', entry.name);
      element.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          showEntry(entry);
        }
      });
    });
    // Start over the Pacific for the title page; the location finder starts in Tokyo.
    if (finding) goTo('Tokyo');
    else map.setView([28, 175], 3, { animate: false });
    resizeCircles();
    document.dispatchEvent(new Event('memories'));
  })
  .catch(() => showNotice('Could not load memories.txt. Open this page through a local server, not by double-clicking the file.'));
