import { FileText, FolderOpen, Plus } from 'lucide-react';
import { basename, truncateMiddle } from '../lib/text';
import { BrandHero } from './Brand';

interface EmptyStateProps {
  recentFiles: string[];
  onNew: () => void;
  onOpenFile: () => void;
  onOpenFolder: () => void;
  onOpenRecent: (path: string) => void;
}

export function EmptyState({
  recentFiles,
  onNew,
  onOpenFile,
  onOpenFolder,
  onOpenRecent,
}: EmptyStateProps) {
  return (
    <div className="empty-state">
      <div className="empty-state-inner">
        <BrandHero />
        <p className="empty-state-tagline">把注意力留给文字。</p>
        <div className="empty-state-actions">
          <button type="button" className="button button--primary empty-state-primary" onClick={onNew}>
            <Plus size={15} strokeWidth={2} />
            新建文档
          </button>
          <button type="button" className="button button--secondary" onClick={onOpenFile}>
            <FileText size={15} strokeWidth={1.8} />
            打开文件
          </button>
          <button type="button" className="button button--ghost" onClick={onOpenFolder}>
            <FolderOpen size={15} strokeWidth={1.8} />
            打开文件夹
          </button>
        </div>
        <div className="empty-state-shortcuts">
          <span>
            <kbd>Ctrl</kbd>
            <kbd>N</kbd> 新建
          </span>
          <span>
            <kbd>Ctrl</kbd>
            <kbd>O</kbd> 打开
          </span>
        </div>

        {recentFiles.length ? (
          <div className="recent-files">
            <div className="recent-files-title">最近打开</div>
            <div className="recent-files-list">
              {recentFiles.slice(0, 6).map((path) => (
                <button
                  type="button"
                  className="recent-file"
                  key={path}
                  title={path}
                  onClick={() => onOpenRecent(path)}
                >
                  <FileText size={14} strokeWidth={1.7} />
                  <span className="recent-file-name">{basename(path)}</span>
                  <span className="recent-file-path">{truncateMiddle(path, 46)}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <p className="empty-state-footnote">本地文件 · 本地 AI 配置 · 你的文字只留在自己的机器上</p>
      </div>
    </div>
  );
}
