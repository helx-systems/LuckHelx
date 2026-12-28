import type { GridChest } from '@/lib/chest-grid';
import type { ReelChestItem } from '@/lib/chest-reel';
import type { TierOdds } from '@/lib/rewards';

export interface Reward {
  id: string;
  type: 'shop' | 'chest' | 'chest_item';
  name: string;
  xp_cost: number;
  rarity: string | null;
  image?: string | null;
  rarity_color?: string | null;
  hasRareDrop?: boolean;
  odds?: TierOdds[];
  itemCount?: number;
  requires_key: number;
  created_at: string;
}

export type ChestReward = Reward & GridChest;

/** Una sola apertura en curso, con todo lo que el escenario necesita. */
export interface Opening {
  chestId: string;
  chestName: string;
  chestImage?: string | null;
  worth: { valueUnits?: number; costUnits: number };
  pool: ReelChestItem[];
  item: {
    id: string;
    name: string;
    rarity: string;
    image?: string | null;
    rarityColor?: string | null;
    floatValue?: number | null;
  };
}
