import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Globe2,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  Sparkles,
  Sun,
} from 'lucide-react';
import { WindowControls } from './WindowControls';

export type TopBarMenuItem =
  | {
      label: string;
      title?: string;
      shortcut?: string;
      onSelect: () => void;
      checked?: boolean;
      disabled?: boolean;
      danger?: boolean;
    }
  | { separator: true }
  | { header: true; label: string };

export interface TopBarMenu {
  id: string;
  label: string;
  items: TopBarMenuItem[];
}

interface TopBarProps {
  menus: TopBarMenu[];
  title: string;
  dirty: boolean;
  isDark: boolean;
  desktop: boolean;
  sidebarVisible: boolean;
  aiPanelVisible: boolean;
  onToggleSidebar: () => void;
  onToggleAiPanel: () => void;
  onToggleTheme: () => void;
  onOpenSettings: () => void;
  onOpenInBrowser: () => void;
}

export function TopBar({
  menus,
  title,
  dirty,
  isDark,
  desktop,
  sidebarVisible,
  aiPanelVisible,
  onToggleSidebar,
  onToggleAiPanel,
  onToggleTheme,
  onOpenSettings,
  onOpenInBrowser,
}: TopBarProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const barRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Element && target.closest('.topbar-menu-wrap')) return;
      setOpenMenu(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenu]);

  return (
    <header className="topbar" ref={barRef} data-desktop={desktop ? 'true' : 'false'}>
      <div className="topbar-left">
        <button
          type="button"
          className="topbar-icon-button topbar-sidebar-toggle"
          title={sidebarVisible ? '隐藏侧边栏' : '显示侧边栏'}
          aria-label={sidebarVisible ? '隐藏侧边栏' : '显示侧边栏'}
          aria-pressed={sidebarVisible}
          onClick={onToggleSidebar}
        >
          {sidebarVisible ? (
            <PanelLeftClose size={16} strokeWidth={1.7} />
          ) : (
            <PanelLeftOpen size={16} strokeWidth={1.7} />
          )}
        </button>
        <nav className="topbar-menus" aria-label="主菜单">
          {menus.map((menu) => {
            const isOpen = openMenu === menu.id;
            return (
              <div className="topbar-menu-wrap" key={menu.id}>
                <button
                  type="button"
                  className={`topbar-menu-button${isOpen ? ' is-open' : ''}`}
                  aria-haspopup="menu"
                  aria-expanded={isOpen}
                  onClick={() => setOpenMenu(isOpen ? null : menu.id)}
                  onMouseEnter={() => {
                    if (openMenu && openMenu !== menu.id) setOpenMenu(menu.id);
                  }}
                >
                  {menu.label}
                </button>
                {isOpen ? (
                  <div className="topbar-dropdown" role="menu">
                    {menu.items.map((item, index) => {
                      if ('separator' in item) {
                        return (
                          <div
                            className="topbar-dropdown-separator"
                            role="separator"
                            key={`sep-${index}`}
                          />
                        );
                      }
                      if ('header' in item) {
                        return (
                          <div className="topbar-dropdown-header" key={`header-${index}`}>
                            {item.label}
                          </div>
                        );
                      }
                      return (
                        <button
                          type="button"
                          role="menuitem"
                          className={`topbar-dropdown-item${item.danger ? ' is-danger' : ''}`}
                          disabled={item.disabled}
                          title={item.title}
                          key={`${item.label}-${index}`}
                          onClick={() => {
                            setOpenMenu(null);
                            item.onSelect();
                          }}
                        >
                          <span className="topbar-dropdown-check">
                            {item.checked ? <Check size={13} strokeWidth={2.2} /> : null}
                          </span>
                          <span className="topbar-dropdown-label">{item.label}</span>
                          {item.shortcut ? (
                            <span className="topbar-dropdown-shortcut">{item.shortcut}</span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>
      </div>

      <div className="topbar-title" title={title}>
        {dirty ? <span className="topbar-dirty-dot" aria-label="有未保存的更改" /> : null}
        <span className="topbar-title-text">{title}</span>
      </div>

      <div className="topbar-right">
        <button
          type="button"
          className="topbar-icon-button"
          title={aiPanelVisible ? '隐藏 AI 助手' : '显示 AI 助手'}
          aria-label={aiPanelVisible ? '隐藏 AI 助手' : '显示 AI 助手'}
          aria-pressed={aiPanelVisible}
          onClick={onToggleAiPanel}
        >
          <Sparkles size={16} strokeWidth={1.7} />
        </button>
        <button
          type="button"
          className="topbar-icon-button"
          title={isDark ? '切换到浅色' : '切换到深色'}
          aria-label={isDark ? '切换到浅色' : '切换到深色'}
          onClick={onToggleTheme}
        >
          {isDark ? <Sun size={16} strokeWidth={1.7} /> : <Moon size={16} strokeWidth={1.7} />}
        </button>
        <button
          type="button"
          className="topbar-icon-button"
          title="设置"
          aria-label="打开设置"
          onClick={onOpenSettings}
        >
          <Settings2 size={16} strokeWidth={1.7} />
        </button>
        {desktop ? (
          <button
            type="button"
            className="topbar-icon-button"
            title="在浏览器中打开"
            aria-label="在浏览器中打开"
            onClick={onOpenInBrowser}
          >
            <Globe2 size={16} strokeWidth={1.7} />
          </button>
        ) : null}
        {desktop ? <WindowControls /> : null}
      </div>
    </header>
  );
}
