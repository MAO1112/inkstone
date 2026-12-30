import { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  PenLine,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { collectSuggestions } from '../lib/aiSuggestions';
import type {
  AiTaskConfig,
  AiTaskItem,
  AiTaskState,
  SuggestionDecision,
} from '../lib/types';

interface AiPanelProps {
  configured: boolean;
  hasDocument: boolean;
  content: string;
  modeName: string;
  tasks: AiTaskConfig[];
  states: Record<string, AiTaskState>;
  decisions: Record<string, SuggestionDecision>;
  onRunAll: () => void;
  onRunTask: (taskId: string) => void;
  onSendInstruction: (instruction: string, webSearch: boolean) => Promise<boolean>;
  onClose: () => void;
  onOpenSettings: () => void;
  onConfigureTasks: () => void;
  onAccept: (taskId: string, item: AiTaskItem) => void;
  onIgnore: (id: string) => void;
  onRestore: (id: string) => void;
  onOpenExternal: (url: string) => void;
}

const PRIORITY_LABELS: Record<string, string> = {
  high: '高优先级',
  medium: '中优先级',
  low: '低优先级',
};

function itemCanApply(item: AiTaskItem, content: string): boolean {
  if (!item.quote || !item.replacement || item.replacement === item.quote) return false;
  const first = content.indexOf(item.quote);
  if (first < 0) return false;
  return content.indexOf(item.quote, first + item.quote.length) < 0;
}

export function AiPanel({
  configured,
  hasDocument,
  content,
  modeName,
  tasks,
  states,
  decisions,
  onRunAll,
  onRunTask,
  onSendInstruction,
  onClose,
  onOpenSettings,
  onConfigureTasks,
  onAccept,
  onIgnore,
  onRestore,
  onOpenExternal,
}: AiPanelProps) {
  const [instruction, setInstruction] = useState('');
  const [instructionWeb, setInstructionWeb] = useState(false);
  const [instructionSending, setInstructionSending] = useState(false);
  const { pending, ignored, accepted } = collectSuggestions(tasks, states, decisions);
  const modeTasks = tasks.filter((task) => !task.id.startsWith('instruction-'));
  const hasInstructionTask = modeTasks.length !== tasks.length;
  const running = tasks.filter((task) => states[task.id]?.status === 'checking');
  const errors = tasks.filter((task) => states[task.id]?.status === 'error');
  const withResults = tasks.filter((task) => states[task.id]?.result);
  const emptyResults = withResults.filter(
    (task) => (states[task.id]?.result?.items.length || 0) === 0
  );
  const autoTasks = modeTasks.filter((task) => task.auto);
  const canRun = configured && hasDocument && content.trim().length > 0 && modeTasks.length > 0;
  const canInstruct = configured && hasDocument && content.trim().length > 0;
  const instructionPlaceholder = !configured
    ? '填写 API Key 后可用'
    : !hasDocument
      ? '先打开一篇文档'
      : !content.trim()
        ? '先写一点正文'
        : '告诉 AI 要补充或修改什么…';
  const submitInstruction = async () => {
    const request = instruction.trim();
    if (!request || instructionSending || !canInstruct) return;
    setInstructionSending(true);
    try {
      const ok = await onSendInstruction(request, instructionWeb);
      if (ok) setInstruction('');
    } finally {
      setInstructionSending(false);
    }
  };
  const anyResult = withResults.length > 0;
  const questions = withResults
    .map((task) => ({ task, questions: states[task.id]?.result?.questions || [] }))
    .filter((entry) => entry.questions.length > 0);
  const summaries = withResults
    .map((task) => ({ task, summary: states[task.id]?.result?.summary || '' }))
    .filter((entry) => entry.summary);

  let body;
  if (!configured) {
    body = (
      <div className="ai-panel-state">
        <div className="ai-panel-state-icon ai-panel-state-icon--key">
          <KeyRound size={18} strokeWidth={1.7} />
        </div>
        <h3>AI 助手还没启用</h3>
        <p>
          不需要账号登录，只需要你自己的 DeepSeek API Key。填好后，当前模式的 AI 任务会把建议统一放在这里：检查、核对、文笔优化、资料检索，或你自己添加的任务。
        </p>
        <button type="button" className="button button--primary button--small" onClick={onOpenSettings}>
          填写 API Key
        </button>
      </div>
    );
  } else if (!hasDocument) {
    body = (
      <div className="ai-panel-state">
        <div className="ai-panel-state-icon">
          <PenLine size={18} strokeWidth={1.7} />
        </div>
        <h3>打开一篇文档</h3>
        <p>新建或打开 Markdown 文件后，当前模式的 AI 任务会把检查、核对、文笔优化等建议统一列在这里。</p>
      </div>
    );
  } else if (content.trim().length < 20 && !hasInstructionTask) {
    body = (
      <div className="ai-panel-state">
        <div className="ai-panel-state-icon">
          <PenLine size={18} strokeWidth={1.7} />
        </div>
        <h3>再写几句</h3>
        <p>正文有足够内容后，AI 会按当前模式配置的任务给出建议，每条单独成框，按优先级排列。</p>
      </div>
    );
  } else if (!tasks.length) {
    body = (
      <div className="ai-panel-state">
        <div className="ai-panel-state-icon">
          <Sparkles size={18} strokeWidth={1.7} />
        </div>
        <h3>这个模式还没有启用 AI 任务</h3>
        <p>到「设置 → 模式」里给这个模式添加任务，例如检查、核对、文笔优化，或者自定义一个完全不同的任务。</p>
        <button
          type="button"
          className="button button--primary button--small"
          onClick={onConfigureTasks}
        >
          配置 AI 任务
        </button>
      </div>
    );
  } else {
    body = (
      <>
        {running.length ? (
          <div className="ai-panel-checking" role="status" aria-live="polite">
            <LoaderCircle size={15} className="spin" />
            <span>正在运行：{running.map((task) => task.name).join('、')}…</span>
          </div>
        ) : null}

        {errors.map((task) => (
          <div className="ai-panel-error-banner" role="status" key={task.id}>
            <AlertCircle size={14} strokeWidth={1.8} />
            <span>
              「{task.name}」没有完成：{states[task.id]?.error || 'AI 任务失败'}
            </span>
            <button
              type="button"
              className="ai-error-retry"
              onClick={() => onRunTask(task.id)}
            >
              重试
            </button>
          </div>
        ))}

        {pending.length ? (
          <div className="ai-suggestion-list">
            {pending.map((entry) => {
              const { id, task, item, result } = entry;
              const hasReplacement = Boolean(
                item.replacement && item.replacement !== item.quote
              );
              const applyable = task.apply && Boolean(item.quote) && hasReplacement;
              const canApply = !applyable || itemCanApply(item, content);
              return (
                <article
                  className={`ai-suggestion ai-suggestion--${item.severity}`}
                  key={id}
                >
                  <header className="ai-suggestion-head">
                    <span className="ai-suggestion-source" title={task.description}>
                      {task.name}
                    </span>
                    <span className={`ai-suggestion-priority ai-suggestion-priority--${item.severity}`}>
                      {PRIORITY_LABELS[item.severity] || PRIORITY_LABELS.medium}
                    </span>
                  </header>
                  {task.id.startsWith('instruction-') && task.description ? (
                    <p className="ai-suggestion-request">{task.description}</p>
                  ) : null}
                  {item.title ? <h4 className="ai-suggestion-title">{item.title}</h4> : null}
                  {item.quote ? (
                    <blockquote className="ai-suggestion-quote">{item.quote}</blockquote>
                  ) : null}
                  <p className="ai-suggestion-detail">{item.detail}</p>
                  {hasReplacement ? (
                    <div className="ai-suggestion-replacement">
                      <span>{task.apply ? '建议改为' : '参考修正'}</span>
                      <code>{item.replacement}</code>
                    </div>
                  ) : null}
                  {task.webSearch && result.sources.length ? (
                    <details className="ai-suggestion-sources">
                      <summary>来源 · {result.sources.length}</summary>
                      {result.sources.map((source) => (
                        <button
                          type="button"
                          className="ai-source"
                          key={source.url}
                          title={source.url}
                          onClick={() => onOpenExternal(source.url)}
                        >
                          <span className="ai-source-title">{source.title}</span>
                          <span className="ai-source-meta">
                            {source.siteName || source.url}
                            <ExternalLink size={11} strokeWidth={1.7} />
                          </span>
                        </button>
                      ))}
                    </details>
                  ) : null}
                  {applyable && !canApply ? (
                    <p className="ai-panel-note ai-panel-note--inline">
                      原文片段不唯一或已变化，无法自动替换；可以忽略或手动修改。
                    </p>
                  ) : null}
                  <div className="ai-suggestion-actions">
                    <button
                      type="button"
                      className="ai-suggestion-ignore"
                      title="忽略这条建议"
                      onClick={() => onIgnore(id)}
                    >
                      忽略
                    </button>
                    <button
                      type="button"
                      className="ai-suggestion-accept"
                      disabled={!canApply}
                      title={
                        applyable
                          ? '采纳并替换正文中的原文'
                          : '这条没有可直接替换的文本，采纳只会标记为已处理'
                      }
                      onClick={() => onAccept(task.id, item)}
                    >
                      <Check size={13} strokeWidth={2.1} />
                      采纳
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : !running.length ? (
          <div className="ai-panel-state ai-panel-state--compact">
            <div className="ai-panel-state-icon">
              <CheckCircle2 size={18} strokeWidth={1.7} />
            </div>
            <h3>{anyResult ? '没有待处理的建议' : '还没有新建议'}</h3>
            <p>
              {anyResult
                ? '当前模式的任务已完成，没有需要处理的条目。新建议会出现在这里。'
                : '停止输入后，开启了自动运行的任务会开始；也可以点右上角的按钮运行全部任务。'}
            </p>
          </div>
        ) : null}

        {emptyResults.length ? (
          <div className="ai-task-cleared">
            {emptyResults.map((task) => (
              <p key={task.id}>
                <CheckCircle2 size={13} strokeWidth={1.8} />
                <span>
                  {task.name}：{states[task.id]?.result?.summary || '没有发现需要处理的内容。'}
                </span>
              </p>
            ))}
          </div>
        ) : null}

        {ignored.length ? (
          <details className="ai-processed">
            <summary>已忽略 · {ignored.length}</summary>
            {ignored.map((entry) => (
              <div className="ai-ignored-item" key={entry.id}>
                <div className="ai-ignored-copy">
                  <span>{entry.task.name}</span>
                  <p>{entry.item.title || entry.item.detail}</p>
                </div>
                <button type="button" onClick={() => onRestore(entry.id)}>
                  恢复
                </button>
              </div>
            ))}
          </details>
        ) : null}

        {accepted ? <p className="ai-panel-note">已采纳 {accepted} 条建议。</p> : null}

        {questions.length ? (
          <div className="ai-research-section">
            <h4>还需要核实</h4>
            {questions.map(({ task, questions: taskQuestions }) => (
              <div key={task.id}>
                <span className="ai-note-source">{task.name}</span>
                <ul>
                  {taskQuestions.map((question) => (
                    <li key={question}>{question}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : null}

        {summaries.length ? (
          <details className="ai-task-notes">
            <summary>任务结论</summary>
            {summaries.map(({ task, summary }) => (
              <p key={task.id}>
                <span className="ai-note-source">{task.name}</span>
                {summary}
              </p>
            ))}
          </details>
        ) : null}
      </>
    );
  }

  return (
    <aside className="ai-panel" aria-label="AI 助手">
      <header className="ai-panel-head">
        <div className="ai-panel-title">
          <Sparkles size={15} strokeWidth={1.8} />
          <span>AI 助手</span>
        </div>
        <div className="ai-panel-actions">
          <button
            type="button"
            className="ai-panel-icon"
            title="配置当前模式的 AI 任务"
            aria-label="配置当前模式的 AI 任务"
            onClick={onConfigureTasks}
          >
            <SlidersHorizontal size={14} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            className="ai-panel-icon"
            title="重新运行全部任务"
            aria-label="重新运行全部任务"
            disabled={!canRun}
            onClick={onRunAll}
          >
            <RefreshCw
              size={14}
              strokeWidth={1.8}
              className={running.length ? 'spin' : undefined}
            />
          </button>
          <button
            type="button"
            className="ai-panel-icon"
            title="隐藏 AI 助手"
            aria-label="隐藏 AI 助手"
            onClick={onClose}
          >
            <X size={15} strokeWidth={1.8} />
          </button>
        </div>
      </header>

      <div className="ai-inbox-summary">
        <div className="ai-inbox-count">
          <strong>{pending.length}</strong>
          <span>条待处理建议</span>
        </div>
        <span className="ai-inbox-auto" title={autoTasks.map((task) => task.name).join('、')}>
          {autoTasks.length
            ? `自动：${autoTasks.map((task) => task.name).join('、')}`
            : '自动任务：未开启'}
        </span>
      </div>

      <div className="ai-panel-body">{body}</div>

      <form
        className="ai-composer"
        onSubmit={(event) => {
          event.preventDefault();
          void submitInstruction();
        }}
      >
        <div className="ai-composer-box">
          <textarea
            className="ai-composer-input"
            value={instruction}
            rows={2}
            maxLength={2000}
            placeholder={instructionPlaceholder}
            aria-label="给 AI 的要求"
            disabled={!canInstruct || instructionSending}
            onChange={(event) => setInstruction(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                void submitInstruction();
              }
            }}
          />
          <div className="ai-composer-row">
            <label
              className="ai-composer-web"
              title="允许 AI 为这条要求联网搜索资料"
            >
              <input
                type="checkbox"
                checked={instructionWeb}
                disabled={!canInstruct || instructionSending}
                onChange={(event) => setInstructionWeb(event.target.checked)}
              />
              <Search size={11} strokeWidth={1.8} />
              联网
            </label>
            <span className="ai-composer-hint">会生成建议，点采纳才改正文</span>
            <button
              type="submit"
              className="ai-composer-send"
              disabled={!canInstruct || instructionSending || !instruction.trim()}
              title="发送要求（Enter）"
            >
              {instructionSending ? (
                <LoaderCircle size={13} className="spin" />
              ) : (
                <Send size={13} strokeWidth={1.9} />
              )}
              {instructionSending ? '处理中' : '发送'}
            </button>
          </div>
        </div>
        <p className="ai-composer-note">
          会参考当前选区和光标位置；Enter 发送，Shift+Enter 换行
        </p>
      </form>

      <footer className="ai-panel-foot">
        <span className="ai-panel-foot-mode" title={modeName}>
          模式：{modeName}
        </span>
        <span className="ai-panel-foot-dot" />
        <span className="ai-panel-foot-ai">
          {pending.some((entry) => entry.task.webSearch) ? 'DeepSeek 联网搜索' : 'DeepSeek'}
        </span>
      </footer>
    </aside>
  );
}
