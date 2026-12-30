import type {
  AiModeGenerationResult,
  AiPreviewResponse,
  AiResearchResult,
  AiReviewResult,
  AiTaskResult,
  BootstrapResponse,
  OpenFileResult,
  PathDialogState,
  Settings,
  WorkspaceTree,
} from './types';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'request_failed') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function apiToken(): string {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="inkstone-token"]');
  return meta?.content || '__INKSTONE_TOKEN__';
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      cache: 'no-store',
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        'X-InkStone-Token': apiToken(),
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new ApiError('无法连接 inkstone 本地服务', 0, 'network_error');
  }
  const text = await response.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!response.ok) {
    throw new ApiError(
      data?.error?.message || `请求失败（HTTP ${response.status}）`,
      response.status,
      data?.error?.code || 'request_failed'
    );
  }
  return data as T;
}

export const api = {
  bootstrap(): Promise<BootstrapResponse> {
    return request<BootstrapResponse>('/api/bootstrap');
  },

  saveSettings(
    settings: Settings,
    options: { apiKey?: string; clearApiKey?: boolean } = {}
  ): Promise<BootstrapResponse> {
    const body: Record<string, unknown> = { settings };
    if (options.apiKey) body.apiKey = options.apiKey;
    if (options.clearApiKey) body.clearApiKey = true;
    return request<BootstrapResponse>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(body),
    });
  },

  workspaceTree(): Promise<WorkspaceTree> {
    return request<WorkspaceTree>('/api/workspace/tree');
  },

  openWorkspace(path?: string): Promise<{
    canceled: boolean;
    settings?: Settings;
    tree?: WorkspaceTree;
    meta?: BootstrapResponse['meta'];
  }> {
    return request('/api/workspace/open', {
      method: 'POST',
      body: JSON.stringify(path ? { path } : {}),
    });
  },

  openFileDialog(input: { title?: string; defaultPath?: string }): Promise<{
    canceled: boolean;
    path?: string;
  }> {
    return request('/api/dialog/open', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  saveFileDialog(input: { title?: string; defaultPath?: string }): Promise<{
    canceled: boolean;
    path?: string;
  }> {
    return request('/api/dialog/save', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  openFile(path: string): Promise<OpenFileResult> {
    return request<OpenFileResult>(`/api/file?path=${encodeURIComponent(path)}`);
  },

  writeFile(path: string, content: string): Promise<{ path: string; name: string }> {
    return request('/api/file', {
      method: 'PUT',
      body: JSON.stringify({ path, content }),
    });
  },

  newFile(path: string, content = ''): Promise<{ path: string; name: string }> {
    return request('/api/file/new', {
      method: 'POST',
      body: JSON.stringify({ path, content }),
    });
  },

  renameFile(path: string, newPath: string): Promise<{ path: string; name: string }> {
    return request('/api/file/rename', {
      method: 'POST',
      body: JSON.stringify({ path, newPath }),
    });
  },

  deleteFile(path: string): Promise<{ path: string }> {
    return request(`/api/file?path=${encodeURIComponent(path)}`, {
      method: 'DELETE',
    });
  },

  aiComplete(
    payload: { before: string; after: string; title: string; selection: string },
    signal?: AbortSignal
  ): Promise<{ text: string; mode: string; model?: string }> {
    return request('/api/ai/complete', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  aiTest(): Promise<{ ok: boolean; mode: string; text: string; model?: string }> {
    return request('/api/ai/test', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  aiReview(
    payload: { content: string; title: string },
    signal?: AbortSignal
  ): Promise<AiReviewResult> {
    return request<AiReviewResult>('/api/ai/review', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  aiPreview(payload: {
    before: string;
    after: string;
    title: string;
    selection: string;
  }): Promise<AiPreviewResponse> {
    return request('/api/ai/preview', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  aiResearch(
    payload: { content: string; title: string },
    signal?: AbortSignal
  ): Promise<AiResearchResult> {
    return request<AiResearchResult>('/api/ai/research', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  aiTask(
    payload: { taskId: string; content: string; title: string },
    signal?: AbortSignal
  ): Promise<AiTaskResult> {
    return request<AiTaskResult>('/api/ai/task', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  aiInstruction(
    payload: {
      instructionId: string;
      instruction: string;
      webSearch: boolean;
      content: string;
      title: string;
      selection: string;
      before: string;
      after: string;
    },
    signal?: AbortSignal
  ): Promise<AiTaskResult> {
    return request<AiTaskResult>('/api/ai/instruction', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  aiGenerateMode(
    payload: { description: string },
    signal?: AbortSignal
  ): Promise<AiModeGenerationResult> {
    return request<AiModeGenerationResult>('/api/ai/generate-mode', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },
};

export type { PathDialogState };
