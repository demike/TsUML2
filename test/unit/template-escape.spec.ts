import { describe, expect, it } from "vitest";
import { TsUML2Settings } from "../../src/core/tsuml2-settings";
import { MermaidTemplate } from "../../src/core/renderer/mermaid-template";

describe("MermaidTemplate", () => {
  it("escapes generics and braces in class names", () => {
    const settings = new TsUML2Settings();
    const template = new MermaidTemplate(settings);

    expect(template.plainClassOrInterface("MagicWeapon<MT>")).toBe(
      "MagicWeapon~MT~",
    );

    // Mermaid doesn't like raw braces in identifiers; template encodes them.
    expect(template.plainClassOrInterface("X{Y}")).toBe("X#123;Y#125;");
  });

  it("escapes every brace in nested object types (not just the first)", () => {
    const settings = new TsUML2Settings();
    const template = new MermaidTemplate(settings);

    expect(
      template.plainClassOrInterface("{ seed: number; nested: { depth: number } }"),
    ).toBe("#123; seed: number; nested: #123; depth: number #125; #125;");
  });

  it("preserves `=>` in arrow function types while escaping generics", () => {
    const settings = new TsUML2Settings();
    const template = new MermaidTemplate(settings);

    expect(
      template.plainClassOrInterface("(value: string) => Promise<void>"),
    ).toBe("(value: string) => Promise~void~");

    // multiple arrows / generics
    expect(template.plainClassOrInterface("(a: A) => (b: B) => C<D>")).toBe(
      "(a: A) => (b: B) => C~D~",
    );
  });

  it("escapes adjacent closing brackets in nested generics", () => {
    const settings = new TsUML2Settings();
    const template = new MermaidTemplate(settings);

    expect(template.plainClassOrInterface("Foo<Bar<T>>")).toBe("Foo~Bar~T~~");
    expect(template.plainClassOrInterface("Map<string, Array<number>>")).toBe(
      "Map~string, Array~number~~",
    );
  });

  it("preserves `=>` inside generic arguments", () => {
    const settings = new TsUML2Settings();
    const template = new MermaidTemplate(settings);

    expect(template.plainClassOrInterface("Handler<(e: Event) => void>")).toBe(
      "Handler~(e: Event) => void~",
    );
  });

  it("escapes the closing bracket of a generic default without touching `=`", () => {
    const settings = new TsUML2Settings();
    const template = new MermaidTemplate(settings);

    expect(template.plainClassOrInterface("Repository<Entity = Base>")).toBe(
      "Repository~Entity = Base~",
    );
  });

  it("escapes every brace in unions of object types", () => {
    const settings = new TsUML2Settings();
    const template = new MermaidTemplate(settings);

    expect(template.plainClassOrInterface("{ a: number } | { b: string }")).toBe(
      "#123; a: number #125; | #123; b: string #125;",
    );
  });
});
