import test from 'node:test';
import assert from 'node:assert/strict';
import { isServerFeedback } from './chat.mjs';

test('death announcements from team prefixes do not become conversation partners', () => {
  assert.equal(isServerFeedback('MinoBotto was slain by PlayerA'), true);
  assert.equal(isServerFeedback('MinoBotto was shot by Skeleton'), true);
  assert.equal(isServerFeedback('MinoBotto drowned'), true);
  assert.equal(isServerFeedback('MinoBotto was slain by PlayerA? Wieso?'), false);
  assert.equal(isServerFeedback('beruhige dich wieder'), false);
});
