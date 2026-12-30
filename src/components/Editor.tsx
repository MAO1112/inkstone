import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import Vditor from 'vditor';
import { api } from '../lib/api';
import type {
  AiSettings,
  AiStatusPayload,
  EditorContext,
  EditorMode,
  OutlineItem,
} from '../lib/types';

export interface EditorHandle {
  getValue(): string;
  setValue(value: string, clearStack?: boolean): void;
  insertValue(value: string): void;
  focus(): void;
  getContext(): EditorContext | null;
  getPreviewContext(): EditorContext | null;
  getInstructionContext(): EditorContext | null;
  triggerCompletion(manual?: boolean): void;
  scrollToHeading(index: number): void;
}

interface EditorProps {
  initialValue: string;
  mode: EditorMode;
  isDark: boolean;
  title: string;
  aiSettings: AiSettings;
  aiConfigured: boolean;
  aiRevision: number;
  onInput: (value: string) => void;
  onOutlineChange: (outline: OutlineItem[]) => void;
  onAiStatus?: (status: AiStatusPayload) => void;
  onError: (message: string, manual: boolean) => void;
  onReady: () => void;
}

interface GhostState {
  text: string;
  left: number;
  top: number;
  height: number;
}

const BLOCK_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'BLOCKQUOTE',
  'PRE',
  'TD',
  'TH',
  'DD',
  'DT',
  'FIGCAPTION',
]);

function stripZeroWidth(value: string): string {
  return value.replace(/\u200b/g, '');
}

function findBlockElement(node: Node | null, root: HTMLElement): HTMLElement | null {
  let element = node instanceof HTMLElement ? node : node?.parentElement || null;
  while (element && element !== root) {
    if (element.classList && element.classList.contains('vditor-ir__node')) return element;
    if (BLOCK_TAGS.has(element.tagName)) return element;
    element = element.parentElement;
  }
  return null;
}

function modeRoot(vditor: Vditor, mode: EditorMode): HTMLElement | null {
  const inner = (vditor as unknown as { vditor?: any }).vditor;
  if (!inner) return null;
  if (mode === 'sv') return (inner.sv?.element as HTMLElement) || null;
  if (mode === 'wysiwyg') return (inner.wysiwyg?.element as HTMLElement) || null;
  return (inner.ir?.element as HTMLElement) || null;
}

function ghostPreview(text: string): string {
  const flat = text.replace(/\r?\n/g, ' ↵ ');
  return flat.length > 170 ? `${flat.slice(0, 170)}…` : flat;
}

function limitBefore(value: string, count: number): string {
  if (!count || count <= 0) return '';
  return value.length <= count ? value : value.slice(-count);
}

function limitAfter(value: string, count: number): string {
  if (!count || count <= 0) return '';
  return value.length <= count ? value : value.slice(0, count);
}

