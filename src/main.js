import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './style.css';
import resourcesData from './data/resources.json';
import { RARITIES, RARITY_ORDER, getRarity } from './data/rarities.js';

const PASSCODE_HASH =
  'de3fc3f8e5fbbb87c03f163f77be51c8fd47355e7b2b8ad0d10b104b0a946234';
const AUTH_STORAGE_KEY = 'dmz_hajin_unlocked_v1';

const MAP_CONFIG = {
  // Interactive Hajin map image from https://codcentral.net/blog/mw4-dmz-map/#map-safe-47
  imageUrl: 'https://codcentral.net/assets/library/mw4/dmz/map/hajin-map-s2-2880.webp',
  fallbackImageUrl: './assets/tactical-grid.svg',
  width: 2880,
  height: 2700,
  minZoom: -3,
  maxZoom: 2,
};

const allCategories = [...new Set(resourcesData.map((item) => item.category))];
const activeCategories = new Set(allCategories);
const activeRarities = new Set(RARITY_ORDER);
let searchQuery = '';

const urlParams = new URLSearchParams(window.location.search);
const isEditModeAvailable = urlParams.get('edit') === 'true';
let isPinPickerEnabled = isEditModeAvailable;
let showProximityZones = true;

const bounds = [
  [0, 0],
  [MAP_CONFIG.height, MAP_CONFIG.width],
];

const map = L.map('map', {
  crs: L.CRS.Simple,
  minZoom: MAP_CONFIG.minZoom,
  maxZoom: MAP_CONFIG.maxZoom,
  zoomSnap: 0.25,
  zoomDelta: 0.5,
  wheelPxPerZoomLevel: 80,
  zoomControl: false,
  attributionControl: false,
  maxBounds: [
    [-200, -200],
    [MAP_CONFIG.height + 200, MAP_CONFIG.width + 200],
  ],
  maxBoundsViscosity: 0.85,
});

L.control.zoom({ position: 'topright' }).addTo(map);
L.imageOverlay(MAP_CONFIG.imageUrl, bounds, {
  errorOverlayUrl: MAP_CONFIG.fallbackImageUrl,
  alt: 'MW4 DMZ Hajin Tactical Map',
}).addTo(map);
map.fitBounds(bounds);

const zoneLayer = L.layerGroup().addTo(map);
const markerLayer = L.layerGroup().addTo(map);
let devPickerMarker = null;
let toastTimer = null;

const mapEl = document.getElementById('map');
const appShellEl = document.getElementById('app');
const authGateEl = document.getElementById('auth-gate');
const authFormEl = document.getElementById('auth-form');
const passcodeInputEl = document.getElementById('passcode-input');
const authErrorEl = document.getElementById('auth-error');
const searchInputEl = document.getElementById('search-input');
const rarityFilterContainer = document.getElementById('rarity-filters');
const categoryFilterContainer = document.getElementById('category-filters');
const resourceListEl = document.getElementById('resource-list');
const markerCountEl = document.getElementById('marker-count');
const toggleAllBtn = document.getElementById('toggle-all-btn');
const toggleSidebarBtn = document.getElementById('toggle-sidebar-btn');
const resetViewBtn = document.getElementById('reset-view-btn');
const toggleZonesBtn = document.getElementById('toggle-zones-btn');
const pinPickerBtn = document.getElementById('pin-picker-btn');
const cursorCoordsEl = document.getElementById('cursor-coords');
const hudToastEl = document.getElementById('hud-toast');
const mobileBackdropEl = document.getElementById('mobile-backdrop');
const mobileOpenPanelBtn = document.getElementById('mobile-open-panel-btn');
const closeMobilePanelBtn = document.getElementById('close-mobile-panel-btn');
const mobileMarkerCountEl = document.getElementById('mobile-marker-count');
const mobileZonesBtn = document.getElementById('mobile-zones-btn');
const mobileRecenterBtn = document.getElementById('mobile-recenter-btn');
const mobileMediaQuery = window.matchMedia('(max-width: 768px)');

function isMobileViewport() {
  return mobileMediaQuery.matches;
}

