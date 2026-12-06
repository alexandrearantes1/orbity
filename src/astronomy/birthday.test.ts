import { describe, expect, it } from 'vitest';
import { birthdayConfigToJd, buildBirthdayTransmission } from './birthday';
import { evaluateSystem } from './ephemeris';

describe('Birthday Beacon & Mission Control Alert', () => {
  it('parses UTC birthday timestamps with optional hour defaulting to 12:00 and builds Earth telemetry', () => {
    const jdNoHour = birthdayConfigToJd({
      date: '1992-07-20',
      time: '',
      name: 'Alex',
      timezone: 'utc',
    });
    const jdExact = birthdayConfigToJd({
      date: '1992-07-20',
      time: '12:00',
      name: 'Alex',
      timezone: 'utc',
    });
    expect(jdNoHour).not.toBeNull();
    expect(jdNoHour).toBe(jdExact);

    const snap = evaluateSystem(jdExact!);
    const tx = buildBirthdayTransmission(
      { date: '1992-07-20', time: '12:00', name: 'Alex', timezone: 'utc' },
      snap,
    );
    expect(tx.shortMessage).toBe('Alex is born!');
    expect(tx.headline).toContain('ALEX');
    expect(tx.telemetryLine).toContain('km/s');
    expect(tx.telemetryLine).toContain('AU');
    expect(tx.fleetLine).toContain('Voyager 1');
  });

  it('rejects malformed dates cleanly', () => {
    expect(
      birthdayConfigToJd({ date: 'invalid', timezone: 'utc' }),
    ).toBeNull();
  });
});
