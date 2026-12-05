export interface Named {
    name: string;
}

export interface Aged {
    age: number;
}

export interface Person extends Named, Aged {
    nickname?: string;
}

export enum Color {
    Red,
    Green,
    Blue,
}

export abstract class Shape {
    abstract readonly sides: number;
    protected static count = 0;
    abstract area(): number;
    describe(): string {
        return "shape";
    }
}

export class Circle extends Shape {
    readonly sides = 0;
    constructor(public readonly radius: number) {
        super();
    }
    area(): number {
        return Math.PI * this.radius * this.radius;
    }
}

export class LinkedNode {
    next?: LinkedNode;
    children: LinkedNode[] = [];
}