function setMobilePanelOpen(open) {
  appShellEl.classList.toggle('mobile-panel-open', open);
  mobileBackdropEl.hidden = !open;
}

function syncZonesButtons() {
  toggleZonesBtn.classList.toggle('is-active', showProximityZones);
  toggleZonesBtn.setAttribute('aria-pressed', String(showProximityZones));
  toggleZonesBtn.textContent = showProximityZones ? 'Zones: ON' : 'Zones: OFF';

  mobileZonesBtn.classList.toggle('is-active', showProximityZones);
  mobileZonesBtn.setAttribute('aria-pressed', String(showProximityZones));
  mobileZonesBtn.textContent = showProximityZones ? 'Zones: ON' : 'Zones: OFF';
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function matchesSearch(item) {
  const q = searchQuery.trim().toLowerCase();
  if (!q) {
    return true;
  }
  return (
    item.name.toLowerCase().includes(q) ||
    item.poi.toLowerCase().includes(q)
  );
}

function getFilteredResources() {
  return resourcesData.filter(
    (item) =>
      matchesSearch(item) &&
      activeRarities.has(item.rarity) &&
      activeCategories.has(item.category)
  );
}

function createPinIcon(item, rarity) {
  const tierModifier =
    rarity.id === 'Ultra'
      ? ' pin-wrapper--ultra'
      : rarity.id === 'Legendary'
        ? ' pin-wrapper--legendary'
        : '';

  const hasIcon = Boolean(item.icon);
  const isPortrait =
    item.category === 'Lieutenant Spawns' ||
    item.category === 'Enemy Commander Spawns';
  const headContent = hasIcon
    ? `<img class="pin-img${isPortrait ? ' pin-img--portrait' : ''}" src="${escapeHtml(item.icon)}" alt="" loading="lazy" decoding="async" />`
    : '<span class="pin-core"></span>';

  return L.divIcon({
    className: '',
    html: `
      <div class="pin-wrapper${tierModifier}${hasIcon ? ' pin-wrapper--has-icon' : ''}${isPortrait ? ' pin-wrapper--portrait' : ''}" style="--pin-color: ${rarity.color}">
        <div class="pin-head">
          ${headContent}
        </div>
        <div class="pin-tail"></div>
      </div>
    `,
    iconSize: hasIcon ? [32, 38] : [26, 32],
    iconAnchor: hasIcon ? [16, 38] : [13, 32],
    popupAnchor: hasIcon ? [0, -36] : [0, -32],
  });
}

function updateToggleAllButton() {
  const allSelected =
    activeRarities.size === RARITY_ORDER.length &&
    activeCategories.size === allCategories.length;
  toggleAllBtn.textContent = allSelected ? 'Clear All' : 'Show All';
  toggleAllBtn.setAttribute(
    'aria-label',
    allSelected ? 'Clear all filters' : 'Show all filters'
  );
}

function renderRarityFilters() {
  rarityFilterContainer.innerHTML = '';

  const countsByRarity = new Map(RARITY_ORDER.map((tier) => [tier, 0]));
  resourcesData.forEach((item) => {
    if (matchesSearch(item) && activeCategories.has(item.category)) {
      countsByRarity.set(item.rarity, (countsByRarity.get(item.rarity) ?? 0) + 1);
    }
  });

  RARITY_ORDER.forEach((tier) => {
    const rarity = RARITIES[tier];
    const isActive = activeRarities.has(tier);
    const count = countsByRarity.get(tier) ?? 0;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `rarity-toggle${isActive ? '' : ' is-inactive'}`;
    btn.style.setProperty('--tier-color', rarity.color);
    btn.setAttribute('aria-pressed', String(isActive));
    btn.innerHTML = `
      <span class="rarity-toggle-left">
        <span class="chip-swatch" style="background: ${rarity.color}"></span>
        <span>${rarity.label}</span>
      </span>
      <span class="rarity-count">${count}</span>
    `;

    btn.addEventListener('click', () => {
      if (activeRarities.has(tier)) {
        activeRarities.delete(tier);
      } else {
        activeRarities.add(tier);
      }
      renderDashboard();
    });

    rarityFilterContainer.appendChild(btn);
  });
}

function renderCategoryFilters() {
  categoryFilterContainer.innerHTML = '';

  const countsByCategory = new Map(allCategories.map((category) => [category, 0]));
  resourcesData.forEach((item) => {
    if (matchesSearch(item) && activeRarities.has(item.rarity)) {
      countsByCategory.set(
        item.category,
        (countsByCategory.get(item.category) ?? 0) + 1
      );
    }
  });

  allCategories.forEach((category) => {
    const isChecked = activeCategories.has(category);
    const count = countsByCategory.get(category) ?? 0;

    const label = document.createElement('label');
    label.className = 'category-checkbox-row';

    const left = document.createElement('span');
    left.className = 'category-checkbox-left';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = isChecked;
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) {
        activeCategories.add(category);
      } else {
        activeCategories.delete(category);
      }
      renderDashboard();
    });

    const text = document.createElement('span');
    text.textContent = category;

    const countEl = document.createElement('span');
    countEl.className = 'category-count';
    countEl.textContent = String(count);

    left.appendChild(checkbox);
    left.appendChild(text);
    label.appendChild(left);
    label.appendChild(countEl);
    categoryFilterContainer.appendChild(label);
  });
}

