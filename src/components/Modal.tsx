import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, FileText, FolderOpen, X } from 'lucide-react';
import type { ConfirmDialogState, PathDialogState } from '../lib/types';

interface ModalProps {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  className?: string;
  width?: number;
}

export function Modal({ title, description, children, footer, onClose, className = '', width }: ModalProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    const previousFocus = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      const focusTarget = dialogRef.current?.querySelector<HTMLElement>(
        'input, textarea, select, button:not([disabled])'
      );
      (focusTarget || dialogRef.current)?.focus();
    }, 0);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      window.clearTimeout(timer);
      previousFocus?.focus?.();
    };
  }, []);

  return createPortal(
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`modal-card ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={dialogRef}
        style={width ? { width } : undefined}
      >
        <header className="modal-header">
          <div>
            <h2 id={titleId} className="modal-title">
              {title}
            </h2>
            {description ? <p className="modal-description">{description}</p> : null}
          </div>
          <button type="button" className="icon-button" aria-label="关闭" title="关闭" onClick={onClose}>
            <X size={17} strokeWidth={1.7} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer ? <footer className="modal-footer">{footer}</footer> : null}
      </div>
    </div>,
    document.body
  );
}

interface PathDialogProps {
  state: PathDialogState;
  onClose: () => void;
}

export function PathDialog({ state, onClose }: PathDialogProps) {
  const [value, setValue] = useState(state.initialValue);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    return () => window.clearTimeout(timer);
  }, []);

  const submit = async () => {
    const next = value.trim();
    if (!next) {
      setError(state.mode === 'folder' ? '请输入文件夹路径' : '请输入文件路径');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await state.onSubmit(next);
      onClose();
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : '操作失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={state.title}
      description={state.description}
      onClose={onClose}
      width={500}
      footer={
        <>
          <button type="button" className="button button--ghost" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button type="button" className="button button--primary" onClick={submit} disabled={busy}>
            {busy ? '处理中…' : state.confirmLabel || (state.mode === 'folder' ? '选择' : '打开')}
          </button>
        </>
      }
    >
      <div className="path-dialog">
        <span className="path-dialog-icon">
          {state.mode === 'folder' ? <FolderOpen size={20} strokeWidth={1.6} /> : <FileText size={20} strokeWidth={1.6} />}
        </span>
        <div className="path-dialog-main">
          <label className="field-label" htmlFor="inkstore-path-input">
            路径
          </label>
          <input
            id="inkstore-path-input"
            ref={inputRef}
            className="text-input"
            value={value}
            spellCheck={false}
            autoComplete="off"
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void submit();
              }
            }}
          />
          {error ? <p className="field-error">{error}</p> : null}
        </div>
      </div>
    </Modal>
  );
}

interface ConfirmDialogProps {
  state: ConfirmDialogState;
  onClose: () => void;
}

export function ConfirmDialog({ state, onClose }: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (action: (() => Promise<void> | void) | undefined, closeAfter = true) => {
    if (!action) {
      onClose();
      return;
    }
    setBusy(true);
    setError('');
    try {
      await action();
      if (closeAfter) onClose();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : '操作失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={state.title}
      onClose={onClose}
      width={460}
      footer={
        <>
          <button
            type="button"
            className="button button--ghost"
            onClick={() => {
              state.onCancel?.();
              onClose();
            }}
            disabled={busy}
          >
            {state.cancelLabel || '取消'}
          </button>
          {state.onSecondary ? (
            <button
              type="button"
              className={`button ${state.tone === 'danger' ? 'button--danger' : 'button--ghost'}`}
              onClick={() => void run(state.onSecondary)}
              disabled={busy}
            >
              {state.secondaryLabel || '不保存'}
            </button>
          ) : null}
          <button
            type="button"
            className="button button--primary"
            onClick={() => void run(state.onConfirm)}
            disabled={busy}
            autoFocus
          >
            {busy ? '处理中…' : state.confirmLabel || '确定'}
          </button>
        </>
      }
    >
      <div className="confirm-dialog">
        {state.tone === 'danger' ? (
          <span className="confirm-dialog-icon">
            <AlertTriangle size={20} strokeWidth={1.7} />
          </span>
        ) : null}
        <div>
          <p className="confirm-dialog-message">
            {state.description || '请确认是否继续。'}
          </p>
          {error ? <p className="field-error">{error}</p> : null}
        </div>
      </div>
    </Modal>
  );
}
