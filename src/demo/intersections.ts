import { Durable } from "./interfaces";

// Intersection type aliases (#41): literal members plus a relationship to
// each named constituent.
export type EnchantedDurability = Durable & {
    enchantment: string;
};

export type Reinforced = EnchantedDurability & {
    reinforcement: number;
};