function getZoneStyle(item, rarity, highlighted = false) {
  const isHighTier = rarity.id === 'Legendary' || rarity.id === 'Ultra';
  const dashArray =
    item.zoneType === 'patrol'
      ? '8 6'
      : item.zoneType === 'poi'
        ? '4 4'
        : null;

  return {
    color: rarity.color,
    fillColor: rarity.color,
    weight: highlighted ? 2.5 : isHighTier ? 1.8 : 1.4,
    opacity: highlighted ? 0.92 : isHighTier ? 0.58 : 0.42,
    fillOpacity: highlighted ? 0.24 : isHighTier ? 0.12 : 0.09,
    dashArray,
    interactive: false,
  };
}

function getZoneLabel(zoneType) {
  if (zoneType === 'patrol') return 'Commander Patrol Zone';
  if (zoneType === 'exact') return 'Exact Building / Room Radius';
  return 'POI Search Boundary';
}

function renderMarkersAndList() {
  zoneLayer.clearLayers();
  markerLayer.clearLayers();
  resourceListEl.innerHTML = '';

  const filtered = getFilteredResources();
  markerCountEl.textContent = String(filtered.length);
  mobileMarkerCountEl.textContent = String(filtered.length);

  if (filtered.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty-state';
    empty.textContent = 'No matching Hajin resource pins.';
    resourceListEl.appendChild(empty);
    return;
  }

  filtered.forEach((item) => {
    const rarity = getRarity(item.rarity);
    const radius = Number(item.radius) || 120;
    const zoneCircle = L.circle(item.coords, {
      radius,
      ...getZoneStyle(item, rarity, false),
    });

    if (showProximityZones) {
      zoneCircle.addTo(zoneLayer);
    }

    const marker = L.marker(item.coords, {
      icon: createPinIcon(item, rarity),
    });

    const popupIconHtml = item.icon
      ? `<div class="popup-icon-frame" style="--pill-color: ${rarity.color}"><img class="popup-icon" src="${escapeHtml(item.icon)}" alt="${escapeHtml(item.name)}" /></div>`
      : '';

    const sourceHtml = item.source
      ? `<div class="popup-source">${escapeHtml(getZoneLabel(item.zoneType))} &middot; ${escapeHtml(item.source)}</div>`
      : '';

    marker.bindPopup(`
      <div class="popup-card">
        <div class="popup-header">
          <span class="popup-category">${escapeHtml(item.category)}</span>
          <span class="rarity-pill" style="--pill-color: ${rarity.color}">${escapeHtml(rarity.label)}</span>
        </div>
        <div class="popup-title-row">
          ${popupIconHtml}
          <div class="popup-title-meta">
            <h3 class="popup-title">${escapeHtml(item.name)}</h3>
            <div class="popup-poi">${escapeHtml(item.poi)}</div>
          </div>
        </div>
        <p class="popup-notes">${escapeHtml(item.notes)}</p>
        ${sourceHtml}
      </div>
    `);

    marker.on('mouseover', () => {
      if (showProximityZones) {
        zoneCircle.setStyle(getZoneStyle(item, rarity, true));
      }
    });

    marker.on('mouseout', () => {
      if (showProximityZones && !marker.isPopupOpen()) {
        zoneCircle.setStyle(getZoneStyle(item, rarity, false));
      }
    });

    marker.on('popupopen', () => {
      if (showProximityZones) {
        zoneCircle.setStyle(getZoneStyle(item, rarity, true));
      }
    });

    marker.on('popupclose', () => {
      if (showProximityZones) {
        zoneCircle.setStyle(getZoneStyle(item, rarity, false));
      }
    });

    marker.addTo(markerLayer);

    const listIconHtml = item.icon
      ? `<img class="resource-thumb" src="${escapeHtml(item.icon)}" alt="" loading="lazy" decoding="async" />`
      : '';

    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'resource-item';
    btn.style.setProperty('--item-color', rarity.color);
    btn.innerHTML = `
      <div class="resource-item-row">
        ${listIconHtml}
        <div class="resource-item-body">
          <div class="resource-item-top">
            <span class="resource-name">${escapeHtml(item.name)}</span>
            <span class="rarity-pill" style="--pill-color: ${rarity.color}">${escapeHtml(rarity.label)}</span>
          </div>
          <div class="resource-meta">${escapeHtml(item.poi)} &middot; ${escapeHtml(item.category)}</div>
        </div>
      </div>
    `;

    btn.addEventListener('click', () => {
      if (isMobileViewport()) {
        setMobilePanelOpen(false);
      }
      map.flyTo(item.coords, Math.max(map.getZoom(), isMobileViewport() ? -0.5 : 0), {
        duration: 0.45,
      });
      marker.openPopup();
    });

    li.appendChild(btn);
    resourceListEl.appendChild(li);
  });
}

