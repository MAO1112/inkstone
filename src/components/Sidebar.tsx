import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  ChevronDown,
  ChevronRight,
  File,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  ListTree,
  RefreshCw,
} from 'lucide-react';
import type { OutlineItem, TreeNode, WorkspaceTree } from '../lib/types';
import { comparablePath } from '../lib/text';

interface SidebarProps {
  workspace: WorkspaceTree | null;
  loading: boolean;
  activePath: string | null;
  tab: 'files' | 'outline';
  outline: OutlineItem[];
  onTabChange: (tab: 'files' | 'outline') => void;
  onOpenFile: (node: TreeNode) => void;
  onRefresh: () => void;
  onNewFile: () => void;
  onOpenFolder: () => void;
  onOutlineClick: (item: OutlineItem) => void;
  instructionComposer?: ReactNode;
}

function findAncestorDirs(nodes: TreeNode[], target: string): string[] {
  for (const node of nodes) {
    if (node.type !== 'dir') continue;
    const prefix = `${comparablePath(node.path)}/`;
    if (target.startsWith(prefix)) {
      return [node.path, ...findAncestorDirs(node.children || [], target)];
    }
  }
  return [];
}

interface TreeNodesProps {
  nodes: TreeNode[];
  depth: number;
  expanded: Set<string>;
  activePath: string | null;
  onToggleDir: (path: string) => void;
  onOpenFile: (node: TreeNode) => void;
}

function TreeNodes({ nodes, depth, expanded, activePath, onToggleDir, onOpenFile }: TreeNodesProps) {
  return (
    <>
      {nodes.map((node) => {
        const isDir = node.type === 'dir';
        const isExpanded = expanded.has(node.path);
        const isActive = !isDir && !!activePath && comparablePath(node.path) === comparablePath(activePath);
        const rowStyle = { '--depth': depth } as CSSProperties;
        return (
          <div className="tree-node" key={node.path}>
            <button
              type="button"
              className={`tree-row${isDir ? ' tree-row--dir' : ''}${isActive ? ' is-active' : ''}`}
              style={rowStyle}
              title={node.relativePath || node.name}
              aria-expanded={isDir ? isExpanded : undefined}
              onClick={() => {
                if (isDir) onToggleDir(node.path);
                else onOpenFile(node);
              }}
            >
              <span className="tree-chevron">
                {isDir ? (
                  isExpanded ? (
                    <ChevronDown size={13} strokeWidth={2} />
                  ) : (
                    <ChevronRight size={13} strokeWidth={2} />
                  )
                ) : null}
              </span>
              <span className={`tree-icon${isDir ? ' tree-icon--dir' : ''}`}>
                {isDir ? (
                  isExpanded ? (
                    <FolderOpen size={15} strokeWidth={1.6} />
                  ) : (
                    <Folder size={15} strokeWidth={1.6} />
                  )
                ) : /\.(md|markdown|mdown|mkd|mdx)$/i.test(node.name) ? (
                  <FileText size={15} strokeWidth={1.6} />
                ) : (
                  <File size={15} strokeWidth={1.6} />
                )}
              </span>
              <span className="tree-name">{node.name}</span>
              {isActive ? <span className="tree-active-mark" aria-hidden="true" /> : null}
            </button>
            {isDir && isExpanded && node.children?.length ? (
              <TreeNodes
                nodes={node.children}
                depth={depth + 1}
                expanded={expanded}
                activePath={activePath}
                onToggleDir={onToggleDir}
                onOpenFile={onOpenFile}
              />
            ) : null}
          </div>
        );
      })}
    </>
  );
}

