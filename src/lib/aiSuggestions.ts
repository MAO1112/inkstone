import type {
  AiTaskConfig,
  AiTaskItem,
  AiTaskResult,
  AiTaskState,
  SuggestionDecision,
} from './types';

export interface SuggestionFeedItem {
  id: string;
  task: AiTaskConfig;
  item: AiTaskItem;
  result: AiTaskResult;
  updatedAt: number | null;
}

/** A stable identity for one AI suggestion, used for ignore/accept state. */
export function suggestionId(taskId: string, item: AiTaskItem): string {
  return [taskId, item.title, item.quote, item.replacement, item.detail].join('\u241e');
}

export function severityRank(severity: AiTaskItem['severity']): number {
  if (severity === 'high') return 0;
  if (severity === 'medium') return 1;
  return 2;
}

export function collectSuggestions(
  tasks: AiTaskConfig[],
  states: Record<string, AiTaskState>,
  decisions: Record<string, SuggestionDecision>
): {
  pending: SuggestionFeedItem[];
  ignored: SuggestionFeedItem[];
  accepted: number;
} {
  const pending: SuggestionFeedItem[] = [];
  const ignored: SuggestionFeedItem[] = [];
  let accepted = 0;
  const order = new Map(tasks.map((task, index) => [task.id, index]));
  for (const task of tasks) {
    const state = states[task.id];
    const result = state?.result;
    if (!result) continue;
    for (const item of result.items) {
      const id = suggestionId(task.id, item);
      const decision = decisions[id];
      if (decision === 'accepted') {
        accepted += 1;
        continue;
      }
      const entry: SuggestionFeedItem = {
        id,
        task,
        item,
        result,
        updatedAt: state.updatedAt,
      };
      if (decision === 'ignored') ignored.push(entry);
      else pending.push(entry);
    }
  }
  pending.sort((left, right) => {
    const priority = severityRank(left.item.severity) - severityRank(right.item.severity);
    if (priority !== 0) return priority;
    return (order.get(left.task.id) || 0) - (order.get(right.task.id) || 0);
  });
  return { pending, ignored, accepted };
}
