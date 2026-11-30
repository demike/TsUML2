// Mermaid escaping shapes (#174): nested object types need every brace
// escaped, and arrow function types must keep their `=>`.
export class SpellBook {
    public pages: { count: number; binding: { material: string } };
    public onCast: (spell: string) => Promise<void>;

    public constructor() {
        this.pages = { count: 0, binding: { material: "leather" } };
        this.onCast = async () => {};
    }
}
