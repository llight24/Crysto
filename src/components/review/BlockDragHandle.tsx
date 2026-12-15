import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import {
  AlignLeft,
  ArrowLeftRight,
  CheckSquare,
  ChevronRight,
  Code2,
  Copy,
  FileText,
  GripVertical,
  Link2,
  List,
  ListOrdered,
  Plus,
  Quote,
  Trash2,
} from "lucide-react";

interface BlockDragHandleProps {
  editor: Editor | null;
  containerRef: React.RefObject<HTMLDivElement | null>;
  editable: boolean;
  sourcePath?: string;
}

interface ResolvedBlock {
  pos: number;
  node: ProseMirrorNode;
  dom: HTMLElement;
  /** Position of the parent container node (0 for doc root) */
  parentPos: number;
  /** Type name of the parent container ("doc" | "orderedList" | "bulletList" | "taskList" | "blockquote") */
  parentType: string;
  /** Child index within its immediate parent container */
  siblingIndex: number;
}

interface HoveredBlock {
  pos: number;
  nodeSize: number;
  parentPos: number;
  parentType: string;
  siblingIndex: number;
  handleLeft: number;
  handleTop: number;
  blockRect: DOMRect;
  editorRect: DOMRect;
}

interface DropIndicator {
  top: number;
  left: number;
  width: number;
  targetPos: number;
  targetParentPos: number;
  targetParentType: string;
  targetSiblingIndex: number;
}

const LIST_CONTAINER_TYPES = new Set([
  "orderedList",
  "bulletList",
  "taskList",
]);

function collectEditableBlocks(editor: Editor): ResolvedBlock[] {
  const blocks: ResolvedBlock[] = [];
  const doc = editor.state.doc;

  const walk = (
    parentNode: ProseMirrorNode,
    contentStartPos: number,
    parentNodePos: number,
    parentType: string
  ) => {
    let siblingIndex = 0;
    parentNode.forEach((child, offset) => {
      const pos = contentStartPos + offset;
      const type = child.type.name;
      const currentSiblingIdx = siblingIndex;
      siblingIndex += 1;

      // Descend into list containers so every listItem / taskItem gets its own handle
      if (LIST_CONTAINER_TYPES.has(type)) {
        walk(child, pos + 1, pos, type);
        return;
      }

      // Descend into blockquote when it has multiple child blocks so each paragraph gets its own handle
      if (type === "blockquote" && child.childCount > 1) {
        walk(child, pos + 1, pos, type);
        return;
      }

      const dom = editor.view.nodeDOM(pos) as HTMLElement | null;
      if (dom && dom.nodeType === Node.ELEMENT_NODE) {
        blocks.push({
          pos,
          node: child,
          dom,
          parentPos: parentNodePos,
          parentType,
          siblingIndex: currentSiblingIdx,
        });
      }

      // If a listItem/taskItem contains nested lists, also expose those nested list items
      if (type === "listItem" || type === "taskItem") {
        child.forEach((grandChild, gOffset) => {
          const gType = grandChild.type.name;
          if (LIST_CONTAINER_TYPES.has(gType)) {
            const gPos = pos + 1 + gOffset;
            walk(grandChild, gPos + 1, gPos, gType);
          }
        });
      }
    });
  };

  walk(doc, 0, 0, "doc");
  return blocks;
}