function renderDashboard() {
  updateToggleAllButton();
  renderRarityFilters();
  renderCategoryFilters();
  renderMarkersAndList();
}

function showToast(message) {
  hudToastEl.textContent = message;
  hudToastEl.hidden = false;
  if (toastTimer) {
    clearTimeout(toastTimer);
  }
  toastTimer = setTimeout(() => {
    hudToastEl.hidden = true;
  }, 3200);
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}

function syncPinPickerUi() {
  pinPickerBtn.hidden = !isEditModeAvailable;
  pinPickerBtn.classList.toggle('is-active', isPinPickerEnabled);
  pinPickerBtn.setAttribute('aria-pressed', String(isPinPickerEnabled));
  pinPickerBtn.textContent = isPinPickerEnabled
    ? 'Dev: Pin Picker ON'
    : 'Dev: Pin Picker OFF';
  mapEl.classList.toggle('pin-picker-active', isPinPickerEnabled);
}

searchInputEl.addEventListener('input', (event) => {
  searchQuery = event.target.value;
  renderDashboard();
});

toggleAllBtn.addEventListener('click', () => {
  const allSelected =
    activeRarities.size === RARITY_ORDER.length &&
    activeCategories.size === allCategories.length;

  if (allSelected) {
    activeRarities.clear();
    activeCategories.clear();
  } else {
    RARITY_ORDER.forEach((tier) => activeRarities.add(tier));
    allCategories.forEach((category) => activeCategories.add(category));
  }

  renderDashboard();
});

toggleSidebarBtn.addEventListener('click', () => {
  const collapsed = appShellEl.classList.toggle('sidebar-collapsed');
  toggleSidebarBtn.setAttribute('aria-expanded', String(!collapsed));
  toggleSidebarBtn.textContent = collapsed ? 'Show Panel' : 'Hide Panel';
  setTimeout(() => map.invalidateSize(), 220);
});

resetViewBtn.addEventListener('click', () => {
  map.fitBounds(bounds);
});

