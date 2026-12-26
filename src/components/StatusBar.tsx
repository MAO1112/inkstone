import { AlertCircle, Check, Cloud } from 'lucide-react';
import { truncateMiddle } from '../lib/text';

interface StatusBarProps {
  filePath: string | null;
  wordCount: number;
  lineCount: number;
  saveState: 'saved' | 'dirty' | 'saving' | 'error';
}

export function StatusBar({ filePath, wordCount, lineCount, saveState }: StatusBarProps) {
  const effectiveSaveState = !filePath && saveState === 'saved' ? 'dirty' : saveState;
  return (
    <footer className="statusbar">
      <div className="statusbar-left">
        {filePath ? (
          <span className="statusbar-path" title={filePath}>
            {truncateMiddle(filePath, 72)}
          </span>
        ) : (
          <span className="statusbar-path statusbar-path--muted">未命名文档</span>
        )}
      </div>
      <div className="statusbar-right">
        <span className="statusbar-meta">
          {wordCount} 字 · {lineCount} 行
        </span>
        <span className="statusbar-divider" />
        <span className={`statusbar-save statusbar-save--${effectiveSaveState}`}>
          {effectiveSaveState === 'saved' ? (
            <Check size={12} strokeWidth={2.2} />
          ) : effectiveSaveState === 'saving' ? (
            <Cloud size={12} strokeWidth={1.9} />
          ) : effectiveSaveState === 'error' ? (
            <AlertCircle size={12} strokeWidth={1.9} />
          ) : (
            <span className="statusbar-unsaved-dot" />
          )}
          <span>
            {effectiveSaveState === 'saved'
              ? '已保存'
              : effectiveSaveState === 'saving'
                ? '保存中…'
                : effectiveSaveState === 'error'
                  ? '保存失败'
                  : '未保存'}
          </span>
        </span>
      </div>
    </footer>
  );
}
