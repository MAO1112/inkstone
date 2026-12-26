import { useEffect, useState } from 'react';

export function WindowControls() {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let alive = true;
    window.inkstore?.isMaximized().then((value) => {
      if (alive) setMaximized(value);
    });
    const unsubscribe = window.inkstore?.onMaximizeChange((value) => setMaximized(value));
    return () => {
      alive = false;
      unsubscribe?.();
    };
  }, []);

  return (
    <div className="window-controls" aria-label="窗口控制">
      <button
        type="button"
        className="window-control"
        title="最小化"
        aria-label="最小化"
        onClick={() => window.inkstore?.minimize()}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2 6.5h8" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
      </button>
      <button
        type="button"
        className="window-control"
        title={maximized ? '还原' : '最大化'}
        aria-label={maximized ? '还原窗口' : '最大化窗口'}
        onClick={() => window.inkstore?.toggleMaximize()}
      >
        {maximized ? (
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1">
            <rect x="2.5" y="3.5" width="6" height="6" rx=".7" />
            <path d="M4.3 3.5V2.4h5.3v5.2H8.4" />
          </svg>
        ) : (
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1">
            <rect x="2.3" y="2.3" width="7.4" height="7.4" rx=".8" />
          </svg>
        )}
      </button>
      <button
        type="button"
        className="window-control window-control--close"
        title="关闭"
        aria-label="关闭窗口"
        onClick={() => window.inkstore?.close()}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
