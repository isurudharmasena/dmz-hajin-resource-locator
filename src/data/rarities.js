export const RARITIES = {
  Common: {
    id: 'Common',
    label: 'Common',
    color: '#9CA3AF',
    rank: 1,
  },
  Uncommon: {
    id: 'Uncommon',
    label: 'Uncommon',
    color: '#22C55E',
    rank: 2,
  },
  Rare: {
    id: 'Rare',
    label: 'Rare',
    color: '#3B82F6',
    rank: 3,
  },
  Epic: {
    id: 'Epic',
    label: 'Epic',
    color: '#A855F7',
    rank: 4,
  },
  Legendary: {
    id: 'Legendary',
    label: 'Legendary',
    color: '#F97316',
    rank: 5,
  },
  Ultra: {
    id: 'Ultra',
    label: 'Ultra',
    color: '#EF4444',
    rank: 6,
  },
};

export const RARITY_ORDER = [
  'Common',
  'Uncommon',
  'Rare',
  'Epic',
  'Legendary',
  'Ultra',
];

export function getRarity(tier) {
  return RARITIES[tier] ?? RARITIES.Common;
}
