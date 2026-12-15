import { describe, expect, test } from 'vitest';
import { fixture, kb } from './run.ts';

describe('kb widgets', () => {
  test('lists each note that shows widgets, with each document once, its size and every library its tags ask for', async () => {
    expect(await kb(fixture('files'), 'widgets')).toEqual({
      code: 0,
      stdout: [
        'notes/net/charts/index.md  กราฟ',
        '  notes/net/charts/widget/chart.html  no file',
        '  notes/net/charts/widgets/chart.html  100 B  plot, plt',
        '  notes/net/charts/widgets/drawn.html  127 B',
        '  notes/net/charts/widgets/none.html  no file',
        '',
      ].join('\n'),
      stderr: '',
    });
    expect(await kb(fixture('valid'), 'widgets')).toEqual({ code: 0, stdout: 'No note shows a widget.\n', stderr: '' });
  });
});
