import { useState } from 'react';
import { LoaderCircle, Search, Send, Sparkles } from 'lucide-react';

interface InstructionComposerProps {
  configured: boolean;
  hasDocument: boolean;
  content: string;
  onSendInstruction: (instruction: string, webSearch: boolean) => Promise<boolean>;
}

export function InstructionComposer({
  configured,
  hasDocument,
  content,
  onSendInstruction,
}: InstructionComposerProps) {
  const [instruction, setInstruction] = useState('');
  const [instructionWeb, setInstructionWeb] = useState(false);
  const [instructionSending, setInstructionSending] = useState(false);
  const canInstruct = configured && hasDocument && content.trim().length > 0;
  const placeholder = !configured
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

  return (
    <form
      className="ai-composer ai-composer--sidebar"
      aria-label="AI 指令"
      onSubmit={(event) => {
        event.preventDefault();
        void submitInstruction();
      }}
    >
      <div className="ai-composer-head">
        <span className="ai-composer-label">
          <Sparkles size={12} strokeWidth={1.8} />
          <span>AI 指令</span>
        </span>
        <span className="ai-composer-hint">会生成建议，点采纳才改正文</span>
      </div>
      <div className="ai-composer-box">
        <textarea
          className="ai-composer-input"
          value={instruction}
          rows={2}
          maxLength={2000}
          placeholder={placeholder}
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
  );
}
