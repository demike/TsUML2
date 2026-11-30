// Mapped types (#21): parsing must not crash, even when a mapped type is
// intersected with a literal and implemented by a class.
export interface Skill {
    strike(): void;
    dodge(): void;
}

export type SkillFlags = {
    [K in keyof Skill as `can${Capitalize<K>}`]: boolean;
} & {
    canParry(): boolean;
};

export type PartialSkill = Partial<Skill>;

export class Gladiator implements SkillFlags {
    canStrike = true;
    canDodge = false;

    canParry() {
        return this.canStrike && !this.canDodge;
    }
}
