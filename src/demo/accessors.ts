// get/set accessors (#94): shown as properties, pairs deduplicated,
// static/protected modifiers preserved.
export class Dojo {
    private _name: string;
    private static _count = 0;

    public constructor(name: string) {
        this._name = name;
    }

    public get name(): string {
        return this._name;
    }

    public set name(value: string) {
        this._name = value;
    }

    public static get count(): number {
        return Dojo._count;
    }

    protected get secret(): string {
        return "hidden";
    }
}
