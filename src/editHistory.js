export const emptyHistory = () => ({ past: [], future: [], group: null });

export function rememberEdit(history, snapshot, key, now = Date.now()) {
  if (history.group?.key === key && now - history.group.at < 500) {
    return { ...history, future: [], group: { key, at: now } };
  }
  return { past: [...history.past.slice(-29), snapshot], future: [], group: { key, at: now } };
}

export function undoEdit(history, current) {
  if (!history.past.length) return { history, value: current };
  const value = history.past[history.past.length - 1];
  return { value, history: { past: history.past.slice(0, -1), future: [current, ...history.future], group: null } };
}

export function redoEdit(history, current) {
  if (!history.future.length) return { history, value: current };
  const [value, ...future] = history.future;
  return { value, history: { past: [...history.past, current], future, group: null } };
}
