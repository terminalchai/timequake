import type { Schedule } from './types';

/**
 * Sample schedule shown on first load. It contains wall-clock times only;
 * whether each one shifts is computed by the Comparator at runtime.
 */
export function sampleSchedule(): Schedule {
  return [
    {
      id: 'van-standup',
      title: 'Vancouver team standup',
      local: { year: 2026, month: 12, day: 4, hour: 9, minute: 0 },
      zoneId: 'America/Vancouver',
    },
    {
      id: 'van-fallback',
      title: 'Night batch job (fall-back hour)',
      local: { year: 2026, month: 11, day: 1, hour: 1, minute: 30 },
      zoneId: 'America/Vancouver',
    },
    {
      id: 'van-summer',
      title: 'Summer offsite kickoff',
      local: { year: 2026, month: 7, day: 15, hour: 10, minute: 0 },
      zoneId: 'America/Vancouver',
    },
    {
      id: 'sea-review',
      title: 'Seattle design review',
      local: { year: 2026, month: 12, day: 4, hour: 9, minute: 0 },
      zoneId: 'America/Los_Angeles',
    },
    {
      id: 'yxy-planning',
      title: 'Whitehorse quarterly planning',
      local: { year: 2027, month: 1, day: 12, hour: 13, minute: 0 },
      zoneId: 'America/Whitehorse',
    },
    {
      id: 'van-q1',
      title: 'Vancouver Q1 kickoff',
      local: { year: 2027, month: 1, day: 12, hour: 8, minute: 30 },
      zoneId: 'America/Vancouver',
    },
    {
      id: 'lon-sync',
      title: 'London partner sync',
      local: { year: 2026, month: 12, day: 4, hour: 17, minute: 0 },
      zoneId: 'Europe/London',
    },
    {
      id: 'tyo-retro',
      title: 'Tokyo sprint retro',
      local: { year: 2026, month: 12, day: 5, hour: 10, minute: 0 },
      zoneId: 'Asia/Tokyo',
    },
  ];
}
