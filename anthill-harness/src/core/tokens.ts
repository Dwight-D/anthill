/** Local token estimate: ceil(length / 4). Used for caps and spill only; budgets use provider usage. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Cut `text` to at most `maxTokens` estimated tokens (maxTokens * 4 characters). */
export function truncateToTokens(text: string, maxTokens: number): string {
  const maxChars = Math.max(0, Math.floor(maxTokens)) * 4;
  return text.length <= maxChars ? text : text.slice(0, maxChars);
}
