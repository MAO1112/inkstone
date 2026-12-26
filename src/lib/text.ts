export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function basename(path: string): string {
  const cleaned = String(path || '').replace(/[\\/]+$/, '');
  return cleaned.split(/[\\/]/).pop() || cleaned;
}

export function dirname(path: string): string {
  const cleaned = String(path || '').replace(/[\\/]+$/, '');
  const index = Math.max(cleaned.lastIndexOf('/'), cleaned.lastIndexOf('\\'));
  return index >= 0 ? cleaned.slice(0, index) : '';
}

export function joinFsPath(base: string, name: string): string {
  if (!base) return name;
  const sep = base.includes('\\') ? '\\' : '/';
  return `${base.replace(/[\\/]+$/, '')}${sep}${name.replace(/^[\\/]+/, '')}`;
}

export function comparablePath(path: string): string {
  return String(path || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

export function countWords(markdown: string): number {
  const withoutCodeBlocks = markdown.replace(/```[\s\S]*?```/g, ' ').replace(/~~[\s\S]*?~~/g, ' ');
  const cjk = (withoutCodeBlocks.match(/[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/g) || []).length;
  const latinSource = withoutCodeBlocks.replace(/[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/g, ' ');
  const latin = (latinSource.match(/[A-Za-z0-9]+(?:['’_-][A-Za-z0-9]+)*/g) || []).length;
  return cjk + latin;
}

export function countLines(markdown: string): number {
  if (!markdown) return 0;
  return markdown.split(/\r?\n/).length;
}

export function truncateMiddle(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  const head = Math.ceil((maxLength - 1) / 2);
  const tail = Math.floor((maxLength - 1) / 2);
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value >= 10 || index === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

export function isMarkdownFile(path: string): boolean {
  return /\.(md|markdown|mdown|mkd|mdx)$/i.test(path);
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function dedupeRecent(paths: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const path of paths) {
    const key = comparablePath(path);
    if (!path || seen.has(key)) continue;
    seen.add(key);
    result.push(path);
    if (result.length >= 12) break;
  }
  return result;
}