export function Sidebar({
  workspace,
  loading,
  activePath,
  tab,
  outline,
  onTabChange,
  onOpenFile,
  onRefresh,
  onNewFile,
  onOpenFolder,
  onOutlineClick,
  instructionComposer,
}: SidebarProps) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!activePath || !workspace) return;
    const target = comparablePath(activePath);
    const ancestors = findAncestorDirs(workspace.tree, target);
    if (!ancestors.length) return;
    setExpanded((previous) => {
      let changed = false;
      const next = new Set(previous);
      for (const dir of ancestors) {
        if (!next.has(dir)) {
          next.add(dir);
          changed = true;
        }
      }
      return changed ? next : previous;
    });
  }, [activePath, workspace]);

  const outlineRows = useMemo(
    () =>
      outline.map((item) => (
        <button
          type="button"
          className={`outline-row outline-row--level-${item.level}`}
          key={`${item.index}-${item.text}`}
          title={item.text}
          onClick={() => onOutlineClick(item)}
        >
          <span>{item.text || '（空标题）'}</span>
        </button>
      )),
    [outline, onOutlineClick]
  );

  return (
    <aside className="sidebar" aria-label="侧边栏">
      <div className="sidebar-tabs" role="tablist" aria-label="侧边栏视图">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'files'}
          className={`sidebar-tab${tab === 'files' ? ' is-active' : ''}`}
          onClick={() => onTabChange('files')}
        >
          <Folder size={14} strokeWidth={1.7} />
          <span>文件</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'outline'}
          className={`sidebar-tab${tab === 'outline' ? ' is-active' : ''}`}
          onClick={() => onTabChange('outline')}
        >
          <ListTree size={14} strokeWidth={1.7} />
          <span>大纲</span>
        </button>
      </div>

      {tab === 'files' ? (
        <div className="sidebar-panel">
          <div className="sidebar-workspace">
            <div className="sidebar-workspace-name" title={workspace?.path || ''}>
              <Folder size={14} strokeWidth={1.7} />
              <span>{workspace?.name || '工作区'}</span>
            </div>
            <div className="sidebar-actions">
              <button type="button" className="sidebar-action" title="新建文件" aria-label="新建文件" onClick={onNewFile}>
                <FilePlus2 size={15} strokeWidth={1.7} />
              </button>
              <button type="button" className="sidebar-action" title="刷新文件列表" aria-label="刷新文件列表" onClick={onRefresh}>
                <RefreshCw size={14} strokeWidth={1.7} />
              </button>
              <button
                type="button"
                className="sidebar-action"
                title="切换文件夹"
                aria-label="切换文件夹"
                onClick={onOpenFolder}
              >
                <FolderOpen size={15} strokeWidth={1.7} />
              </button>
            </div>
          </div>

          <div className="sidebar-scroll">
            {loading && !workspace ? (
              <div className="sidebar-skeleton" aria-label="正在加载文件">
                <span />
                <span />
                <span />
                <span />
                <span />
              </div>
            ) : workspace ? (
              workspace.tree.length ? (
                <div className="file-tree" role="tree" aria-label="文件列表">
                  <TreeNodes
                    nodes={workspace.tree}
                    depth={0}
                    expanded={expanded}
                    activePath={activePath}
                    onToggleDir={(path) =>
                      setExpanded((previous) => {
                        const next = new Set(previous);
                        if (next.has(path)) next.delete(path);
                        else next.add(path);
                        return next;
                      })
                    }
                    onOpenFile={onOpenFile}
                  />
                </div>
              ) : (
                <div className="sidebar-empty">
                  <p>这里还没有可编辑的文本文件。</p>
                  <button type="button" className="button button--ghost button--small" onClick={onNewFile}>
                    新建一个文件
                  </button>
                </div>
              )
            ) : (
              <div className="sidebar-empty">
                <p>还没有打开文件夹。</p>
                <button type="button" className="button button--ghost button--small" onClick={onOpenFolder}>
                  选择文件夹
                </button>
              </div>
            )}
            {workspace?.truncated ? <p className="sidebar-note">文件数量较多，列表已截断。</p> : null}
          </div>

          <div className="sidebar-footer">
            <button type="button" className="sidebar-path" title={workspace?.path || ''} onClick={onOpenFolder}>
              <Folder size={13} strokeWidth={1.7} />
              <span>{workspace?.path || '尚未选择文件夹'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="sidebar-panel">
          <div className="sidebar-outline-head">
            <span>大纲</span>
            {outline.length ? <span className="sidebar-outline-count">{outline.length}</span> : null}
          </div>
          <div className="sidebar-scroll">
            {outline.length ? (
              <nav className="outline-list" aria-label="文档大纲">
                {outlineRows}
              </nav>
            ) : (
              <div className="sidebar-empty">
                <p>这篇文档里还没有标题。</p>
                <p className="sidebar-empty-hint">在正文中写 # 标题，它们会出现在这里。</p>
              </div>
            )}
          </div>
        </div>
      )}
      {instructionComposer}
    </aside>
  );
}
