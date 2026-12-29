import { readFileSync } from "node:fs";
import { join } from "node:path";

export const EDITORIAL_DESIGN_PATH = "design/skills/editorial/DESIGN.md";
export const EDITORIAL_SKILL_PATH = "design/skills/editorial/SKILL.md";

export type EditorialTokens = {
  name: string;
  colors: {
    primary: string;
    secondary: string;
    success: string;
    warning: string;
    danger: string;
    surface: string;
    text: string;
    neutral: string;
  };
  fonts: {
    primary: string;
    display: string;
    mono: string;
  };
  type: {
    h1: string;
    body: string;
    label: string;
  };
  spacing: {
    sm: string;
    md: string;
  };
  rounded: {
    sm: string;
    md: string;
  };
};

function frontmatter(text: string): string {
  const match = text.match(/^---\n([\s\S]*?)\n---/);
  if (!match) throw new Error(`${EDITORIAL_DESIGN_PATH} is missing frontmatter`);
  return match[1];
}

function field(block: string, key: string): string {
  const match = block.match(new RegExp(`(?:^|\\n)\\s*${key}:\\s*"?([^"\\n]+)"?`));
  if (!match) throw new Error(`${EDITORIAL_DESIGN_PATH} is missing ${key}`);
  return match[1].trim();
}

function section(yaml: string, name: string): string {
  const match = yaml.match(new RegExp(`(?:^|\\n)${name}:\\n([\\s\\S]*?)(?=\\n[a-z]|$)`));
  if (!match) throw new Error(`${EDITORIAL_DESIGN_PATH} is missing ${name}`);
  return match[1];
}

function nested(yaml: string, parent: string, child: string): string {
  const parentBlock = section(yaml, parent);
  const match = parentBlock.match(new RegExp(`(?:^|\\n)\\s*${child}:\\n([\\s\\S]*?)(?=\\n\\s{2}[a-z]|$)`));
  if (!match) throw new Error(`${EDITORIAL_DESIGN_PATH} is missing ${parent}.${child}`);
  return match[1];
}

export function readEditorialTokens(root = process.cwd()): EditorialTokens {
  const yaml = frontmatter(readFileSync(join(root, EDITORIAL_DESIGN_PATH), "utf8"));
  readFileSync(join(root, EDITORIAL_SKILL_PATH), "utf8");
  const colors = section(yaml, "colors");
  const h1 = nested(yaml, "typography", "h1");
  const body = nested(yaml, "typography", "body-md");
  const label = nested(yaml, "typography", "label-caps");
  const spacing = section(yaml, "spacing");
  const rounded = section(yaml, "rounded");
  return {
    name: field(yaml, "name"),
    colors: {
      primary: field(colors, "primary"),
      secondary: field(colors, "secondary"),
      success: field(colors, "success"),
      warning: field(colors, "warning"),
      danger: field(colors, "danger"),
      surface: field(colors, "surface"),
      text: field(colors, "text"),
      neutral: field(colors, "neutral"),
    },
    fonts: {
      primary: field(body, "fontFamily"),
      display: field(h1, "fontFamily"),
      mono: field(label, "fontFamily"),
    },
    type: {
      h1: field(h1, "fontSize"),
      body: field(body, "fontSize"),
      label: field(label, "fontSize"),
    },
    spacing: {
      sm: field(spacing, "sm"),
      md: field(spacing, "md"),
    },
    rounded: {
      sm: field(rounded, "sm"),
      md: field(rounded, "md"),
    },
  };
}

export function editorialTokenStyle(tokens = readEditorialTokens()): string {
  return `:root {
  --primary: ${tokens.colors.primary};
  --secondary: ${tokens.colors.secondary};
  --success: ${tokens.colors.success};
  --warning: ${tokens.colors.warning};
  --danger: ${tokens.colors.danger};
  --surface: ${tokens.colors.surface};
  --text: ${tokens.colors.text};
  --neutral: ${tokens.colors.neutral};
  --sans: "${tokens.fonts.primary}", Georgia, serif;
  --serif: "${tokens.fonts.display}", Georgia, serif;
  --mono: "${tokens.fonts.mono}", ui-monospace, monospace;
  --space-1: ${tokens.spacing.sm};
  --space-2: ${tokens.spacing.md};
  --space-3: 24px;
  --radius-sm: ${tokens.rounded.sm};
  --radius-md: ${tokens.rounded.md};
  --type-h1: ${tokens.type.h1};
  --type-body: ${tokens.type.body};
  --type-label: ${tokens.type.label};
}`;
}
