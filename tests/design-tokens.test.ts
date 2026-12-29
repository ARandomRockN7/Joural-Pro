import { describe, expect, it } from "vitest";
import { editorialTokenStyle, readEditorialTokens } from "../lib/design-tokens";

describe("Editorial tokens from the repository", () => {
  it("reads Journal Pro colors, type, and spacing from design/skills/editorial/DESIGN.md", () => {
    const tokens = readEditorialTokens();
    expect(tokens.name).toBe("Editorial");
    expect(tokens.colors).toEqual({
      primary: "#111111",
      secondary: "#f1f1f1",
      success: "#16A34A",
      warning: "#D97706",
      danger: "#DC2626",
      surface: "#FFFFFF",
      text: "#111827",
      neutral: "#FFFFFF",
    });
    expect(tokens.fonts).toEqual({
      primary: "Gelasio",
      display: "Gelasio",
      mono: "Ubuntu Mono",
    });
    expect(tokens.spacing).toEqual({ sm: "8px", md: "16px" });
    expect(tokens.rounded).toEqual({ sm: "4px", md: "8px" });
    expect(editorialTokenStyle(tokens)).toContain("--primary: #111111");
    expect(editorialTokenStyle(tokens)).toContain('--sans: "Gelasio", Georgia, serif');
  });
});
