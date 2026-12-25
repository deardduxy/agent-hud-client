import { Fragment, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import {
  isBlockBoundary,
  isHorizontalRule,
  isTableSeparator,
  matchFenceLine,
  matchHeadingLine,
  matchListLine,
  normalizeMarkdownInput,
  sanitizeMarkdownUrl,
  splitTableRow,
} from "./markdown-utils";

interface MarkdownContentProps {
  text: string;
  onOpenLink?: (url: string) => void;
  depth?: number;
}

const MAX_QUOTE_DEPTH = 8;

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <div className="wb-md-pre-wrap">
      <div className="wb-md-pre-head">
        <span>{lang || "code"}</span>
        <button type="button" className="wb-md-copy" onClick={copy}>
          {copied ? <Check size={12} /> : <Copy size={12} />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="wb-md-pre">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/** Parses inline Markdown: `code`, **bold**, *italic*, ~~strike~~, [text](url), bare URLs. */
function renderInline(
  input: string,
  onOpenLink?: (url: string) => void,
  keyPrefix = "i",
  inlineDepth = 0,
): ReactNode[] {
  if (inlineDepth > 6) return [input];
  const nodes: ReactNode[] = [];
  const token =
    /`([^`]+)`|\*\*([\s\S]+?)\*\*|~~([\s\S]+?)~~|\*([^*\n]+)\*|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?"'）)】])/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = token.exec(input)) !== null) {
    if (match.index > last) {
      nodes.push(input.slice(last, match.index));
    }
    const key = `${keyPrefix}-${idx++}`;
    if (match[1] !== undefined) {
      nodes.push(
        <code key={key} className="wb-md-code">
          {match[1]}
        </code>,
      );
    } else if (match[2] !== undefined) {
      nodes.push(
        <strong key={key}>
          {renderInline(match[2], onOpenLink, `${key}b`, inlineDepth + 1)}
        </strong>,
      );
    } else if (match[3] !== undefined) {
      nodes.push(
        <del key={key}>
          {renderInline(match[3], onOpenLink, `${key}s`, inlineDepth + 1)}
        </del>,
      );
    } else if (match[4] !== undefined) {
      nodes.push(
        <em key={key}>
          {renderInline(match[4], onOpenLink, `${key}e`, inlineDepth + 1)}
        </em>,
      );
    } else if (match[5] !== undefined && match[6] !== undefined) {
      const label = match[5];
      const safe = sanitizeMarkdownUrl(match[6]);
      if (safe) {
        nodes.push(
          <a
            key={key}
            href={safe}
            className="wb-md-link"
            rel="noopener noreferrer"
            onClick={(event) => {
              event.preventDefault();
              onOpenLink?.(safe);
            }}
          >
            {renderInline(label, onOpenLink, `${key}a`, inlineDepth + 1)}
          </a>,
        );
      } else {
        nodes.push(
          <span key={key} title="已拦截非安全链接协议">
            {label}
          </span>,
        );
      }
    } else if (match[7] !== undefined) {
      const safe = sanitizeMarkdownUrl(match[7]);
      if (safe) {
        nodes.push(
          <a
            key={key}
            href={safe}
            className="wb-md-link"
            rel="noopener noreferrer"
            onClick={(event) => {
              event.preventDefault();
              onOpenLink?.(safe);
            }}
          >
            {match[7]}
          </a>,
        );
      } else {
        nodes.push(<span key={key}>{match[7]}</span>);
      }
    }
    last = match.index + match[0].length;
  }

  if (last < input.length) {
    nodes.push(input.slice(last));
  }
  return nodes;
}

interface ListEntry {
  indent: number;
  ordered: boolean;
  start: number;
  text: string;
  children: ListEntry[];
}

function buildListTree(rawLines: string[]): ListEntry[] {
  const roots: ListEntry[] = [];
  const stack: ListEntry[] = [];
  for (const line of rawLines) {
    const m = matchListLine(line);
    if (!m) {
      const last = stack[stack.length - 1];
      if (last && line.trim()) last.text = `${last.text}\n${line.trim()}`;
      continue;
    }
    const entry: ListEntry = { ...m, children: [] };
    while (stack.length > 0 && stack[stack.length - 1].indent >= entry.indent) {
      stack.pop();
    }
    if (stack.length === 0) {
      roots.push(entry);
    } else {
      stack[stack.length - 1].children.push(entry);
    }
    stack.push(entry);
  }
  return roots;
}

function renderListGroup(
  entries: ListEntry[],
  onOpenLink?: (url: string) => void,
  prefix = "l",
  depth = 0,
): ReactNode {
  if (entries.length === 0 || depth > MAX_QUOTE_DEPTH) return null;
  const segments: { ordered: boolean; start: number; items: ListEntry[] }[] = [];
  for (const item of entries) {
    const prev = segments[segments.length - 1];
    if (prev && prev.ordered === item.ordered) {
      prev.items.push(item);
    } else {
      segments.push({ ordered: item.ordered, start: item.start, items: [item] });
    }
  }
  return segments.map((seg, segIdx) => {
    const Tag = seg.ordered ? "ol" : "ul";
    return (
      <Tag
        key={`${prefix}-${segIdx}`}
        className={seg.ordered ? "wb-md-ol" : "wb-md-ul"}
        start={seg.ordered && seg.start !== 1 ? seg.start : undefined}
      >
        {seg.items.map((item, idx) => (
          <li key={`${prefix}-${segIdx}-${idx}`}>
            {item.text.split("\n").map((part, lineIdx) => (
              <Fragment key={lineIdx}>
                {lineIdx > 0 && <br />}
                {renderInline(part, onOpenLink, `${prefix}-${segIdx}-${idx}-${lineIdx}`)}
              </Fragment>
            ))}
            {item.children.length > 0 &&
              renderListGroup(
                item.children,
                onOpenLink,
                `${prefix}-${segIdx}-${idx}c`,
                depth + 1,
              )}
          </li>
        ))}
      </Tag>
    );
  });
}

export function MarkdownContent({
  text,
  onOpenLink,
  depth = 0,
}: MarkdownContentProps) {
  const normalized = normalizeMarkdownInput(text);
  const lines = normalized.split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const startI = i;
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    const fence = matchFenceLine(trimmed);
    if (fence) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith(fence.marker)) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(
        <CodeBlock key={`code-${i}`} lang={fence.lang} code={codeLines.join("\n")} />,
      );
      continue;
    }

    const heading = matchHeadingLine(trimmed);
    if (heading) {
      const content = renderInline(heading.text, onOpenLink, `h${i}`);
      if (heading.level === 1) {
        blocks.push(<h1 key={`h-${i}`} className="wb-md-h1">{content}</h1>);
      } else if (heading.level === 2) {
        blocks.push(<h2 key={`h-${i}`} className="wb-md-h2">{content}</h2>);
      } else if (heading.level === 3) {
        blocks.push(<h3 key={`h-${i}`} className="wb-md-h3">{content}</h3>);
      } else {
        blocks.push(<h4 key={`h-${i}`} className="wb-md-h4">{content}</h4>);
      }
      i += 1;
      continue;
    }

    if (isHorizontalRule(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="wb-md-hr" />);
      i += 1;
      continue;
    }

    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const header = splitTableRow(line);
      const aligns = isTableSeparator(lines[i + 1])!;
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|")) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="wb-md-table-wrap">
          <table className="wb-md-table">
            <thead>
              <tr>
                {header.map((cell, cIdx) => (
                  <th key={cIdx} style={{ textAlign: aligns[cIdx] ?? "left" }}>
                    {renderInline(cell, onOpenLink, `th-${i}-${cIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {header.map((_, cIdx) => (
                    <td key={cIdx} style={{ textAlign: aligns[cIdx] ?? "left" }}>
                      {renderInline(row[cIdx] ?? "", onOpenLink, `td-${i}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote key={`bq-${i}`} className="wb-md-quote">
          {depth < MAX_QUOTE_DEPTH ? (
            <MarkdownContent
              text={quoteLines.join("\n")}
              onOpenLink={onOpenLink}
              depth={depth + 1}
            />
          ) : (
            <p className="wb-md-p">{quoteLines.join("\n")}</p>
          )}
        </blockquote>,
      );
      continue;
    }

    if (matchListLine(line)) {
      const listLines: string[] = [];
      while (i < lines.length) {
        const cur = lines[i];
        if (!cur.trim()) {
          if (i + 1 < lines.length && matchListLine(lines[i + 1])) {
            i += 1;
            continue;
          }
          break;
        }
        if (matchListLine(cur) || /^\s{2,}/.test(cur)) {
          listLines.push(cur);
          i += 1;
        } else {
          break;
        }
      }
      const tree = buildListTree(listLines);
      blocks.push(
        <Fragment key={`list-${i}`}>
          {renderListGroup(tree, onOpenLink, `l${i}`)}
        </Fragment>,
      );
      continue;
    }

    // Paragraph: always consumes at least one line to guarantee progress (P1-16).
    const paraLines: string[] = [line];
    i += 1;
    while (i < lines.length && !isBlockBoundary(lines, i)) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="wb-md-p">
        {paraLines.map((pLine, pIdx) => (
          <Fragment key={pIdx}>
            {pIdx > 0 && <br />}
            {renderInline(pLine, onOpenLink, `p-${i}-${pIdx}`)}
          </Fragment>
        ))}
      </p>,
    );

    if (i <= startI) {
      i = startI + 1;
    }
  }

  return <div className="wb-md">{blocks}</div>;
}
