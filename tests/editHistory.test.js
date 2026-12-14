import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyHistory, rememberEdit, redoEdit, undoEdit } from '../src/editHistory.js';

test('a slider drag is one undo step, and a new control is another', () => {
  let history = rememberEdit(emptyHistory(), { warmth: 0 }, 'warmth', 100);
  history = rememberEdit(history, { warmth: 0.1 }, 'warmth', 200);
  history = rememberEdit(history, { warmth: 0.2 }, 'warmth', 250);
  history = rememberEdit(history, { warmth: 0.3 }, 'contrast', 300);
  assert.equal(history.past.length, 2);
  const first = undoEdit(history, { warmth: 0.3, contrast: 0.2 });
  assert.deepEqual(first.value, { warmth: 0.3 });
  const second = undoEdit(first.history, first.value);
  assert.deepEqual(second.value, { warmth: 0 });
  assert.deepEqual(redoEdit(second.history, second.value).value, { warmth: 0.3 });
});

test('new action after undo drops the redo branch', () => {
  const first = rememberEdit(emptyHistory(), { value: 0 }, 'value', 1);
  const undone = undoEdit(first, { value: 1 });
  const changed = rememberEdit(undone.history, { value: 0 }, 'other', 1000);
  assert.equal(changed.future.length, 0);
});