export const Editor = forwardRef<EditorHandle, EditorProps>(function Editor(
  {
    initialValue,
    mode,
    isDark,
    title,
    aiSettings,
    aiConfigured,
    aiRevision,
    onInput,
    onOutlineChange,
    onAiStatus,
    onError,
    onReady,
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const vditorRef = useRef<Vditor | null>(null);
  const readyRef = useRef(false);
  const valueRef = useRef(initialValue);
  const modeRef = useRef(mode);
  const isDarkRef = useRef(isDark);
  const titleRef = useRef(title);
  const aiSettingsRef = useRef(aiSettings);
  const aiConfiguredRef = useRef(aiConfigured);
  const callbacksRef = useRef({
    onInput,
    onOutlineChange,
    onAiStatus: onAiStatus ?? (() => {}),
    onError,
    onReady,
  });
  const lastContextRef = useRef<EditorContext | null>(null);
  const lastSelectionContextRef = useRef<EditorContext | null>(null);

  const ghostTextRef = useRef('');
  const [ghost, setGhost] = useState<GhostState | null>(null);
  const requestSeqRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);
  const autoTimerRef = useRef<number | null>(null);
  const outlineTimerRef = useRef<number | null>(null);
  const programmaticValueRef = useRef<string | null>(initialValue);
  const programmaticTimerRef = useRef<number | null>(null);
  const composingRef = useRef(false);
  const suppressNextAutoRef = useRef(false);
  const suppressAutoTimerRef = useRef<number | null>(null);
  const acceptedAtRef = useRef(0);
  const autoBlockedUntilRef = useRef(0);
  const lastAutoErrorAtRef = useRef(0);
  const outlineSignatureRef = useRef('');

  modeRef.current = mode;
  isDarkRef.current = isDark;
  titleRef.current = title;
  aiSettingsRef.current = aiSettings;
  aiConfiguredRef.current = aiConfigured;
  callbacksRef.current = {
    onInput,
    onOutlineChange,
    onAiStatus: onAiStatus ?? (() => {}),
    onError,
    onReady,
  };

  const hideGhostInternal = useCallback(() => {
    ghostTextRef.current = '';
    setGhost(null);
  }, []);

  const cancelAutoTimer = useCallback(() => {
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
  }, []);

  const abortInFlight = useCallback(() => {
    requestSeqRef.current += 1;
    if (controllerRef.current) {
      controllerRef.current.abort();
      controllerRef.current = null;
    }
  }, []);

  const setOutlineSignature = useCallback((items: OutlineItem[]) => {
    const signature = items.map((item) => `${item.level}:${item.text}`).join('|');
    if (signature === outlineSignatureRef.current) return;
    outlineSignatureRef.current = signature;
    callbacksRef.current.onOutlineChange(items);
  }, []);

  const computeOutline = useCallback(() => {
    const v = vditorRef.current;
    if (!v) {
      setOutlineSignature([]);
      return;
    }
    const currentMode = modeRef.current;
    const items: OutlineItem[] = [];
    if (currentMode === 'sv') {
      const textarea = (v as unknown as { vditor?: any }).vditor?.sv?.element as HTMLTextAreaElement | undefined;
      const source = textarea?.value ?? valueRef.current;
      let inFence = false;
      let index = 0;
      for (const line of source.split(/\r?\n/)) {
        if (/^\s*(```|~~~)/.test(line)) {
          inFence = !inFence;
          continue;
        }
        if (inFence) continue;
        const match = line.match(/^(#{1,6})\s+(.*)$/);
        if (match) {
          items.push({
            level: match[1].length,
            text: match[2].replace(/#+\s*$/, '').trim(),
            index,
          });
          index += 1;
        }
      }
    } else {
      const root = modeRoot(v, currentMode);
      if (root) {
        const headings = root.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6');
        let index = 0;
        headings.forEach((heading) => {
          let text = stripZeroWidth(heading.textContent || '').trim();
          text = text.replace(/^#{1,6}\s*/, '').trim();
          items.push({ level: Number(heading.tagName.slice(1)), text, index });
          index += 1;
        });
      }
    }
    setOutlineSignature(items);
  }, [setOutlineSignature]);

  const scheduleOutlineUpdate = useCallback(() => {
    if (outlineTimerRef.current !== null) window.clearTimeout(outlineTimerRef.current);
    outlineTimerRef.current = window.setTimeout(() => {
      outlineTimerRef.current = null;
      computeOutline();
    }, 180);
  }, [computeOutline]);

  const getContext = useCallback((): EditorContext | null => {
    const v = vditorRef.current;
    if (!v) return null;
    const currentMode = modeRef.current;
    const currentTitle = titleRef.current || '未命名';

    if (currentMode === 'sv') {
      const textarea = (v as unknown as { vditor?: any }).vditor?.sv?.element as HTMLTextAreaElement | undefined;
      if (!textarea) return null;
      const start = textarea.selectionStart ?? 0;
      const end = textarea.selectionEnd ?? start;
      const value = textarea.value;
      const before = stripZeroWidth(value.slice(0, start));
      const after = stripZeroWidth(value.slice(end));
      const restOfLine = after.split(/\r?\n/, 1)[0] || '';
      return {
        before,
        after,
        title: currentTitle,
        selection: start === end ? '' : stripZeroWidth(value.slice(start, end)),
        atBlockEnd: restOfLine.trim().length === 0,
        collapsed: start === end,
      };
    }

    const root = modeRoot(v, currentMode);
    if (!root) return null;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;

    const beforeRange = document.createRange();
    beforeRange.selectNodeContents(root);
    beforeRange.setEnd(range.startContainer, range.startOffset);
    const afterRange = document.createRange();
    afterRange.selectNodeContents(root);
    afterRange.setStart(range.endContainer, range.endOffset);

    const before = stripZeroWidth(beforeRange.toString());
    const after = stripZeroWidth(afterRange.toString());
    const collapsed = range.collapsed;
    let atBlockEnd = true;
    const block = findBlockElement(range.startContainer, root);
    if (block) {
      try {
        const restRange = document.createRange();
        restRange.selectNodeContents(block);
        restRange.setStart(range.endContainer, range.endOffset);
        atBlockEnd = stripZeroWidth(restRange.toString()).trim().length === 0;
      } catch {
        atBlockEnd = true;
      }
    }

    return {
      before,
      after,
      title: currentTitle,
      selection: collapsed ? '' : stripZeroWidth(range.toString()),
      atBlockEnd,
      collapsed,
    };
  }, []);

  const getCaretRect = useCallback((): { left: number; top: number; height: number } | null => {
    const v = vditorRef.current;
    if (!v) return null;
    const currentMode = modeRef.current;
    if (currentMode === 'sv') return null;
    const root = modeRoot(v, currentMode);
    if (!root) return null;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return null;
    const range = selection.getRangeAt(0);
    if (!root.contains(range.startContainer)) return null;

    let rect = range.getBoundingClientRect();
    if ((!rect || (rect.width === 0 && rect.height === 0)) && range.getClientRects().length > 0) {
      const rects = range.getClientRects();
      rect = rects[rects.length - 1];
    }
    const block = findBlockElement(range.startContainer, root);
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      const fallbackBlock = block || root;
      const rects = fallbackBlock.getClientRects();
      const box = rects.length ? rects[rects.length - 1] : fallbackBlock.getBoundingClientRect();
      const hasText = Boolean(fallbackBlock.textContent && fallbackBlock.textContent.trim());
      rect = new DOMRect(hasText ? box.right : box.left, box.top, 0, box.height);
    }
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      const parent = root.parentElement;
      if (parent) {
        try {
          const position = v.getCursorPosition();
          const parentRect = parent.getBoundingClientRect();
          const style = window.getComputedStyle(root);
          const height = parseFloat(style.lineHeight) || (parseFloat(style.fontSize) || 16) * 1.7;
          return { left: parentRect.left + position.left, top: parentRect.top + position.top, height };
        } catch {
          return null;
        }
      }
      return null;
    }
    let height = rect.height;
    if (!height) {
      const target = block || root;
      const style = window.getComputedStyle(target);
      height = parseFloat(style.lineHeight) || (parseFloat(style.fontSize) || 16) * 1.7;
    }
    return { left: rect.left, top: rect.top, height };
  }, []);

  const triggerCompletion = useCallback(
    (manual = false) => {
      const v = vditorRef.current;
      if (!v) return;
      const ai = aiSettingsRef.current;
      if (composingRef.current) return;
      if (!manual) {
        if (!aiConfiguredRef.current || !ai.autoComplete) return;
        if (Date.now() < autoBlockedUntilRef.current) return;
        if (Date.now() - acceptedAtRef.current < 700) return;
      }
      if (manual) v.focus();

      let context = getContext();
      if (!context && manual) {
        v.focus();
        context = getContext();
      }
      if (!context || !context.collapsed) return;
      if (!manual) {
        if (!aiConfiguredRef.current) return;
        if ((context.before + context.after).trim().length < ai.minContextChars) return;
        if (ai.atLineEndOnly && !context.atBlockEnd) return;
      }
      if (!aiConfiguredRef.current) {
        if (manual) {
          callbacksRef.current.onError('请先在设置 → AI 中填写 DeepSeek API Key。', true);
        }
        return;
      }

      cancelAutoTimer();
      abortInFlight();
      hideGhostInternal();
      const seq = ++requestSeqRef.current;
      const controller = new AbortController();
      controllerRef.current = controller;
      callbacksRef.current.onAiStatus({ status: 'thinking' });

      const payload = {
        before: limitBefore(context.before, ai.contextBefore),
        after: limitAfter(context.after, ai.contextAfter),
        title: context.title,
        selection: context.selection,
      };

      api
        .aiComplete(payload, controller.signal)
        .then((result) => {
          if (seq !== requestSeqRef.current || controller.signal.aborted) return;
          const current = getContext();
          if (
            !current ||
            !current.collapsed ||
            current.before !== context.before ||
            current.after !== context.after
          ) {
            callbacksRef.current.onAiStatus({ status: 'idle' });
            return;
          }
          const text = result?.text || '';
          if (!text || !text.trim()) {
            callbacksRef.current.onAiStatus({ status: 'idle' });
            return;
          }
          const rect = getCaretRect();
          if (!rect) {
            callbacksRef.current.onAiStatus({ status: 'idle' });
            return;
          }
          ghostTextRef.current = text;
          setGhost({ text, left: rect.left, top: rect.top, height: rect.height });
          callbacksRef.current.onAiStatus({ status: 'suggestion' });
        })
        .catch((error: unknown) => {
          if (seq !== requestSeqRef.current || controller.signal.aborted) return;
          const message = error instanceof Error ? error.message : 'AI 补全失败';
          callbacksRef.current.onAiStatus({ status: 'error', message });
          if (manual) {
            callbacksRef.current.onError(message, true);
          } else {
            autoBlockedUntilRef.current = Date.now() + 20000;
            const now = Date.now();
            if (now - lastAutoErrorAtRef.current > 15000) {
              lastAutoErrorAtRef.current = now;
              callbacksRef.current.onError(message, false);
            }
          }
        })
        .finally(() => {
          if (seq === requestSeqRef.current) controllerRef.current = null;
        });
    },
    [
      abortInFlight,
      cancelAutoTimer,
      getCaretRect,
      getContext,
      hideGhostInternal,
    ]
  );

  const scheduleAutoCompletion = useCallback(() => {
    if (autoTimerRef.current !== null) window.clearTimeout(autoTimerRef.current);
    autoTimerRef.current = null;
    if (!aiConfiguredRef.current || !aiSettingsRef.current.autoComplete) return;
    autoTimerRef.current = window.setTimeout(() => {
      autoTimerRef.current = null;
      triggerCompletion(false);
    }, aiSettingsRef.current.debounceMs);
  }, [triggerCompletion]);

  const handleVditorInput = useCallback(
    (value: string) => {
      valueRef.current = value;
      if (programmaticValueRef.current !== null && value === programmaticValueRef.current) {
        programmaticValueRef.current = null;
        return;
      }
      programmaticValueRef.current = null;
      cancelAutoTimer();
      abortInFlight();
      hideGhostInternal();
      callbacksRef.current.onAiStatus({ status: 'idle' });
      callbacksRef.current.onInput(value);
      const context = getContext();
      if (context) lastContextRef.current = context;
      scheduleOutlineUpdate();
      if (suppressNextAutoRef.current) {
        suppressNextAutoRef.current = false;
        if (suppressAutoTimerRef.current !== null) {
          window.clearTimeout(suppressAutoTimerRef.current);
          suppressAutoTimerRef.current = null;
        }
      } else if (!composingRef.current) {
        scheduleAutoCompletion();
      }
    },
    [
      abortInFlight,
      cancelAutoTimer,
      getContext,
      hideGhostInternal,
      scheduleAutoCompletion,
      scheduleOutlineUpdate,
    ]
  );

  const acceptGhost = useCallback(() => {
    const text = ghostTextRef.current;
    if (!text) return;
    hideGhostInternal();
    acceptedAtRef.current = Date.now();
    suppressNextAutoRef.current = true;
    if (suppressAutoTimerRef.current !== null) window.clearTimeout(suppressAutoTimerRef.current);
    suppressAutoTimerRef.current = window.setTimeout(() => {
      suppressNextAutoRef.current = false;
      suppressAutoTimerRef.current = null;
    }, 900);
    callbacksRef.current.onAiStatus({ status: 'idle' });
    const v = vditorRef.current;
    if (!v) return;
    v.focus();
    v.insertValue(text);
  }, [hideGhostInternal]);

  const setValue = useCallback(
    (value: string, clearStack = true) => {
      valueRef.current = value;
      programmaticValueRef.current = value;
      if (programmaticTimerRef.current !== null) window.clearTimeout(programmaticTimerRef.current);
      programmaticTimerRef.current = window.setTimeout(() => {
        programmaticValueRef.current = null;
        programmaticTimerRef.current = null;
      }, 160);
      cancelAutoTimer();
      abortInFlight();
      hideGhostInternal();
      lastContextRef.current = null;
      lastSelectionContextRef.current = null;
      callbacksRef.current.onAiStatus({ status: 'idle' });
      const v = vditorRef.current;
      if (v) v.setValue(value, clearStack);
      scheduleOutlineUpdate();
    },
    [abortInFlight, cancelAutoTimer, hideGhostInternal, scheduleOutlineUpdate]
  );

  const focus = useCallback(() => {
    vditorRef.current?.focus();
  }, []);

  const scrollToHeading = useCallback((index: number) => {
    const v = vditorRef.current;
    if (!v) return;
    const currentMode = modeRef.current;
    if (currentMode === 'sv') {
      const textarea = (v as unknown as { vditor?: any }).vditor?.sv?.element as HTMLTextAreaElement | undefined;
      if (!textarea) return;
      const lines = textarea.value.split(/\r?\n/);
      let headingIndex = -1;
      let targetLine = -1;
      for (let i = 0; i < lines.length; i += 1) {
        if (/^#{1,6}\s+/.test(lines[i])) {
          headingIndex += 1;
          if (headingIndex === index) {
            targetLine = i;
            break;
          }
        }
      }
      if (targetLine < 0) return;
      const before = lines.slice(0, targetLine).join('\n');
      const position = before.length + (before ? 1 : 0);
      textarea.focus();
      textarea.setSelectionRange(position, position);
      const style = window.getComputedStyle(textarea);
      const lineHeight = parseFloat(style.lineHeight) || (parseFloat(style.fontSize) || 16) * 1.7;
      textarea.scrollTop = Math.max(0, targetLine * lineHeight - 80);
      return;
    }
    const root = modeRoot(v, currentMode);
    if (!root) return;
    const headings = root.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6');
    const target = headings[index];
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  useEffect(() => {
    const handleSelectionChange = () => {
      if (!readyRef.current) return;
      const context = getContext();
      if (context) lastSelectionContextRef.current = context;
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => document.removeEventListener('selectionchange', handleSelectionChange);
  }, [getContext]);

  const getPreviewContext = useCallback(
    () => lastContextRef.current ?? getContext(),
    [getContext]
  );

  const getInstructionContext = useCallback(
    () => lastSelectionContextRef.current ?? getContext(),
    [getContext]
  );

  useImperativeHandle(
    ref,
    () => ({
      getValue: () => vditorRef.current?.getValue() ?? valueRef.current,
      setValue,
      insertValue: (value: string) => vditorRef.current?.insertValue(value),
      focus,
      getContext,
      getPreviewContext,
      getInstructionContext,
      triggerCompletion,
      scrollToHeading,
    }),
    [
      focus,
      getContext,
      getInstructionContext,
      getPreviewContext,
      scrollToHeading,
      setValue,
      triggerCompletion,
    ]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const currentMode = mode;
    readyRef.current = false;
    const initial = valueRef.current || '';
    programmaticValueRef.current = initial;
    if (programmaticTimerRef.current !== null) window.clearTimeout(programmaticTimerRef.current);
    programmaticTimerRef.current = window.setTimeout(() => {
      programmaticValueRef.current = null;
      programmaticTimerRef.current = null;
    }, 400);

    let vditor: Vditor | null = null;
    try {
      vditor = new Vditor(container, {
        cdn: '/vditor',
        mode: currentMode,
        theme: isDarkRef.current ? 'dark' : 'classic',
        value: initial,
        height: '100%',
        width: '100%',
        toolbar: [],
        counter: { enable: false },
        cache: { enable: false },
        placeholder: '开始写作…',
        lang: 'zh_CN',
        icon: 'ant',
        undoDelay: 80,
        outline: { enable: false, position: 'left' },
        preview: {
          theme: {
            current: isDarkRef.current ? 'dark' : 'light',
            path: '/vditor/dist/css/content-theme',
          },
          hljs: { style: isDarkRef.current ? 'github-dark' : 'github' },
        },
        link: {
          isOpen: true,
          click: (bom) => {
            const element = bom as HTMLElement;
            const href =
              element.getAttribute?.('href') || (element.textContent || '').trim();
            if (!href || !/^(https?:|mailto:)/i.test(href)) return;
            if (window.inkstone?.isDesktop) {
              void window.inkstone.openExternal(href);
            } else {
              window.open(href, '_blank', 'noopener,noreferrer');
            }
          },
        },
        input: handleVditorInput,
        after: () => {
          readyRef.current = true;
          try {
            const current = vditorRef.current;
            if (current) {
              current.setTheme(
                isDarkRef.current ? 'dark' : 'classic',
                isDarkRef.current ? 'dark' : 'light',
                isDarkRef.current ? 'github-dark' : 'github'
              );
            }
          } catch {
            // The constructor already applied the configured theme; a late theme
            // refresh is only a safety net and must not surface a spurious error.
          }
          callbacksRef.current.onReady();
          scheduleOutlineUpdate();
        },
      });
    } catch (error) {
      callbacksRef.current.onError(
        error instanceof Error ? error.message : '编辑器初始化失败',
        true
      );
      return;
    }
    vditorRef.current = vditor;

    const onCompositionStart = () => {
      composingRef.current = true;
      cancelAutoTimer();
      abortInFlight();
      hideGhostInternal();
      callbacksRef.current.onAiStatus({ status: 'idle' });
    };
    const onCompositionEnd = () => {
      composingRef.current = false;
      scheduleAutoCompletion();
    };
    const onScroll = () => {
      // Typing can auto-scroll the editor, so scrolling may only hide a ghost
      // that is already visible; it must not cancel a pending completion.
      if (ghostTextRef.current) {
        hideGhostInternal();
        callbacksRef.current.onAiStatus({ status: 'idle' });
      }
    };

    container.addEventListener('compositionstart', onCompositionStart);
    container.addEventListener('compositionend', onCompositionEnd);
    container.addEventListener('scroll', onScroll, true);

    return () => {
      container.removeEventListener('compositionstart', onCompositionStart);
      container.removeEventListener('compositionend', onCompositionEnd);
      container.removeEventListener('scroll', onScroll, true);
      try {
        const current = vditorRef.current?.getValue();
        if (typeof current === 'string') valueRef.current = current;
      } catch {
        // Ignore a value read failure during teardown.
      }
      cancelAutoTimer();
      abortInFlight();
      hideGhostInternal();
      composingRef.current = false;
      lastContextRef.current = null;
      lastSelectionContextRef.current = null;
      if (outlineTimerRef.current !== null) {
        window.clearTimeout(outlineTimerRef.current);
        outlineTimerRef.current = null;
      }
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current);
        programmaticTimerRef.current = null;
      }
      if (suppressAutoTimerRef.current !== null) {
        window.clearTimeout(suppressAutoTimerRef.current);
        suppressAutoTimerRef.current = null;
      }
      suppressNextAutoRef.current = false;
      try {
        vditorRef.current?.destroy();
      } catch {
        // Ignore teardown failures.
      }
      vditorRef.current = null;
      readyRef.current = false;
      container.innerHTML = '';
      callbacksRef.current.onAiStatus({ status: 'idle' });
    };
  }, [
    abortInFlight,
    cancelAutoTimer,
    handleVditorInput,
    hideGhostInternal,
    mode,
    scheduleAutoCompletion,
    scheduleOutlineUpdate,
  ]);

  useEffect(() => {
    const v = vditorRef.current;
    if (!v || !readyRef.current) return;
    try {
      v.setTheme(
        isDark ? 'dark' : 'classic',
        isDark ? 'dark' : 'light',
        isDark ? 'github-dark' : 'github'
      );
    } catch (error) {
      callbacksRef.current.onError(
        error instanceof Error ? error.message : '切换编辑器主题失败',
        false
      );
    }
  }, [isDark]);

  useEffect(() => {
    autoBlockedUntilRef.current = 0;
    cancelAutoTimer();
    abortInFlight();
    hideGhostInternal();
    callbacksRef.current.onAiStatus({ status: 'idle' });
  }, [abortInFlight, aiRevision, aiSettings, cancelAutoTimer, hideGhostInternal]);

  useEffect(() => {
    if (!aiConfigured) {
      cancelAutoTimer();
      abortInFlight();
      hideGhostInternal();
      callbacksRef.current.onAiStatus({ status: 'idle' });
    }
  }, [abortInFlight, aiConfigured, cancelAutoTimer, hideGhostInternal]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const container = containerRef.current;
      if (!container || !(event.target instanceof Node) || !container.contains(event.target)) return;
      if (!ghostTextRef.current) return;
      if (event.key === 'Tab') {
        if (event.shiftKey) {
          hideGhostInternal();
          callbacksRef.current.onAiStatus({ status: 'idle' });
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        acceptGhost();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        hideGhostInternal();
        callbacksRef.current.onAiStatus({ status: 'idle' });
        return;
      }
      if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(event.key)) return;
      hideGhostInternal();
      callbacksRef.current.onAiStatus({ status: 'idle' });
    };
    const handleMouseDown = () => {
      if (ghostTextRef.current || controllerRef.current || autoTimerRef.current !== null) {
        cancelAutoTimer();
        abortInFlight();
        hideGhostInternal();
        callbacksRef.current.onAiStatus({ status: 'idle' });
      }
    };
    const handleWindowBlur = () => {
      if (ghostTextRef.current || controllerRef.current || autoTimerRef.current !== null) {
        cancelAutoTimer();
        abortInFlight();
        hideGhostInternal();
        callbacksRef.current.onAiStatus({ status: 'idle' });
      }
    };
    const handleResize = () => {
      if (ghostTextRef.current) {
        hideGhostInternal();
        callbacksRef.current.onAiStatus({ status: 'idle' });
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('mousedown', handleMouseDown, true);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('resize', handleResize);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('mousedown', handleMouseDown, true);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('resize', handleResize);
    };
  }, [abortInFlight, acceptGhost, cancelAutoTimer, hideGhostInternal]);

  return (
    <>
      <div className="inkstone-editor" ref={containerRef} />
      {ghost
        ? createPortal(
            <div
              className="ai-ghost"
              aria-hidden="true"
              style={{
                left: ghost.left,
                top: ghost.top,
                lineHeight: ghost.height ? `${ghost.height}px` : undefined,
                maxWidth: Math.max(160, window.innerWidth - ghost.left - 28),
              }}
            >
              <span className="ai-ghost-text">{ghostPreview(ghost.text)}</span>
              <span className="ai-ghost-hint">Tab</span>
            </div>,
            document.body
          )
        : null}
    </>
  );
});
