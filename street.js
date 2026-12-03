// Street View inside the side card: walk down the street and the card changes to the memory you pass.
// Uses the Maps JavaScript API. One panorama is created and reused, so a whole visit is one load.
let googleReady = null;
let panorama = null;
let service = null;
let origin = null; // The memory whose card was opened.
let shown = null; // The memory currently written in the card.
let wanted = null; // The date the viewer chose; walking stays as close to it as it can.

function streetNote(message) {
  $('streetnote').textContent = message;
  $('streetnote').hidden = !message;
}

// Google calls this if the key is rejected (wrong restriction, API not enabled, billing).
window.gm_authFailure = () => {
  streetNote('Google rejected the key. Check that the Maps JavaScript API is enabled and allowed for this key.');
};

function loadGoogle() {
  if (googleReady) return googleReady;
  googleReady = new Promise((resolve, reject) => {
    window.__googleReady = () => resolve(google.maps.importLibrary('streetView'));
    const script = document.createElement('script');
    script.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(GOOGLE_MAPS_KEY) +
      '&loading=async&v=weekly&callback=__googleReady';
    script.onerror = () => reject(new Error('Could not load Google Maps.'));
    document.head.appendChild(script);
  });
  googleReady.catch(() => { googleReady = null; });
  return googleReady;
}

const toDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !isNaN(date) ? date : null;
};
const monthYear = (date) => date.toLocaleDateString('en', { year: 'numeric', month: 'short' });
// Honolulu is stored east of Japan on the map (see app.js), so match that here.
const streetPoint = (lat, lng) => L.latLng(lat, lng < -30 ? lng + 360 : lng);

function lookUp(id) {
  return new Promise((resolve) => {
    service.getPanorama({ pano: id }, (data, status) => resolve(status === 'OK' ? data : null));
  });
}

// ---------- Years ----------
async function refreshYears() {
  const id = panorama.getPano();
  const data = await lookUp(id);
  if (!data || panorama.getPano() !== id) return;

  const now = toDate(data.imageDate);
  if (!wanted && now) wanted = now;
  // "time" lists every capture of this spot; keep only ones with a usable date.
  const list = (data.time || [])
    .map((t) => ({ pano: t.pano, date: toDate(t.Date || t.date) }))
    .filter((t) => t.pano && t.date)
    .sort((a, b) => a.date - b.date);

  // After walking, Street View may hop to newer imagery; step back to the chosen year.
  if (wanted && list.length) {
    const best = list.reduce((a, b) => (Math.abs(b.date - wanted) < Math.abs(a.date - wanted) ? b : a));
    if (best.pano !== id) { panorama.setPano(best.pano); return; }
  }

  const pick = $('yearpick');
  pick.textContent = '';
  list.forEach((t) => {
    const option = document.createElement('option');
    option.value = t.pano;
    option.dataset.time = String(t.date.getTime());
    option.textContent = monthYear(t.date);
    option.selected = t.pano === id;
    pick.appendChild(option);
  });
  pick.hidden = list.length < 2;
  $('years').querySelector('label').hidden = list.length < 2;
  $('yearnow').textContent = list.length < 2 && now ? monthYear(now) : '';
}

$('yearpick').addEventListener('change', (event) => {
  const option = event.target.selectedOptions[0];
  if (!option) return;
  wanted = new Date(Number(option.dataset.time));
  panorama.setPano(option.value);
});

// ---------- The card follows the street ----------
function showWalked(entry) {
  if (shown === entry) return;
  shown = entry;
  fillCard(entry); // Defined in app.js.
}

function onMove() {
  const position = panorama.getPosition();
  if (!position) return;
  const point = streetPoint(position.lat(), position.lng());

  let nearest = null;
  let best = Infinity;
  entries.forEach((entry) => {
    const distance = point.distanceTo([entry.lat, entry.lng]);
    if (distance < best) { best = distance; nearest = entry; }
  });
  const reach = nearest ? nearest.radius + 35 : 0; // Metres from the spot.
  if (nearest && best <= reach) showWalked(nearest);
  else if (shown !== origin && best > reach + 20) showWalked(origin); // Walked away: back to the memory you opened.
}

// ---------- Opening and closing ----------
async function openStreet(entry) {
  if (!entry || !entry.pano) return;
  origin = entry;
  shown = entry;
  wanted = null;
  streetNote('');
  $('streetbox').hidden = false;
  $('street').textContent = 'Step back out';

  let library;
  try { library = await loadGoogle(); } catch (error) { streetNote(error.message); return; }
  if (!panorama) {
    service = new library.StreetViewService();
    panorama = new library.StreetViewPanorama($('pano'), {
      pano: entry.pano,
      addressControl: false,
      fullscreenControl: false,
      motionTracking: false,
      motionTrackingControl: false,
      showRoadLabels: false,
      enableCloseButton: false,
    });
    panorama.addListener('position_changed', onMove);
    panorama.addListener('pano_changed', refreshYears);
  } else {
    google.maps.event.trigger(panorama, 'resize');
    panorama.setPano(entry.pano);
  }
  refreshYears();
}

// Hides the Street View. Called whenever another memory is opened, too.
function collapseStreet() {
  $('streetbox').hidden = true;
  $('street').textContent = 'Step into the street';
  streetNote('');
  origin = null;
  shown = null;
}

function toggleStreet(entry) {
  if ($('streetbox').hidden) {
    openStreet(entry);
  } else {
    if (origin && shown !== origin) fillCard(origin);
    collapseStreet();
  }
}