mobileRecenterBtn.addEventListener('click', () => {
  map.fitBounds(bounds);
});

function handleToggleZones() {
  showProximityZones = !showProximityZones;
  syncZonesButtons();
  renderMarkersAndList();
}

toggleZonesBtn.addEventListener('click', handleToggleZones);
mobileZonesBtn.addEventListener('click', handleToggleZones);

mobileOpenPanelBtn.addEventListener('click', () => {
  setMobilePanelOpen(true);
});

closeMobilePanelBtn.addEventListener('click', () => {
  setMobilePanelOpen(false);
});

mobileBackdropEl.addEventListener('click', () => {
  setMobilePanelOpen(false);
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && appShellEl.classList.contains('mobile-panel-open')) {
    setMobilePanelOpen(false);
  }
});

mobileMediaQuery.addEventListener('change', () => {
  setMobilePanelOpen(false);
  setTimeout(() => {
    map.invalidateSize();
    map.fitBounds(bounds);
  }, 150);
});

pinPickerBtn.addEventListener('click', () => {
  isPinPickerEnabled = !isPinPickerEnabled;
  syncPinPickerUi();
  showToast(
    isPinPickerEnabled
      ? 'Pin Picker ON — click anywhere on the map to copy [y, x] JSON.'
      : 'Pin Picker OFF.'
  );
});

map.on('mousemove', (event) => {
  const y = Math.max(0, Math.min(MAP_CONFIG.height, event.latlng.lat));
  const x = Math.max(0, Math.min(MAP_CONFIG.width, event.latlng.lng));
  cursorCoordsEl.textContent = `[${y.toFixed(1)}, ${x.toFixed(1)}]`;
});

map.on('click', async (event) => {
  if (!isPinPickerEnabled) {
    return;
  }

  const y = Number(event.latlng.lat.toFixed(1));
  const x = Number(event.latlng.lng.toFixed(1));

  if (devPickerMarker) {
    map.removeLayer(devPickerMarker);
  }
  devPickerMarker = L.marker([y, x], {
    interactive: false,
    icon: L.divIcon({
      className: '',
      html: '<div class="dev-picker-pin"></div>',
      iconSize: [18, 18],
      iconAnchor: [9, 9],
    }),
  }).addTo(map);

  const snippet = JSON.stringify(
    {
      id: `hajin-pin-${Math.round(y)}-${Math.round(x)}`,
      name: 'New Resource',
      category: 'Crafting Resources',
      rarity: 'Common',
      poi: 'Hajin POI',
      notes: '',
      coords: [y, x],
    },
    null,
    2
  );

  try {
    await copyTextToClipboard(snippet);
    showToast(`Copied JSON for coords [${y}, ${x}] to clipboard.`);
  } catch {
    showToast(`Picked coords [${y}, ${x}] (clipboard permission blocked).`);
  }
});

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function unlockDashboard() {
  authGateEl.hidden = true;
  appShellEl.classList.remove('is-locked');
  setTimeout(() => {
    map.invalidateSize();
    map.fitBounds(bounds);
  }, 50);
}

function initPasscodeGate() {
  try {
    if (sessionStorage.getItem(AUTH_STORAGE_KEY) === PASSCODE_HASH) {
      unlockDashboard();
      return;
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }

  authFormEl.addEventListener('submit', async (event) => {
    event.preventDefault();
    const entered = passcodeInputEl.value.trim();
    const hashed = await sha256Hex(entered);

    if (hashed === PASSCODE_HASH) {
      authErrorEl.hidden = true;
      try {
        sessionStorage.setItem(AUTH_STORAGE_KEY, PASSCODE_HASH);
      } catch {
        // Ignore storage access errors
      }
      unlockDashboard();
      return;
    }

    authErrorEl.textContent = 'Invalid passcode. Access denied.';
    authErrorEl.hidden = false;
    passcodeInputEl.value = '';
    passcodeInputEl.focus();
  });
}

syncZonesButtons();
syncPinPickerUi();
renderDashboard();
initPasscodeGate();
