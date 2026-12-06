import { beforeEach, describe, expect, it, vi } from 'vitest';

const execFileMock = vi.hoisted(() => vi.fn());

vi.mock('node:child_process', () => ({ execFile: execFileMock }));
vi.mock('../src/services/docker.js', () => ({
  listStacks: vi.fn(async () => []),
  getComposeContent: vi.fn(),
}));

const { getAllContainerStats, resetStatsCache } = await import('../src/services/stats.js');

describe('container stats cache', () => {
  beforeEach(() => {
    resetStatsCache();
    execFileMock.mockReset();
    execFileMock.mockImplementation((_cmd: string, args: string[], _opts: unknown, cb: Function) => {
      const out = args[0] === 'stats'
        ? 'abc\tweb\t1.5%\t10MiB / 1GiB\t1%\t1kB / 2kB\t0B / 0B\t3\n'
        : 'abc\tUp 1 hour (healthy)\trunning\n';
      setTimeout(() => cb(null, { stdout: out, stderr: '' }), 20);
    });
  });

  it('runs docker stats once for concurrent callers', async () => {
    const [a, b, c] = await Promise.all([getAllContainerStats(), getAllContainerStats(), getAllContainerStats()]);
    expect(a).toEqual(b);
    expect(b).toEqual(c);
    expect(execFileMock.mock.calls.filter((call) => call[1][0] === 'stats')).toHaveLength(1);
    expect(a[0]).toMatchObject({ name: 'web', cpu_percent: 1.5, health: 'healthy' });
  });

  it('reuses a fresh result and refreshes after the cache window', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      await getAllContainerStats();
      await getAllContainerStats();
      expect(execFileMock.mock.calls.filter((call) => call[1][0] === 'stats')).toHaveLength(1);
      vi.setSystemTime(Date.now() + 5_000);
      await getAllContainerStats();
      expect(execFileMock.mock.calls.filter((call) => call[1][0] === 'stats')).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
