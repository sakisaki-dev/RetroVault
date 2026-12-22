import { useMemo } from 'react';
import { TIERS, type CollectionState, type Tier } from '@/utils/collection';
import { findNFLTeam } from '@/utils/nflTeams';
import { allAlternates, allEraKits } from '../art/sprite/uniforms';
import { ownedKits } from '../kits';
import type { CardInfo } from '../useCardPool';

/** One club kit on the Kit wall (a modern alternate or the era kit). */
export interface WallKit {
  /** teamId:kind:uniformId */
  key: string;
  team: string;
  kind: 'alt' | 'era';
  label: string;
}

/** Every alternate and era kit in the kit tables, club by club: the Kit wall's whole list (never hard-coded). */
export const wallKits = (): WallKit[] => [
  ...allAlternates().map(({ team, u }) => ({ key: `${team}:alt:${u.id}`, team, kind: 'alt' as const, label: u.label })),
  ...allEraKits().map(({ team, u }) => ({ key: `${team}:era:${u.id}`, team, kind: 'era' as const, label: u.label })),
];

/** Wall kits owned: any card of a club's player (any art, any finish) that wears the kit. */
export const ownedWallKeys = (cards: CollectionState['cards'], byKey: Map<string, CardInfo>): Set<string> => {
  const out = new Set<string>();
  Object.entries(cards).forEach(([k, oc]) => {
    const info = byKey.get(k);
    const team = info ? findNFLTeam(info.player.team)?.id : undefined;
    if (!info || !team) return;
    (Object.keys(oc.variants) as (keyof typeof oc.variants)[]).forEach((v) => {
      if (v === 'auto') return;
      (Object.keys(oc.variants[v]?.counts ?? {}) as ('base' | 'silver' | 'gold' | 'holo')[]).forEach((f) => {
        ownedKits(oc, info.player, v, f).forEach((kit) => {
          if (kit.kind !== 'home') out.add(`${team}:${kit.kind}:${kit.uniform.id}`);
        });
      });
    });
  });
  return out;
};

export interface Goals {
  /** Player keys in the live pool, by tier */
  byTier: Record<Tier, string[]>;
  allKeys: string[];
  wall: WallKit[];
  wallOwned: Set<string>;
}

/** The albums, tier masters and kit wall inputs: pool counts from the live pool, kits from the kit tables. */
export const useGoals = (cards: CardInfo[], byKey: Map<string, CardInfo>, owned: CollectionState['cards']): Goals => {
  const byTier = useMemo(() => Object.fromEntries(TIERS.map((t) => [t.key, cards.filter((c) => c.tier === t.key).map((c) => c.key)])) as Record<Tier, string[]>, [cards]);
  const allKeys = useMemo(() => cards.map((c) => c.key), [cards]);
  const wall = useMemo(wallKits, []);
  const wallOwned = useMemo(() => ownedWallKeys(owned, byKey), [owned, byKey]);
  return { byTier, allKeys, wall, wallOwned };
};
