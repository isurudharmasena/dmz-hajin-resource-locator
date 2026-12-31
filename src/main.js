import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './style.css';
import resourcesData from './data/resources.json';
import { RARITIES, RARITY_ORDER, getRarity } from './data/rarities.js';
import {
  APP_VERSION,
  RELEASES,
  VERSION_STORAGE_KEY,
} from './data/changelog.js';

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

const RESOURCE_CATEGORIES = new Set([
  'Crafting Resources',
  'Printer Ingredients',
  'Key Rooms',
]);

const NO_ZONE_CATEGORIES = new Set([
  'Key Rooms',
  'Squad Spawns',
  'Final Exfils',
  'Lost Supply Drops',
  'Irradiated Containers',
  'Chemical Lockers',
]);

const TACTICAL_CATEGORY_COLORS = {
  Safes: '#F59E0B',
  'Irradiated Containers': '#84CC16',
  'Chemical Lockers': '#14B8A6',
  'Weapon Manuals': '#EAB308',
  'Lost Supply Drops': '#FF8A1F',
  'Lieutenant Spawns': '#E0473F',
  'Enemy Commander Spawns': '#EF4444',
  'Squad Spawns': '#22C55E',
  'Final Exfils': '#38BDF8',
};

const SPAWN_TYPES = {
  fixed: {
    id: 'fixed',
    label: 'Fixed Spawn',
    badge: 'Fixed Spawn',
    color: '#10B981',
  },
  randomized: {
    id: 'randomized',
    label: 'Random Spawn',
    badge: 'Random Spawn',
    color: '#F59E0B',
  },
};

const SPAWN_TYPE_ORDER = ['fixed', 'randomized'];

const CATEGORY_GROUPS = [
  {
    label: 'Resources, Ingredients & Keys',
    categories: ['Crafting Resources', 'Printer Ingredients', 'Key Rooms'],
  },
  {
    label: 'Loot & Caches',
    categories: [
      'Safes',
      'Lost Supply Drops',
      'Irradiated Containers',
      'Chemical Lockers',
      'Weapon Manuals',
    ],
  },
  {
    label: 'Bosses & Targets',
    categories: ['Lieutenant Spawns', 'Enemy Commander Spawns'],
  },
  {
    label: 'Extraction & Infil',
    categories: ['Squad Spawns', 'Final Exfils'],
  },
];

const allCategories = [...new Set(resourcesData.map((item) => item.category))];

const activeCategories = new Set(['Crafting Resources']);
const activeRarities = new Set(RARITY_ORDER);
const activeSpawnTypes = new Set(SPAWN_TYPE_ORDER);
let searchQuery = '';

function isResourceItem(item) {
  return RESOURCE_CATEGORIES.has(item.category);
}

function getItemAccentColor(item) {
  if (isResourceItem(item)) {
    return getRarity(item.rarity).color;
  }
  return TACTICAL_CATEGORY_COLORS[item.category] ?? '#38BDF8';
}

function getItemBadgeMeta(item) {
  if (isResourceItem(item)) {
    const rarity = getRarity(item.rarity);
    return { label: rarity.label, color: rarity.color };
  }
  const spawn = SPAWN_TYPES[item.spawnType] ?? SPAWN_TYPES.randomized;
  return { label: spawn.badge, color: spawn.color };
}

function getCategorySpawnStatus(category) {
  const types = new Set(
    resourcesData
      .filter((item) => item.category === category && item.spawnType)
      .map((item) => item.spawnType)
  );
  if (types.size === 1) {
    return types.has('fixed')
      ? { label: 'Fixed Spawn', cls: 'infil-tag--fixed' }
      : { label: 'Random Spawn', cls: 'infil-tag--randomized' };
  }
  return { label: 'Mixed Spawn', cls: 'infil-tag--mixed' };
}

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
const spawnTypeFilterContainer = document.getElementById('spawn-type-filters');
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
const openChangelogBtn = document.getElementById('open-changelog-btn');
const versionPillTextEl = document.getElementById('version-pill-text');
const versionNewDotEl = document.getElementById('version-new-dot');
const changelogModalEl = document.getElementById('changelog-modal');
const changelogEyebrowEl = document.getElementById('changelog-eyebrow');
const changelogBodyEl = document.getElementById('changelog-body');
const closeChangelogBtn = document.getElementById('close-changelog-btn');
const ackChangelogBtn = document.getElementById('ack-changelog-btn');
const openHelpBtn = document.getElementById('open-help-btn');
const helpModalEl = document.getElementById('help-modal');
const closeHelpBtn = document.getElementById('close-help-btn');
const closeHelpDoneBtn = document.getElementById('close-help-done-btn');
const helpOpenChangelogBtn = document.getElementById('help-open-changelog-btn');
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
  return resourcesData.filter((item) => {
    if (!matchesSearch(item) || !activeCategories.has(item.category)) {
      return false;
    }
    if (isResourceItem(item)) {
      return activeRarities.has(item.rarity);
    }
    return activeSpawnTypes.has(item.spawnType);
  });
}

