export const APP_VERSION = 'v1.1';
export const VERSION_STORAGE_KEY = 'dmz_hajin_seen_version';

export const RELEASES = [
  {
    version: 'v1.1',
    date: 'Latest Update',
    title: 'In-Game Hints, Key Rooms, Confidence Ranking & Spawns',
    highlights: [
      'Added 62 verified Hajin Key Rooms with official rarity-matched key & keycard icons (Uncommon through Ultra) and detailed door & loot descriptions.',
      'Cross-verified pins across CoD Central, dmzmap.net, MapGenie, CODMETAHUB, and DMZHUB — 175 total pins including 7 Final Exfils and 24 Squad Spawns.',
      'Scoped Rarity Tiers to Crafting Resources, 3D Printer Ingredients & Key Rooms, and grouped all other Tactical Locations with Fixed Spawn vs. Random Spawn indicators.',
      'Added exact in-game DMZ location descriptions, verified community clues, drop odds, Location Confidence Meters (0–100%), release notes, and Quick Help (?).',
    ],
  },
  {
    version: 'v1.0',
    date: 'Baseline Release',
    title: 'Interactive Hajin Tactical Dashboard',
    highlights: [
      'High-resolution 2880×2700 Hajin tactical map with zoom-locked rarity pins and transparent proximity boundaries.',
      '82 verified pins across 9 categories: 31 official 3D printer resources/ingredients, 11 Lost Supply Drops, 19 Lieutenant Spawns, 14 Enemy Commander Spawns, Safes, and more.',
      'Mobile-friendly slide-up bottom sheet, thumb navigation bar, passcode gate, and Dev Pin Picker (?edit=true).',
    ],
  },
];
