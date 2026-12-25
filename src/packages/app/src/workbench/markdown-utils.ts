/** Pure Markdown line normalization, block predicates, and safe URL validation. */

export function normalizeMarkdownInput(text: string): string {
  return text.replace(/\r\n|\r|\u2028|\u2029/g, "\n");
}

/** Validates an external Markdown link target against strict HTTPS-only rules. */
export function sanitizeMarkdownUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let current = "";
  let inCode = false;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === "`") {
      inCode = !inCode;
      current += ch;
    } else if (ch === "\\" && trimmed[i + 1] === "|") {
      current += "|";
      i += 1;
    } else if (ch === "|" && !inCode) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function isTableSeparator(
  line: string,
): ("left" | "center" | "right")[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return null;
  const cells = splitTableRow(trimmed);
  if (cells.length === 0) return null;
  const aligns: ("left" | "center" | "right")[] = [];
  for (const cell of cells) {
    if (!/^:?-{2,}:?$/.test(cell)) return null;
    if (cell.startsWith(":") && cell.endsWith(":")) aligns.push("center");
    else if (cell.endsWith(":")) aligns.push("right");
    else aligns.push("left");
  }
  return aligns;
}

export function matchHeadingLine(trimmed: string) {
  const m = /^(#{1,4})\s+(.+)$/.exec(trimmed);
  return m ? { level: m[1].length, text: m[2].trim() } : null;
}

export function matchFenceLine(trimmed: string) {
  const m = /^(`{3,}|~{3,})\s*([^\s`]*)/.exec(trimmed);
  return m ? { marker: m[1], lang: m[2] || "" } : null;
}

export function isHorizontalRule(trimmed: string): boolean {
  return /^(-{3,}|\*{3,}|_{3,})$/.test(trimmed);
}

export function matchListLine(line: string) {
  const m = /^(\s*)(?:([-*+])|(\d+)\.)\s+(.*)$/.exec(line);
  if (!m) return null;
  return {
    indent: m[1].replace(/\t/g, "  ").length,
    ordered: Boolean(m[3]),
    start: m[3] ? Number(m[3]) : 1,
    text: m[4],
  };
}

export function isBlockBoundary(lines: string[], index: number): boolean {
  const cur = lines[index];
  if (cur === undefined) return true;
  const trimmed = cur.trim();
  if (!trimmed) return true;
  if (matchFenceLine(trimmed)) return true;
  if (matchHeadingLine(trimmed)) return true;
  if (isHorizontalRule(trimmed)) return true;
  if (trimmed.startsWith(">")) return true;
  if (matchListLine(cur)) return true;
  if (
    trimmed.includes("|") &&
    index + 1 < lines.length &&
    isTableSeparator(lines[index + 1]) !== null
  ) {
    return true;
  }
  return false;
}
