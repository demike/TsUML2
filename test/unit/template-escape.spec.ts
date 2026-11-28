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
});
