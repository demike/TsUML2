import { Named, Aged, Person, Color, Shape, Circle, LinkedNode } from "./shapes";

export interface Employee extends Person {
    employer: Company;
}

export class Company {
    staff: Person[] = [];
    founder!: Person | Circle;
}

export type NamedOrAged = Named | Aged;
export type NamedAndAged = Named & Aged;

export class Gallery {
    unionProp!: Named | Aged;
    intersectionProp!: NamedAndAged;
    aliasUnionProp!: NamedOrAged;
    arrayOfUnion!: (Named | Circle)[];
    colorProp!: Color;
    colorOrShape!: Color | Shape;
    shapeRef!: Shape;
    nodeRef!: LinkedNode;
    maybeCircle?: Circle;

    makeShape(): Shape {
        return new Circle(1);
    }
    findCircle(): Circle | undefined {
        return undefined;
    }
}

class Hidden extends Circle {
    secret = true;
}

export class Wrapper {
    hidden!: Hidden;
}