function createPinIcon(item, accentColor) {
  const tierModifier = isResourceItem(item)
    ? item.rarity === 'Ultra'
      ? ' pin-wrapper--ultra'
      : item.rarity === 'Legendary'
        ? ' pin-wrapper--legendary'
        : ''
    : item.category === 'Enemy Commander Spawns'
      ? ' pin-wrapper--ultra'
      : item.category === 'Lieutenant Spawns'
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
      <div class="pin-wrapper${tierModifier}${hasIcon ? ' pin-wrapper--has-icon' : ''}${isPortrait ? ' pin-wrapper--portrait' : ''}" style="--pin-color: ${accentColor}">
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
    activeSpawnTypes.size === SPAWN_TYPE_ORDER.length &&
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
    if (
      isResourceItem(item) &&
      matchesSearch(item) &&
      activeCategories.has(item.category)
    ) {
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

function renderSpawnTypeFilters() {
  spawnTypeFilterContainer.innerHTML = '';

  const countsBySpawn = new Map(SPAWN_TYPE_ORDER.map((t) => [t, 0]));
  resourcesData.forEach((item) => {
    if (
      !isResourceItem(item) &&
      matchesSearch(item) &&
      activeCategories.has(item.category)
    ) {
      countsBySpawn.set(
        item.spawnType,
        (countsBySpawn.get(item.spawnType) ?? 0) + 1
      );
    }
  });

  SPAWN_TYPE_ORDER.forEach((typeId) => {
    const meta = SPAWN_TYPES[typeId];
    const isActive = activeSpawnTypes.has(typeId);
    const count = countsBySpawn.get(typeId) ?? 0;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `rarity-toggle${isActive ? '' : ' is-inactive'}`;
    btn.style.setProperty('--tier-color', meta.color);
    btn.setAttribute('aria-pressed', String(isActive));
    btn.innerHTML = `
      <span class="rarity-toggle-left">
        <span class="chip-swatch" style="background: ${meta.color}"></span>
        <span>${meta.label}</span>
      </span>
      <span class="rarity-count">${count}</span>
    `;

    btn.addEventListener('click', () => {
      if (activeSpawnTypes.has(typeId)) {
        activeSpawnTypes.delete(typeId);
      } else {
        activeSpawnTypes.add(typeId);
      }
      renderDashboard();
    });

    spawnTypeFilterContainer.appendChild(btn);
  });
}

function renderCategoryFilters() {
  categoryFilterContainer.innerHTML = '';

  const countsByCategory = new Map(allCategories.map((category) => [category, 0]));
  resourcesData.forEach((item) => {
    if (!matchesSearch(item)) {
      return;
    }
    const subMatch = isResourceItem(item)
      ? activeRarities.has(item.rarity)
      : activeSpawnTypes.has(item.spawnType);
    if (subMatch) {
      countsByCategory.set(
        item.category,
        (countsByCategory.get(item.category) ?? 0) + 1
      );
    }
  });

  const groupedCats = new Set();
  const groupsToRender = CATEGORY_GROUPS.map((group) => ({
    label: group.label,
    categories: group.categories.filter((cat) => {
      if (allCategories.includes(cat)) {
        groupedCats.add(cat);
        return true;
      }
      return false;
    }),
  })).filter((group) => group.categories.length > 0);

  const ungrouped = allCategories.filter((cat) => !groupedCats.has(cat));
  if (ungrouped.length > 0) {
    groupsToRender.push({ label: 'Other', categories: ungrouped });
  }

  groupsToRender.forEach((group) => {
    const heading = document.createElement('div');
    heading.className = 'category-subgroup-label';
    heading.textContent = group.label;
    categoryFilterContainer.appendChild(heading);

    group.categories.forEach((category) => {
      const isTactical = !RESOURCE_CATEGORIES.has(category);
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

      left.appendChild(checkbox);

      if (isTactical) {
        const swatch = document.createElement('span');
        swatch.className = 'cat-swatch';
        swatch.style.background = TACTICAL_CATEGORY_COLORS[category] ?? '#38BDF8';
        left.appendChild(swatch);
      }

      const text = document.createElement('span');
      text.textContent = category;
      left.appendChild(text);

      const right = document.createElement('span');
      right.className = 'category-checkbox-right';

      if (isTactical) {
        const status = getCategorySpawnStatus(category);
        const tag = document.createElement('span');
        tag.className = `infil-tag ${status.cls}`;
        tag.textContent = status.label;
        right.appendChild(tag);
      }

      const countEl = document.createElement('span');
      countEl.className = 'category-count';
      countEl.textContent = String(count);
      right.appendChild(countEl);

      label.appendChild(left);
      label.appendChild(right);
      categoryFilterContainer.appendChild(label);
    });
  });
}

function getZoneStyle(item, accentColor, highlighted = false) {
  const isHighTier =
    item.rarity === 'Legendary' ||
    item.rarity === 'Ultra' ||
    item.category === 'Enemy Commander Spawns';
  const dashArray =
    item.zoneType === 'patrol'
      ? '8 6'
      : item.zoneType === 'poi'
        ? '4 4'
        : null;

  return {
    color: accentColor,
    fillColor: accentColor,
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

function getConfidenceColor(score) {
  if (score >= 85) return '#10B981';
  if (score >= 70) return '#38BDF8';
  if (score >= 50) return '#F59E0B';
  if (score >= 25) return '#F97316';
  return '#EF4444';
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
    const accentColor = getItemAccentColor(item);
    const badge = getItemBadgeMeta(item);
    const hasZone = !NO_ZONE_CATEGORIES.has(item.category);
    let zoneCircle = null;

    if (hasZone) {
      const radius = Number(item.radius) || 120;
      zoneCircle = L.circle(item.coords, {
        radius,
        ...getZoneStyle(item, accentColor, false),
      });

      if (showProximityZones) {
        zoneCircle.addTo(zoneLayer);
      }
    }

    const marker = L.marker(item.coords, {
      icon: createPinIcon(item, accentColor),
    });

    const popupIconHtml = item.icon
      ? `<div class="popup-icon-frame" style="--pill-color: ${accentColor}"><img class="popup-icon" src="${escapeHtml(item.icon)}" alt="${escapeHtml(item.name)}" /></div>`
      : '';

    const inGameHintHtml = item.inGameHint
      ? `
        <div class="popup-ingame">
          <div class="popup-block-label">In-Game DMZ Description</div>
          <p class="popup-ingame-text">&ldquo;${escapeHtml(item.inGameHint)}&rdquo;</p>
        </div>
      `
      : '';

    const conf = item.confidence;
    const confColor = conf ? getConfidenceColor(conf.score) : '#8ea0b5';
    const confidenceHtml = conf
      ? `
        <div class="popup-confidence" style="--conf-color: ${confColor}">
          <div class="popup-confidence-head">
            <span class="popup-block-label">Location Confidence</span>
            <span class="confidence-value">${conf.score}% &middot; ${escapeHtml(conf.tier)}</span>
          </div>
          <div class="confidence-track" aria-hidden="true">
            <div class="confidence-fill" style="width: ${conf.score}%"></div>
          </div>
          <div class="confidence-rationale">${escapeHtml(conf.rationale)}</div>
        </div>
      `
      : '';

    const cluesText = item.communityClues || item.notes;
    const cluesLabel = item.communityClues ? 'Community Clues &amp; Drop Odds' : 'Tactical Notes';

    const sourceHtml = item.source
      ? `<div class="popup-source">${hasZone ? `${escapeHtml(getZoneLabel(item.zoneType))} &middot; ` : ''}${escapeHtml(item.source)}</div>`
      : '';

    marker.bindPopup(`
      <div class="popup-card">
        <div class="popup-header">
          <span class="popup-category">${escapeHtml(item.category)}</span>
          <span class="rarity-pill" style="--pill-color: ${badge.color}">${escapeHtml(badge.label)}</span>
        </div>
        <div class="popup-title-row">
          ${popupIconHtml}
          <div class="popup-title-meta">
            <h3 class="popup-title">${escapeHtml(item.name)}</h3>
            <div class="popup-poi">${escapeHtml(item.poi)}</div>
          </div>
        </div>
        ${inGameHintHtml}
        ${confidenceHtml}
        <div class="popup-clues">
          <div class="popup-block-label">${cluesLabel}</div>
          <p class="popup-notes">${escapeHtml(cluesText)}</p>
        </div>
        ${sourceHtml}
      </div>
    `);

    if (zoneCircle) {
      marker.on('mouseover', () => {
        if (showProximityZones) {
          zoneCircle.setStyle(getZoneStyle(item, accentColor, true));
        }
      });

      marker.on('mouseout', () => {
        if (showProximityZones && !marker.isPopupOpen()) {
          zoneCircle.setStyle(getZoneStyle(item, accentColor, false));
        }
      });

      marker.on('popupopen', () => {
        if (showProximityZones) {
          zoneCircle.setStyle(getZoneStyle(item, accentColor, true));
        }
      });

      marker.on('popupclose', () => {
        if (showProximityZones) {
          zoneCircle.setStyle(getZoneStyle(item, accentColor, false));
        }
      });
    }

    marker.addTo(markerLayer);

    const listIconHtml = item.icon
      ? `<img class="resource-thumb" src="${escapeHtml(item.icon)}" alt="" loading="lazy" decoding="async" />`
      : '';

    const listConfHtml = conf
      ? `<span class="list-confidence" style="--conf-color: ${confColor}" title="Location confidence: ${conf.score}% (${escapeHtml(conf.tier)})">${conf.score}%</span>`
      : '';

    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'resource-item';
    btn.style.setProperty('--item-color', accentColor);
    btn.innerHTML = `
      <div class="resource-item-row">
        ${listIconHtml}
        <div class="resource-item-body">
          <div class="resource-item-top">
            <span class="resource-name">${escapeHtml(item.name)}</span>
            <span class="rarity-pill" style="--pill-color: ${badge.color}">${escapeHtml(badge.label)}</span>
          </div>
          <div class="resource-meta-row">
            <span class="resource-meta">${escapeHtml(item.poi)} &middot; ${escapeHtml(item.category)}</span>
            ${listConfHtml}
          </div>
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
  renderSpawnTypeFilters();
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
    activeSpawnTypes.size === SPAWN_TYPE_ORDER.length &&
    activeCategories.size === allCategories.length;

  if (allSelected) {
    activeRarities.clear();
    activeSpawnTypes.clear();
    activeCategories.clear();
  } else {
    RARITY_ORDER.forEach((tier) => activeRarities.add(tier));
    SPAWN_TYPE_ORDER.forEach((t) => activeSpawnTypes.add(t));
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
  if (event.key !== 'Escape') {
    return;
  }
  if (!helpModalEl.hidden) {
    closeHelpModal();
    return;
  }
  if (!changelogModalEl.hidden) {
    closeChangelogModal(true);
    return;
  }
  if (appShellEl.classList.contains('mobile-panel-open')) {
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

function hasUnseenUpdate() {
  try {
    return localStorage.getItem(VERSION_STORAGE_KEY) !== APP_VERSION;
  } catch {
    return true;
  }
}

function markVersionSeen() {
  try {
    localStorage.setItem(VERSION_STORAGE_KEY, APP_VERSION);
  } catch {
    // Ignore storage errors
  }
  versionNewDotEl.hidden = true;
}

function renderChangelog() {
  versionPillTextEl.textContent = APP_VERSION;
  versionNewDotEl.hidden = !hasUnseenUpdate();
  changelogEyebrowEl.textContent = `NEW UPDATE // ${APP_VERSION}`;
  changelogBodyEl.innerHTML = RELEASES.map(
    (release, idx) => `
      <section class="release-block${idx === 0 ? ' release-block--latest' : ''}">
        <div class="release-head">
          <span class="release-version">${escapeHtml(release.version)}</span>
          <span class="release-date">${escapeHtml(release.date)}</span>
        </div>
        <h3 class="release-title">${escapeHtml(release.title)}</h3>
        <ul class="release-list">
          ${release.highlights.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}
        </ul>
      </section>
    `
  ).join('');
}

function openChangelogModal() {
  helpModalEl.hidden = true;
  changelogModalEl.hidden = false;
}

function closeChangelogModal(acknowledge = true) {
  changelogModalEl.hidden = true;
  if (acknowledge) {
    markVersionSeen();
  }
}

function openHelpModal() {
  changelogModalEl.hidden = true;
  helpModalEl.hidden = false;
}

function closeHelpModal() {
  helpModalEl.hidden = true;
}

openChangelogBtn.addEventListener('click', openChangelogModal);
closeChangelogBtn.addEventListener('click', () => closeChangelogModal(true));
ackChangelogBtn.addEventListener('click', () => closeChangelogModal(true));
changelogModalEl.addEventListener('click', (event) => {
  if (event.target === changelogModalEl) {
    closeChangelogModal(true);
  }
});

openHelpBtn.addEventListener('click', openHelpModal);
closeHelpBtn.addEventListener('click', closeHelpModal);
closeHelpDoneBtn.addEventListener('click', closeHelpModal);
helpOpenChangelogBtn.addEventListener('click', openChangelogModal);
helpModalEl.addEventListener('click', (event) => {
  if (event.target === helpModalEl) {
    closeHelpModal();
  }
});

function unlockDashboard() {
  authGateEl.hidden = true;
  appShellEl.classList.remove('is-locked');
  setTimeout(() => {
    map.invalidateSize();
    map.fitBounds(bounds);
  }, 50);

  if (hasUnseenUpdate()) {
    openChangelogModal();
  }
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

renderChangelog();
syncZonesButtons();
syncPinPickerUi();
renderDashboard();
initPasscodeGate();
