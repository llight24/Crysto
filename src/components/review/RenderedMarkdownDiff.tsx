import { useEffect, useMemo, useRef } from "react";

type BlockKind =
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "p"
  | "ul"
  | "ol"
  | "code"
  | "quote"
  | "hr"
  | "table";

interface MdBlock {
  kind: BlockKind;
  raw: string;
  text: string;
  marker?: string;
  lang?: string;
  lines?: string[];
  indent?: number;
}

type DiffOp =
  | { type: "same"; block: MdBlock }
  | { type: "del"; block: MdBlock; hunkIndex: number }
  | { type: "add"; block: MdBlock; hunkIndex: number };

type PreviewChangeState = "same" | "add" | "mod" | "del";

interface PreviewItem {
  state: PreviewChangeState;
  blocks: MdBlock[];
  hunkIndex?: number;
  isBar: boolean;
}

interface SideBySideRow {
  left: { block: MdBlock; state: "same" | "del" | "mod" } | null;
  right: { block: MdBlock; state: "same" | "add" | "mod" } | null;
  hunkIndex?: number;
}

function parseMarkdownBlocks(md: string): MdBlock[] {
  const normalized = md.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const blocks: MdBlock[] = [];

  let i = 0;
  // Parse YAML frontmatter if present
  if (lines[0]?.trim() === "---") {
    let end = -1;
    for (let j = 1; j < lines.length; j++) {
      if (lines[j].trim() === "---") {
        end = j;
        break;
      }
    }
    if (end > 0) {
      const fmLines = lines.slice(1, end);
      blocks.push({
        kind: "code",
        raw: lines.slice(0, end + 1).join("\n"),
        text: fmLines.join("\n"),
        lang: "yaml",
        lines: fmLines,
      });
      i = end + 1;
    }
  }

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = trimmed.match(/^```([\w-]*)/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || "";
      const start = i;
      i += 1;
      const codeLines: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({
        kind: "code",
        raw: lines.slice(start, i).join("\n"),
        text: codeLines.join("\n"),
        lang,
        lines: codeLines,
      });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ kind: "hr", raw: line, text: "" });
      i += 1;
      continue;
    }

    // Heading
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      const kind = `h${level}` as BlockKind;
      blocks.push({
        kind,
        raw: line,
        text: headingMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const start = i;
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({
        kind: "quote",
        raw: lines.slice(start, i).join("\n"),
        text: quoteLines.join(" "),
        lines: quoteLines,
      });
      continue;
    }

    // Table block (consecutive lines starting/containing |)
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      /^\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1].trim())
    ) {
      const start = i;
      const tblLines: string[] = [];
      while (i < lines.length && lines[i].trim().includes("|")) {
        tblLines.push(lines[i].trim());
        i += 1;
      }
      blocks.push({
        kind: "table",
        raw: lines.slice(start, i).join("\n"),
        text: tblLines.join("\n"),
        lines: tblLines,
      });
      continue;
    }

    // Ordered list item
    const olMatch = line.match(/^(\s*)(\d+\.)\s+(.*)$/);
    if (olMatch) {
      blocks.push({
        kind: "ol",
        raw: line,
        marker: olMatch[2],
        text: olMatch[3],
        indent: Math.floor(olMatch[1].length / 2),
      });
      i += 1;
      continue;
    }

    // Unordered list item
    const ulMatch = line.match(/^(\s*)([-*+])\s+(.*)$/);
    if (ulMatch) {
      blocks.push({
        kind: "ul",
        raw: line,
        marker: "•",
        text: ulMatch[3],
        indent: Math.floor(ulMatch[1].length / 2),
      });
      i += 1;
      continue;
    }

    // Paragraph
    blocks.push({
      kind: "p",
      raw: line,
      text: trimmed,
    });
    i += 1;
  }

  return blocks;
}

/**
 * Compute block-level LCS diff and group contiguous changes into numbered hunks.
 */
function computeBlockDiff(
  original: string,
  modified: string
): {
  ops: DiffOp[];
  hunkCount: number;
} {
  const a = parseMarkdownBlocks(original);
  const b = parseMarkdownBlocks(modified);
  const n = a.length;
  const m = b.length;

  const dp: Uint32Array[] = Array.from(
    { length: n + 1 },
    () => new Uint32Array(m + 1)
  );
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (a[i].raw === b[j].raw) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const rawOps: Array<{ type: "same" | "del" | "add"; block: MdBlock }> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i].raw === b[j].raw) {
      rawOps.push({ type: "same", block: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      rawOps.push({ type: "del", block: a[i] });
      i += 1;
    } else {
      rawOps.push({ type: "add", block: b[j] });
      j += 1;
    }
  }
  while (i < n) {
    rawOps.push({ type: "del", block: a[i] });
    i += 1;
  }
  while (j < m) {
    rawOps.push({ type: "add", block: b[j] });
    j += 1;
  }

  const ops: DiffOp[] = [];
  let hunkCount = 0;
  let inHunk = false;
  for (const op of rawOps) {
    if (op.type === "same") {
      inHunk = false;
      ops.push({ type: "same", block: op.block });
    } else {
      if (!inHunk) {
        hunkCount += 1;
        inHunk = true;
      }
      ops.push({ type: op.type, block: op.block, hunkIndex: hunkCount });
    }
  }

  return { ops, hunkCount };
}

function isMultiLineBlock(block: MdBlock): boolean {
  if (block.kind === "code") return (block.lines?.length ?? 1) > 1;
  if (block.kind === "table") return true;
  if (block.kind === "quote") return (block.lines?.length ?? 1) > 1;
  return false;
}

/**
 * Transform block diff ops into clean reading-mode PreviewItems (Crysto · 主界面 · 预览态).
 * Contiguous del+add pairs become "mod" (yellow indicator), remaining adds become "add" (green),
 * and remaining dels become "del" (red). Consecutive unordered list items inside a change
 * collapse into a vertical bar item.
 */
function buildPreviewItems(ops: DiffOp[]): PreviewItem[] {
  const items: PreviewItem[] = [];
  let idx = 0;

  while (idx < ops.length) {
    const op = ops[idx];
    if (op.type === "same") {
      items.push({
        state: "same",
        blocks: [op.block],
        isBar: false,
      });
      idx += 1;
      continue;
    }

    const hunkIndex = op.hunkIndex;
    const dels: MdBlock[] = [];
    const adds: MdBlock[] = [];
    while (idx < ops.length && ops[idx].type !== "same") {
      const cur = ops[idx];
      if (cur.type === "del") dels.push(cur.block);
      else if (cur.type === "add") adds.push(cur.block);
      idx += 1;
    }

    let firstMarked = false;
    const nextHunkIndex = () => {
      if (!firstMarked) {
        firstMarked = true;
        return hunkIndex;
      }
      return undefined;
    };

    // Special case matching Crysto.pen "Preview bullets (mod)":
    // replacing a block with multiple consecutive bullet items renders as a single bar-marked mod group.
    if (
      dels.length === 1 &&
      adds.length > 1 &&
      adds.every((b) => b.kind === "ul")
    ) {
      items.push({
        state: "mod",
        blocks: adds,
        hunkIndex: nextHunkIndex(),
        isBar: true,
      });
      continue;
    }

    const pairCount = Math.min(dels.length, adds.length);
    for (let k = 0; k < pairCount; k++) {
      const block = adds[k];
      items.push({
        state: "mod",
        blocks: [block],
        hunkIndex: nextHunkIndex(),
        isBar: isMultiLineBlock(block),
      });
    }

    for (let k = pairCount; k < adds.length; k++) {
      const block = adds[k];
      items.push({
        state: "add",
        blocks: [block],
        hunkIndex: nextHunkIndex(),
        isBar: isMultiLineBlock(block),
      });
    }

    for (let k = pairCount; k < dels.length; k++) {
      const block = dels[k];
      items.push({
        state: "del",
        blocks: [block],
        hunkIndex: nextHunkIndex(),
        isBar: isMultiLineBlock(block),
      });
    }
  }

  return items;
}

function buildSideBySideRows(
  ops: DiffOp[],
  previewMode: boolean
): SideBySideRow[] {
  const rows: SideBySideRow[] = [];
  let idx = 0;
  while (idx < ops.length) {
    const op = ops[idx];
    if (op.type === "same") {
      rows.push({
        left: { block: op.block, state: "same" },
        right: { block: op.block, state: "same" },
      });
      idx += 1;
      continue;
    }

    const hunkIndex = op.hunkIndex;
    const dels: MdBlock[] = [];
    const adds: MdBlock[] = [];
    while (idx < ops.length && ops[idx].type !== "same") {
      const cur = ops[idx];
      if (cur.type === "del") dels.push(cur.block);
      else if (cur.type === "add") adds.push(cur.block);
      idx += 1;
    }
    const maxLen = Math.max(dels.length, adds.length);
    for (let k = 0; k < maxLen; k++) {
      const isPair = Boolean(dels[k] && adds[k]);
      rows.push({
        left: dels[k]
          ? { block: dels[k], state: previewMode && isPair ? "mod" : "del" }
          : null,
        right: adds[k]
          ? { block: adds[k], state: previewMode && isPair ? "mod" : "add" }
          : null,
        hunkIndex: k === 0 ? hunkIndex : undefined,
      });
    }
  }
  return rows;
}

/**
 * Lightweight inline Markdown renderer: `code`, **bold**, *italic*, ~~strike~~, [label](url)
 */
function renderInline(
  text: string,
  tone: "same" | "del" | "add",
  cleanReading = false
) {
  const tokens: React.ReactNode[] = [];
  const regex =
    /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\*[^*]+\*|\[([^\]]+)\]\(([^)]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith("`")) {
      tokens.push(
        <code
          key={key++}
          className="rounded-[3px] px-[4px] py-[0.5px] font-mono text-[11px]"
          style={{
            backgroundColor: cleanReading
              ? "var(--bg-surface)"
              : tone === "same"
                ? "var(--bg-surface)"
                : "rgba(127,127,127,0.14)",
            color: cleanReading
              ? "var(--text-primary)"
              : tone === "del"
                ? "var(--del)"
                : tone === "add"
                  ? "var(--add)"
                  : "var(--accent-text)",
          }}
        >
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw.startsWith("**") || raw.startsWith("__")) {
      tokens.push(
        <strong key={key++} className="font-semibold">
          {raw.slice(2, -2)}
        </strong>
      );
    } else if (raw.startsWith("~~")) {
      tokens.push(
        <del key={key++} className="opacity-75">
          {raw.slice(2, -2)}
        </del>
      );
    } else if (raw.startsWith("*")) {
      tokens.push(
        <em key={key++} className="italic">
          {raw.slice(1, -1)}
        </em>
      );
    } else if (raw.startsWith("[")) {
      tokens.push(
        <span
          key={key++}
          className="underline decoration-dotted underline-offset-2"
          style={{
            color: cleanReading
              ? "var(--accent-text)"
              : tone === "same"
                ? "var(--accent-text)"
                : tone === "del"
                  ? "var(--del)"
                  : "var(--add)",
          }}
        >
          {match[2]}
        </span>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens.length > 0 ? tokens : text;
}

function renderBlockContent(
  block: MdBlock,
  tone: "same" | "del" | "add",
  cleanReading = false
) {
  const toneColor = cleanReading
    ? undefined
    : tone === "del"
      ? "var(--del-text)"
      : tone === "add"
        ? "var(--add-text)"
        : undefined;

  switch (block.kind) {
    case "h1":
      return (
        <div
          className="py-[8px] text-[20px] font-bold leading-[1.3] tracking-[-0.2px]"
          style={{ color: toneColor ?? "var(--text-primary)" }}
        >
          {renderInline(block.text, tone, cleanReading)}
        </div>
      );
    case "h2":
      return (
        <div
          className="py-[7px] text-[16px] font-bold leading-[1.3] tracking-[-0.2px]"
          style={{ color: toneColor ?? "var(--text-primary)" }}
        >
          {renderInline(block.text, tone, cleanReading)}
        </div>
      );
    case "h3":
      return (
        <div
          className="py-[5px] text-[14px] font-bold leading-[1.3] tracking-[-0.2px]"
          style={{ color: toneColor ?? "var(--text-primary)" }}
        >
          {renderInline(block.text, tone, cleanReading)}
        </div>
      );
    case "h4":
      return (
        <div
          className="py-[4px] text-[13px] font-semibold leading-[1.3]"
          style={{ color: toneColor ?? "var(--text-primary)" }}
        >
          {renderInline(block.text, tone, cleanReading)}
        </div>
      );
    case "ol":
    case "ul":
      return (
        <div
          className="flex items-baseline py-[3px]"
          style={{ paddingLeft: `${(block.indent ?? 0) * 14}px` }}
        >
          <span
            className="w-[26px] shrink-0 pr-[6px] text-right font-mono text-[11px] select-none"
            style={{ color: toneColor ?? "var(--text-tertiary)" }}
          >
            {block.marker}
          </span>
          <span
            className="flex-1 text-[14px] leading-[1.6]"
            style={{ color: toneColor ?? "var(--ink)" }}
          >
            {renderInline(block.text, tone, cleanReading)}
          </span>
        </div>
      );
    case "code":
      return (
        <div className="py-[4px]">
          <pre
            className="m-0 overflow-x-auto rounded-[5px] border px-[10px] py-[7px] font-mono text-[12px] leading-[1.25]"
            style={{
              backgroundColor: cleanReading
                ? "var(--bg-input)"
                : "var(--bg-panel)",
              borderColor: cleanReading
                ? "var(--border-subtle)"
                : tone === "del"
                  ? "var(--del-line)"
                  : tone === "add"
                    ? "var(--add-line)"
                    : "var(--border-subtle)",
              color: toneColor ?? "var(--ink)",
            }}
          >
            <code>{block.text}</code>
          </pre>
        </div>
      );
    case "quote":
      return (
        <div className="py-[4px]">
          <div
            className="border-l-2 pl-[9px] text-[11.5px] leading-[1.5]"
            style={{
              borderColor: toneColor ?? "var(--border-strong)",
              color: toneColor ?? "var(--text-secondary)",
            }}
          >
            {renderInline(block.text, tone, cleanReading)}
          </div>
        </div>
      );
    case "hr":
      return (
        <div className="py-[8px]">
          <hr
            className="border-0 border-t"
            style={{ borderColor: toneColor ?? "var(--border-subtle)" }}
          />
        </div>
      );
    case "table": {
      const rows = (block.lines ?? []).filter(
        (l) => !/^\|?[\s:-]+\|[\s|:-]*$/.test(l)
      );
      return (
        <div className="overflow-x-auto py-[4px]">
          <table
            className="w-full border-collapse text-[11px]"
            style={{ color: toneColor ?? "var(--text-body)" }}
          >
            <tbody>
              {rows.map((r, rIdx) => {
                const cells = r
                  .replace(/^\|/, "")
                  .replace(/\|$/, "")
                  .split("|")
                  .map((c) => c.trim());
                return (
                  <tr
                    key={rIdx}
                    className="border-b"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    {cells.map((cell, cIdx) =>
                      rIdx === 0 ? (
                        <th
                          key={cIdx}
                          className="px-2 py-1 text-left font-semibold"
                        >
                          {renderInline(cell, tone, cleanReading)}
                        </th>
                      ) : (
                        <td key={cIdx} className="px-2 py-1">
                          {renderInline(cell, tone, cleanReading)}
                        </td>
                      )
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }
    case "p":
    default:
      return (
        <div
          className="py-[3px] text-[14px] leading-[1.6]"
          style={{ color: toneColor ?? "var(--ink)" }}
        >
          {renderInline(block.text, tone, cleanReading)}
        </div>
      );
  }
}

function getPreviewIndicatorColor(state: PreviewChangeState): string {
  if (state === "add") return "var(--mark-add)";
  if (state === "mod") return "var(--mark-warn)";
  if (state === "del") return "var(--mark-del)";
  return "transparent";
}

function getPreviewStateLabel(state: PreviewChangeState): string | undefined {
  if (state === "add") return "新增";
  if (state === "mod") return "修改";
  if (state === "del") return "删除";
  return undefined;
}

export interface HunkSummary {
  hunkIndex: number;
  kind: "add" | "mod" | "del";
  title: string;
  removedText: string;
  addedText: string;
}

/**
 * Extract structured hunk summaries (heading context + removed/added text) for ReviewSidebar (Q1Lw9Y).
 */
export function extractHunkSummaries(
  original: string,
  modified: string
): HunkSummary[] {
  const { ops } = computeBlockDiff(original, modified);
  const summaries: HunkSummary[] = [];
  let currentHeading = "";
  let idx = 0;

  while (idx < ops.length) {
    const op = ops[idx];
    if (op.type === "same") {
      if (
        op.block.kind === "h1" ||
        op.block.kind === "h2" ||
        op.block.kind === "h3"
      ) {
        currentHeading = op.block.text;
      }
      idx += 1;
      continue;
    }

    const hunkIndex = op.hunkIndex;
    const dels: MdBlock[] = [];
    const adds: MdBlock[] = [];
    while (idx < ops.length && ops[idx].type !== "same") {
      const cur = ops[idx];
      if (cur.type === "del") dels.push(cur.block);
      else if (cur.type === "add") adds.push(cur.block);
      idx += 1;
    }

    const kind: "add" | "mod" | "del" =
      dels.length > 0 && adds.length > 0
        ? "mod"
        : adds.length > 0
          ? "add"
          : "del";

    const firstHeadingInHunk = [...adds, ...dels].find(
      (b) => b.kind === "h1" || b.kind === "h2" || b.kind === "h3"
    );
    const firstBlock = adds[0] ?? dels[0];
    const snippet = firstBlock?.text
      ? firstBlock.text.slice(0, 18) + (firstBlock.text.length > 18 ? "…" : "")
      : `变更 #${hunkIndex}`;
    const title = firstHeadingInHunk
      ? firstHeadingInHunk.text
      : currentHeading
        ? `${currentHeading} · ${snippet}`
        : snippet;

    summaries.push({
      hunkIndex,
      kind,
      title,
      removedText: dels.map((b) => b.text).filter(Boolean).join("\n"),
      addedText: adds.map((b) => b.text).filter(Boolean).join("\n"),
    });
  }

  return summaries;
}

interface RenderedMarkdownDiffProps {
  original: string;
  modified: string;
  mode: "preview" | "review";
  sideBySide: boolean;
  activeHunk: number;
  onHunkCountChange?: (count: number) => void;
}

export function RenderedMarkdownDiff({
  original,
  modified,
  mode,
  sideBySide,
  activeHunk,
  onHunkCountChange,
}: RenderedMarkdownDiffProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const { ops, hunkCount } = useMemo(
    () => computeBlockDiff(original, modified),
    [original, modified]
  );

  const previewItems = useMemo(
    () => (mode === "preview" && !sideBySide ? buildPreviewItems(ops) : []),
    [mode, sideBySide, ops]
  );

  const sideRows = useMemo(
    () => (sideBySide ? buildSideBySideRows(ops, mode === "preview") : []),
    [sideBySide, ops, mode]
  );

  useEffect(() => {
    onHunkCountChange?.(hunkCount);
  }, [hunkCount, onHunkCountChange]);

  useEffect(() => {
    if (activeHunk <= 0 || !containerRef.current) return;
    const target = containerRef.current.querySelector<HTMLElement>(
      `[data-hunk="${activeHunk}"]`
    );
    target?.scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      block: "center",
    });
  }, [activeHunk, sideBySide, mode]);

  if (ops.length === 0) {
    return (
      <div
        className="flex h-full items-center justify-center text-xs"
        style={{ color: "var(--text-tertiary)" }}
      >
        暂无内容可预览
      </div>
    );
  }

  // Side-by-side layout (both preview & review)
  if (sideBySide) {
    const isPreview = mode === "preview";
    return (
      <div
        ref={containerRef}
        className="h-full w-full overflow-y-auto"
        style={{ backgroundColor: "var(--bg-app)" }}
      >
        <div className="min-h-full pt-[10px] pb-[76px]">
          {sideRows.map((row, idx) => {
            const isActiveHunk =
              row.hunkIndex !== undefined && row.hunkIndex === activeHunk;
            return (
              <div
                key={idx}
                data-hunk={row.hunkIndex}
                className="grid grid-cols-2 border-b border-transparent"
                style={
                  isActiveHunk
                    ? {
                        outline: "1px solid var(--accent-line)",
                        outlineOffset: "-1px",
                      }
                    : undefined
                }
              >
                {/* Left: Original */}
                <div
                  className="flex items-stretch gap-[8px] border-r px-[16px] min-w-0"
                  style={{
                    borderRightColor: "var(--border-subtle)",
                    backgroundColor: isPreview
                      ? "transparent"
                      : row.left?.state === "del"
                        ? "var(--del-bg)"
                        : !row.left
                          ? "var(--bg-surface)"
                          : "transparent",
                    borderLeft: isPreview
                      ? undefined
                      : row.left?.state === "del"
                        ? "2px solid var(--mark-del)"
                        : "2px solid transparent",
                  }}
                >
                  {isPreview && (
                    <div className="flex w-[6px] shrink-0 items-center justify-center">
                      {row.left && row.left.state !== "same" && (
                        <span
                          className="h-[5px] w-[5px] rounded-full"
                          style={{
                            backgroundColor: getPreviewIndicatorColor(
                              row.left.state
                            ),
                          }}
                          title={getPreviewStateLabel(row.left.state)}
                        />
                      )}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    {row.left ? (
                      renderBlockContent(
                        row.left.block,
                        row.left.state === "same" ? "same" : "del",
                        isPreview
                      )
                    ) : (
                      <div className="h-full min-h-[24px]" />
                    )}
                  </div>
                </div>

                {/* Right: Proposed */}
                <div
                  className="flex items-stretch gap-[8px] px-[16px] min-w-0"
                  style={{
                    backgroundColor: isPreview
                      ? "transparent"
                      : row.right?.state === "add"
                        ? "var(--add-bg)"
                        : !row.right
                          ? "var(--bg-surface)"
                          : "transparent",
                    borderLeft: isPreview
                      ? undefined
                      : row.right?.state === "add"
                        ? "2px solid var(--mark-add)"
                        : "2px solid transparent",
                  }}
                >
                  {isPreview && (
                    <div className="flex w-[6px] shrink-0 items-center justify-center">
                      {row.right && row.right.state !== "same" && (
                        <span
                          className="h-[5px] w-[5px] rounded-full"
                          style={{
                            backgroundColor: getPreviewIndicatorColor(
                              row.right.state
                            ),
                          }}
                          title={getPreviewStateLabel(row.right.state)}
                        />
                      )}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    {row.right ? (
                      renderBlockContent(
                        row.right.block,
                        row.right.state === "same" ? "same" : "add",
                        isPreview
                      )
                    ) : (
                      <div className="h-full min-h-[24px]" />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Inline Preview Mode (1:1 Crysto 2.0 "Crysto · 主界面 · 预览态" Doc Flow)
  if (mode === "preview") {
    return (
      <div
        ref={containerRef}
        className="h-full w-full overflow-y-auto"
        style={{ backgroundColor: "var(--bg-app)" }}
      >
        <div className="flex flex-col pt-[12px] pr-[52px] pb-[92px] pl-[42px]">
          {previewItems.map((item, idx) => {
            const isActiveHunk =
              item.hunkIndex !== undefined && item.hunkIndex === activeHunk;
            const indicatorColor = getPreviewIndicatorColor(item.state);
            const stateLabel = getPreviewStateLabel(item.state);

            return (
              <div
                key={idx}
                data-hunk={item.hunkIndex}
                className="flex w-full items-stretch gap-[8px] rounded-[6px] px-[16px] transition-colors"
                style={{
                  backgroundColor: isActiveHunk
                    ? "var(--bg-panel)"
                    : "transparent",
                }}
              >
                {/* Dot Wrap / Bar Wrap (6px gutter) */}
                <div
                  className="flex w-[6px] shrink-0 items-center justify-center"
                  title={stateLabel}
                >
                  {item.state !== "same" &&
                    (item.isBar ? (
                      <span
                        className="my-[5px] w-[3px] self-stretch min-h-[24px] rounded-[2px]"
                        style={{ backgroundColor: indicatorColor }}
                        aria-label={stateLabel}
                      />
                    ) : (
                      <span
                        className="h-[5px] w-[5px] rounded-full"
                        style={{ backgroundColor: indicatorColor }}
                        aria-label={stateLabel}
                      />
                    ))}
                </div>

                {/* Row Body */}
                <div className="min-w-0 flex-1">
                  {item.blocks.length === 1 ? (
                    renderBlockContent(item.blocks[0], "same", true)
                  ) : (
                    <div className="flex flex-col gap-[1px] py-[2px]">
                      {item.blocks.map((blk, bIdx) => (
                        <div key={bIdx}>
                          {renderBlockContent(blk, "same", true)}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Inline Review Diff Mode (1:1 Crysto 2.0 "Crysto · 主界面" Doc Flow)
  let seenHunk = 0;
  return (
    <div
      ref={containerRef}
      className="h-full w-full overflow-y-auto"
      style={{ backgroundColor: "var(--bg-app)" }}
    >
      <div className="flex flex-col pt-[10px] pr-[42px] pb-[92px] pl-[42px]">
        {ops.map((op, idx) => {
          const isFirstOfHunk =
            op.type !== "same" && op.hunkIndex !== seenHunk;
          if (op.type !== "same") {
            seenHunk = op.hunkIndex;
          }
          const isActiveHunk =
            op.type !== "same" && op.hunkIndex === activeHunk;

          const bg =
            op.type === "del"
              ? "var(--del-bg)"
              : op.type === "add"
                ? "var(--add-bg)"
                : "transparent";
          const borderLeftColor =
            op.type === "del"
              ? "var(--mark-del)"
              : op.type === "add"
                ? "var(--mark-add)"
                : "transparent";

          return (
            <div
              key={idx}
              data-hunk={isFirstOfHunk ? op.hunkIndex : undefined}
              className={`w-full px-[14px] transition-colors ${
                op.type !== "same" ? "rounded-r-[6px]" : ""
              }`}
              style={{
                backgroundColor: bg,
                borderLeft: `2px solid ${borderLeftColor}`,
                boxShadow: isActiveHunk
                  ? "inset 0 0 0 1px var(--accent-line)"
                  : undefined,
              }}
            >
              {renderBlockContent(op.block, op.type, false)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