function serializeNodeToMarkdown(
  node: ProseMirrorNode,
  parentType?: string,
  siblingIndex = 0
): string {
  const type = node.type.name;
  const text = node.textContent;
  if (type === "heading") {
    const level = Math.max(1, Math.min(6, Number(node.attrs?.level) || 1));
    return `${"#".repeat(level)} ${text}`;
  }
  if (type === "codeBlock") {
    const lang = String(node.attrs?.language || "");
    return `\`\`\`${lang}\n${text}\n\`\`\``;
  }
  if (type === "blockquote") {
    return text
      .split("\n")
      .map((l) => `> ${l}`)
      .join("\n");
  }
  if (type === "listItem") {
    if (parentType === "orderedList") {
      return `${siblingIndex + 1}. ${text}`;
    }
    return `- ${text}`;
  }
  if (type === "taskItem") {
    const checked = Boolean(node.attrs?.checked);
    return `- [${checked ? "x" : " "}] ${text}`;
  }
  if (type === "bulletList") {
    const lines: string[] = [];
    node.forEach((child) => {
      lines.push(`- ${child.textContent}`);
    });
    return lines.join("\n");
  }
  if (type === "orderedList") {
    const lines: string[] = [];
    let i = 1;
    node.forEach((child) => {
      lines.push(`${i}. ${child.textContent}`);
      i += 1;
    });
    return lines.join("\n");
  }
  if (type === "taskList") {
    const lines: string[] = [];
    node.forEach((child) => {
      const checked = Boolean(child.attrs?.checked);
      lines.push(`- [${checked ? "x" : " "}] ${child.textContent}`);
    });
    return lines.join("\n");
  }
  if (type === "horizontalRule") {
    return "---";
  }
  return text;
}

