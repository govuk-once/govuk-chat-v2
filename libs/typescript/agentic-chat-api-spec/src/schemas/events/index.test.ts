import { describe, expect, it } from 'vitest';

import { eventType } from './index.ts';

describe('eventType', () => {
  it('starts the name lower case', () => {
    expect(eventType('SomethingHappenedEvent')).toBe('somethingHappenedEvent');
  });
});