export function BlockDragHandle({
  editor,
  containerRef,
  editable,
  sourcePath,
}: BlockDragHandleProps) {
  const [hovered, setHovered] = useState<HoveredBlock | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [turnIntoOpen, setTurnIntoOpen] = useState(false);
  const [menuCoords, setMenuCoords] = useState<{ left: number; top: number } | null>(
    null
  );
  const [subSide, setSubSide] = useState<"right" | "left">("right");
  const [isDragging, setIsDragging] = useState(false);
  const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);

  const handleBtnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const hoveredRef = useRef<HoveredBlock | null>(null);
  hoveredRef.current = hovered;
  const menuOpenRef = useRef(menuOpen);
  menuOpenRef.current = menuOpen;
  const draggingRef = useRef(false);
  const suppressClickRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastText(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastText(null);
      toastTimerRef.current = null;
    }, 1500);
  }, []);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    setTurnIntoOpen(false);
  }, []);

  // Resolve the most specific logical block under clientY (including individual list items)
  const resolveBlockAtPoint = useCallback(
    (clientX: number, clientY: number): HoveredBlock | null => {
      if (!editor || !editable || editor.isDestroyed) return null;
      const pmDom = editor.view.dom as HTMLElement;
      const editorRect = pmDom.getBoundingClientRect();

      // Only activate when hovering over a block or its left gutter
      if (
        clientX < editorRect.left - 36 ||
        clientX > editorRect.right + 8 ||
        clientY < editorRect.top - 4 ||
        clientY > editorRect.bottom + 4
      ) {
        return null;
      }

      const blocks = collectEditableBlocks(editor);
      if (blocks.length === 0) return null;

      // Search from last to first so nested child list items take priority over parent list items
      let matched: ResolvedBlock | null = null;
      for (let i = blocks.length - 1; i >= 0; i--) {
        const b = blocks[i];
        const rect = b.dom.getBoundingClientRect();
        if (rect.height === 0) continue;
        if (clientY >= rect.top - 3 && clientY <= rect.bottom + 3) {
          matched = b;
          break;
        }
      }

      if (!matched) return null;

      const blockRect = matched.dom.getBoundingClientRect();
      const handleLeft = Math.max(8, Math.round(editorRect.left - 28));
      // Align handle to the first line of the block (even if the block wraps into multiple visual lines)
      const firstLineHeight = Math.min(blockRect.height, 26);
      const handleTop = Math.round(
        blockRect.top + Math.max(0, (firstLineHeight - 22) / 2)
      );

      return {
        pos: matched.pos,
        nodeSize: matched.node.nodeSize,
        parentPos: matched.parentPos,
        parentType: matched.parentType,
        siblingIndex: matched.siblingIndex,
        handleLeft,
        handleTop,
        blockRect,
        editorRect,
      };
    },
    [editor, editable]
  );

  // Track mouse movement over editor paragraphs/blocks
  useEffect(() => {
    if (!editable || !editor) {
      setHovered(null);
      closeMenu();
      return;
    }

    const onMouseMove = (e: MouseEvent) => {
      if (draggingRef.current || menuOpenRef.current) return;

      const target = e.target as Node | null;
      if (handleBtnRef.current && target && handleBtnRef.current.contains(target)) {
        return;
      }

      const container = containerRef.current;
      if (!container) return;
      const cRect = container.getBoundingClientRect();
      const insideExpandedBounds =
        e.clientX >= cRect.left - 40 &&
        e.clientX <= cRect.right + 12 &&
        e.clientY >= cRect.top - 8 &&
        e.clientY <= cRect.bottom + 8;

      if (!insideExpandedBounds) {
        if (hoveredRef.current) setHovered(null);
        return;
      }

      const next = resolveBlockAtPoint(e.clientX, e.clientY);
      if (next) {
        setHovered((prev) => {
          if (
            prev &&
            prev.pos === next.pos &&
            prev.handleLeft === next.handleLeft &&
            prev.handleTop === next.handleTop
          ) {
            return prev;
          }
          return next;
        });
      } else if (hoveredRef.current) {
        setHovered(null);
      }
    };

    const onScroll = () => {
      if (menuOpenRef.current) {
        closeMenu();
      }
      if (!draggingRef.current) {
        setHovered(null);
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [editable, editor, containerRef, resolveBlockAtPoint, closeMenu]);

  // Align context menu directly to the drag handle
  useLayoutEffect(() => {
    if (!menuOpen || !hovered) {
      setMenuCoords(null);
      return;
    }
    const handleRect = handleBtnRef.current?.getBoundingClientRect();
    const anchorLeft = handleRect ? handleRect.left : hovered.handleLeft;
    const anchorTop = handleRect ? handleRect.top : hovered.handleTop;
    const anchorBottom = handleRect ? handleRect.bottom : hovered.handleTop + 22;

    const menuW = 212;
    const menuH = menuRef.current?.getBoundingClientRect().height || 246;
    const pad = 10;

    let left = anchorLeft;
    if (left + menuW > window.innerWidth - pad) {
      left = window.innerWidth - menuW - pad;
    }
    if (left < pad) left = pad;

    let top = anchorBottom + 6;
    if (top + menuH > window.innerHeight - pad) {
      top = Math.max(pad, anchorTop - menuH - 6);
    }

    setSubSide(left + menuW + 172 > window.innerWidth - pad ? "left" : "right");
    setMenuCoords({ left: Math.round(left), top: Math.round(top) });
  }, [menuOpen, hovered]);

  // Close menu on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        handleBtnRef.current?.contains(target)
      ) {
        return;
      }
      closeMenu();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeMenu();
      }
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [menuOpen, closeMenu]);

  // Block drag-to-reorder via pointer events (supports both top-level blocks and list items)
  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !editor || !hovered) return;
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const sourceBlock = hovered;
    let activeDrag = false;
    let latestIndicator: DropIndicator | null = null;

    const pmDom = editor.view.dom as HTMLElement;

    const computeDropTarget = (clientY: number): DropIndicator | null => {
      const allBlocks = collectEditableBlocks(editor);
      // Prefer reordering within the same parent container (e.g., list items within their list, or top-level blocks within doc)
      const siblings = allBlocks.filter(
        (b) => b.parentPos === sourceBlock.parentPos
      );
      if (siblings.length === 0) return null;

      const edRect = pmDom.getBoundingClientRect();
      let targetSiblingIndex = siblings.length;
      const lastSibling = siblings[siblings.length - 1];
      let lineTop = lastSibling.dom.getBoundingClientRect().bottom;
      let targetPos = lastSibling.pos + lastSibling.node.nodeSize;

      for (let i = 0; i < siblings.length; i++) {
        const b = siblings[i];
        const r = b.dom.getBoundingClientRect();
        const midY = r.top + r.height / 2;
        if (clientY < midY) {
          targetSiblingIndex = i;
          lineTop = r.top;
          targetPos = b.pos;
          break;
        }
      }

      const firstRect = siblings[0].dom.getBoundingClientRect();
      const left =
        sourceBlock.parentType === "doc" ? edRect.left : firstRect.left;
      const width =
        sourceBlock.parentType === "doc"
          ? edRect.width
          : edRect.right - firstRect.left;

      return {
        top: Math.round(lineTop),
        left: Math.round(left),
        width: Math.max(80, Math.round(width)),
        targetPos,
        targetParentPos: sourceBlock.parentPos,
        targetParentType: sourceBlock.parentType,
        targetSiblingIndex,
      };
    };

    const onMove = (ev: PointerEvent) => {
      if (!activeDrag) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
        activeDrag = true;
        draggingRef.current = true;
        suppressClickRef.current = true;
        closeMenu();
        setIsDragging(true);
        document.body.style.cursor = "grabbing";
      }

      const ind = computeDropTarget(ev.clientY);
      latestIndicator = ind;
      setDropIndicator(ind);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);

      if (activeDrag) {
        document.body.style.cursor = "";
        draggingRef.current = false;
        setIsDragging(false);
        setDropIndicator(null);

        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);

        const ind = latestIndicator;
        if (
          ind &&
          ind.targetSiblingIndex !== sourceBlock.siblingIndex &&
          ind.targetSiblingIndex !== sourceBlock.siblingIndex + 1
        ) {
          const { state } = editor;
          const node = state.doc.nodeAt(sourceBlock.pos);
          if (node) {
            const tr = state.tr;
            if (ind.targetPos > sourceBlock.pos) {
              tr.insert(ind.targetPos, node);
              tr.delete(sourceBlock.pos, sourceBlock.pos + node.nodeSize);
            } else {
              tr.delete(sourceBlock.pos, sourceBlock.pos + node.nodeSize);
              tr.insert(ind.targetPos, node);
            }
            editor.view.dispatch(tr.scrollIntoView());
            editor.commands.focus();
          }
        }
        setHovered(null);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // Block actions
  const runDelete = () => {
    if (!editor || !hovered) return;
    const { state } = editor;
    const node = state.doc.nodeAt(hovered.pos);
    if (!node) return;

    // If deleting the only remaining item in a list or blockquote, delete the whole container
    if (hovered.parentType !== "doc") {
      const parentNode = state.doc.nodeAt(hovered.parentPos);
      if (parentNode && parentNode.childCount <= 1) {
        const tr = state.tr.delete(
          hovered.parentPos,
          hovered.parentPos + parentNode.nodeSize
        );
        editor.view.dispatch(tr);
        editor.commands.focus();
        closeMenu();
        setHovered(null);
        return;
      }
    }

    const tr = state.tr.delete(hovered.pos, hovered.pos + node.nodeSize);
    editor.view.dispatch(tr);
    editor.commands.focus();
    closeMenu();
    setHovered(null);
  };

  const runDuplicate = () => {
    if (!editor || !hovered) return;
    const node = editor.state.doc.nodeAt(hovered.pos);
    if (!node) return;
    const insertPos = hovered.pos + node.nodeSize;
    const tr = editor.state.tr.insert(insertPos, node.copy(node.content));
    editor.view.dispatch(tr);
    editor.commands.focus();
    closeMenu();
  };

  const runInsertEmptyBelow = () => {
    if (!editor || !hovered) return;
    const { state } = editor;
    const node = state.doc.nodeAt(hovered.pos);
    if (!node) return;
    const insertPos = hovered.pos + node.nodeSize;

    // For list items, insert a new empty sibling list item; otherwise insert an empty paragraph
    const emptyNode =
      node.type.name === "listItem" || node.type.name === "taskItem"
        ? node.type.createAndFill()
        : state.schema.nodes.paragraph?.create();
    if (!emptyNode) return;

    const tr = state.tr.insert(insertPos, emptyNode);
    editor.view.dispatch(tr);
    const caretPos =
      node.type.name === "listItem" || node.type.name === "taskItem"
        ? insertPos + 2
        : insertPos + 1;
    editor
      .chain()
      .focus()
      .setTextSelection(Math.min(caretPos, editor.state.doc.content.size))
      .run();
    closeMenu();
  };

  const runCopyBlockLink = async () => {
    if (!editor || !hovered) return;
    const node = editor.state.doc.nodeAt(hovered.pos);
    const snippet = (node?.textContent || "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 32);
    const noteStem = sourcePath
      ? sourcePath.replace(/\.md$/i, "")
      : "当前笔记";
    const link = snippet ? `[[${noteStem}#${snippet}]]` : `[[${noteStem}]]`;
    try {
      await navigator.clipboard.writeText(link);
      showToast("已复制块链接");
    } catch {
      // ignore
    }
    closeMenu();
  };

  const runCopyMarkdown = async () => {
    if (!editor || !hovered) return;
    const node = editor.state.doc.nodeAt(hovered.pos);
    if (!node) return;
    const md = serializeNodeToMarkdown(
      node,
      hovered.parentType,
      hovered.siblingIndex
    );
    try {
      await navigator.clipboard.writeText(md);
      showToast("已复制 Markdown");
    } catch {
      // ignore
    }
    closeMenu();
  };

  const runTurnInto = (
    target:
      | "paragraph"
      | "h1"
      | "h2"
      | "h3"
      | "h4"
      | "h5"
      | "orderedList"
      | "bulletList"
      | "taskList"
      | "blockquote"
      | "codeBlock"
  ) => {
    if (!editor || !hovered) return;
    const node = editor.state.doc.nodeAt(hovered.pos);
    if (!node) return;

    // For listItem/taskItem, step into its inner textblock (+2)
    const offsetInside =
      node.type.name === "listItem" || node.type.name === "taskItem" ? 2 : 1;
    const insidePos = Math.min(
      hovered.pos + offsetInside,
      editor.state.doc.content.size
    );
    const chain = editor.chain().focus().setTextSelection(insidePos);

    switch (target) {
      case "paragraph":
        chain.clearNodes().setParagraph().run();
        break;
      case "h1":
        chain.clearNodes().setHeading({ level: 1 }).run();
        break;
      case "h2":
        chain.clearNodes().setHeading({ level: 2 }).run();
        break;
      case "h3":
        chain.clearNodes().setHeading({ level: 3 }).run();
        break;
      case "h4":
        chain.clearNodes().setHeading({ level: 4 }).run();
        break;
      case "h5":
        chain.clearNodes().setHeading({ level: 5 }).run();
        break;
      case "orderedList":
        chain.clearNodes().toggleOrderedList().run();
        break;
      case "bulletList":
        chain.clearNodes().toggleBulletList().run();
        break;
      case "taskList":
        chain.clearNodes().toggleTaskList().run();
        break;
      case "blockquote":
        chain.clearNodes().toggleBlockquote().run();
        break;
      case "codeBlock":
        chain.clearNodes().setCodeBlock().run();
        break;
    }
    closeMenu();
  };

  if (!editable || !editor) return null;

  return (
    <>
      {/* Single Drag Handle Button (shown ONLY when hovering a block or menu is open; NO '+' button) */}
      {hovered &&
        createPortal(
          <button
            ref={handleBtnRef}
            type="button"
            aria-label="拖拽或右键操作块"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title="拖动排序 · 右键或点击打开块菜单"
            onPointerDown={handlePointerDown}
            onClick={(e) => {
              e.stopPropagation();
              if (suppressClickRef.current) return;
              setMenuOpen((v) => !v);
              setTurnIntoOpen(false);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setMenuOpen(true);
              setTurnIntoOpen(false);
            }}
            className="fixed z-40 inline-flex h-[22px] w-[22px] items-center justify-center rounded-[6px] select-none transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              left: `${hovered.handleLeft}px`,
              top: `${hovered.handleTop}px`,
              backgroundColor: menuOpen ? "var(--bg-hover)" : "transparent",
              color: menuOpen ? "var(--text-primary)" : "var(--text-tertiary)",
              cursor: isDragging ? "grabbing" : "grab",
            }}
          >
            <GripVertical className="h-[15px] w-[15px]" aria-hidden="true" />
          </button>,
          document.body
        )}

      {/* Horizontal Drop Indicator Line while dragging a block */}
      {dropIndicator &&
        createPortal(
          <div
            className="pointer-events-none fixed z-50 flex items-center"
            style={{
              left: `${dropIndicator.left}px`,
              top: `${dropIndicator.top - 1}px`,
              width: `${dropIndicator.width}px`,
            }}
          >
            <span
              className="h-[6px] w-[6px] -ml-[3px] rounded-full shrink-0"
              style={{ backgroundColor: "var(--accent)" }}
            />
            <span
              className="h-[2px] flex-1 rounded-full"
              style={{ backgroundColor: "var(--accent)" }}
            />
          </div>,
          document.body
        )}

      {/* Right-Click / Click Context Menu aligned to Drag Handle + '转换为' Submenu */}
      {menuOpen &&
        hovered &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="块操作菜单"
            className="crysto-menu fixed z-50 flex items-start gap-[6px] select-none"
            style={{
              left: menuCoords ? `${menuCoords.left}px` : "-9999px",
              top: menuCoords ? `${menuCoords.top}px` : "-9999px",
              visibility: menuCoords ? "visible" : "hidden",
              flexDirection: subSide === "left" ? "row-reverse" : "row",
            }}
          >
            {/* Main Menu */}
            <div
              className="flex w-[212px] flex-col gap-[2px] rounded-[14px] border p-[6px]"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-default)",
                boxShadow: "var(--shadow-popover)",
              }}
            >
              <button
                type="button"
                role="menuitem"
                onMouseEnter={() => setTurnIntoOpen(false)}
                onClick={runDelete}
                className="flex w-full items-center justify-between rounded-[10px] px-[10px] py-[7px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: "var(--text-primary)" }}
              >
                <span className="inline-flex items-center gap-[10px]">
                  <Trash2
                    className="h-[15px] w-[15px] shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  <span className="text-[13.5px] leading-[20px]">删除</span>
                </span>
                <span
                  className="font-mono text-[11px]"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  Del
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onMouseEnter={() => setTurnIntoOpen(false)}
                onClick={runDuplicate}
                className="flex w-full items-center justify-between rounded-[10px] px-[10px] py-[7px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: "var(--text-primary)" }}
              >
                <span className="inline-flex items-center gap-[10px]">
                  <Copy
                    className="h-[15px] w-[15px] shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  <span className="text-[13.5px] leading-[20px]">创建副本</span>
                </span>
                <span
                  className="font-mono text-[11px]"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  Ctrl+D
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                aria-haspopup="menu"
                aria-expanded={turnIntoOpen}
                onMouseEnter={() => setTurnIntoOpen(true)}
                onClick={() => setTurnIntoOpen((v) => !v)}
                className="flex w-full items-center justify-between rounded-[10px] px-[10px] py-[7px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: turnIntoOpen
                    ? "var(--bg-hover)"
                    : undefined,
                  color: "var(--text-primary)",
                }}
              >
                <span className="inline-flex items-center gap-[10px]">
                  <ArrowLeftRight
                    className="h-[15px] w-[15px] shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  <span className="text-[13.5px] leading-[20px]">转换为</span>
                </span>
                <ChevronRight
                  className="h-[15px] w-[15px] shrink-0"
                  style={{ color: "var(--text-secondary)" }}
                />
              </button>

              <button
                type="button"
                role="menuitem"
                onMouseEnter={() => setTurnIntoOpen(false)}
                onClick={() => void runCopyBlockLink()}
                className="flex w-full items-center gap-[10px] rounded-[10px] px-[10px] py-[7px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: "var(--text-primary)" }}
              >
                <Link2
                  className="h-[15px] w-[15px] shrink-0"
                  style={{ color: "var(--text-secondary)" }}
                />
                <span className="text-[13.5px] leading-[20px]">生成块链接</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onMouseEnter={() => setTurnIntoOpen(false)}
                onClick={() => void runCopyMarkdown()}
                className="flex w-full items-center gap-[10px] rounded-[10px] px-[10px] py-[7px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: "var(--text-primary)" }}
              >
                <FileText
                  className="h-[15px] w-[15px] shrink-0"
                  style={{ color: "var(--text-secondary)" }}
                />
                <span className="text-[13.5px] leading-[20px]">
                  复制为 Markdown
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onMouseEnter={() => setTurnIntoOpen(false)}
                onClick={runInsertEmptyBelow}
                className="flex w-full items-center gap-[10px] rounded-[10px] px-[10px] py-[7px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: "var(--text-primary)" }}
              >
                <Plus
                  className="h-[15px] w-[15px] shrink-0"
                  style={{ color: "var(--text-secondary)" }}
                />
                <span className="text-[13.5px] leading-[20px]">
                  在下方插入空行
                </span>
              </button>
            </div>

            {/* '转换为' Submenu */}
            {turnIntoOpen && (
              <div
                role="menu"
                aria-label="转换为块类型"
                className="flex w-[160px] flex-col gap-[2px] rounded-[14px] border p-[6px]"
                style={{
                  backgroundColor: "var(--bg-elevated)",
                  borderColor: "var(--border-default)",
                  boxShadow: "var(--shadow-popover)",
                }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runTurnInto("paragraph")}
                  className="flex w-full items-center gap-[10px] rounded-[8px] px-[10px] py-[5px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: "var(--text-primary)" }}
                >
                  <AlignLeft
                    className="h-[14px] w-[18px] shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  <span className="text-[13px] leading-[19px]">段落</span>
                </button>

                {(["h1", "h2", "h3", "h4", "h5"] as const).map((h, i) => (
                  <button
                    key={h}
                    type="button"
                    role="menuitem"
                    onClick={() => runTurnInto(h)}
                    className="flex w-full items-center gap-[10px] rounded-[8px] px-[10px] py-[5px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                    style={{ color: "var(--text-primary)" }}
                  >
                    <span
                      className="w-[18px] shrink-0 text-center font-mono text-[11px] font-semibold"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      H{i + 1}
                    </span>
                    <span className="text-[13px] leading-[19px]">
                      标题{i + 1}
                    </span>
                  </button>
                ))}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runTurnInto("orderedList")}
                  className="flex w-full items-center gap-[10px] rounded-[8px] px-[10px] py-[5px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: "var(--text-primary)" }}
                >
                  <ListOrdered
                    className="h-[14px] w-[18px] shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  <span className="text-[13px] leading-[19px]">有序列表</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runTurnInto("bulletList")}
                  className="flex w-full items-center gap-[10px] rounded-[8px] px-[10px] py-[5px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: "var(--text-primary)" }}
                >
                  <List
                    className="h-[14px] w-[18px] shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  <span className="text-[13px] leading-[19px]">无序列表</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runTurnInto("taskList")}
                  className="flex w-full items-center gap-[10px] rounded-[8px] px-[10px] py-[5px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: "var(--text-primary)" }}
                >
                  <CheckSquare
                    className="h-[14px] w-[18px] shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  <span className="text-[13px] leading-[19px]">待办</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runTurnInto("blockquote")}
                  className="flex w-full items-center gap-[10px] rounded-[8px] px-[10px] py-[5px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: "var(--text-primary)" }}
                >
                  <Quote
                    className="h-[14px] w-[18px] shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  <span className="text-[13px] leading-[19px]">引用</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runTurnInto("codeBlock")}
                  className="flex w-full items-center gap-[10px] rounded-[8px] px-[10px] py-[5px] text-left cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ color: "var(--text-primary)" }}
                >
                  <Code2
                    className="h-[14px] w-[18px] shrink-0"
                    style={{ color: "var(--text-secondary)" }}
                  />
                  <span className="text-[13px] leading-[19px]">代码</span>
                </button>
              </div>
            )}
          </div>,
          document.body
        )}

      {/* Brief copy toast */}
      {toastText &&
        createPortal(
          <div
            className="pointer-events-none fixed bottom-[28px] left-1/2 z-[9999] -translate-x-1/2 rounded-full border px-[14px] py-[6px] text-[12px] font-medium"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-default)",
              color: "var(--text-primary)",
              boxShadow: "var(--shadow-popover)",
            }}
          >
            {toastText}
          </div>,
          document.body
        )}
    </>
  );
}
