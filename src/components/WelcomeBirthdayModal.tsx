import { useEffect, useState, type FormEvent } from 'react';
import { Rocket, Sparkles, X } from 'lucide-react';
import { birthdayConfigToJd, type BirthdayConfig } from '../astronomy/birthday';
import { unlockAudio } from '../utils/cameraShutterSound';

interface WelcomeBirthdayModalProps {
  open: boolean;
  onLaunchBirthday: (cfg: BirthdayConfig) => void;
  onSkip: () => void;
}

export function WelcomeBirthdayModal({
  open,
  onLaunchBirthday,
  onSkip,
}: WelcomeBirthdayModalProps) {
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [timezone, setTimezone] = useState<'local' | 'utc'>('local');

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onSkip();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onSkip]);

  if (!open) return null;

  const candidateCfg: BirthdayConfig = {
    date: date.trim(),
    time: time.trim() || undefined,
    name: name.trim() || undefined,
    timezone,
  };
  const canLaunch = Boolean(candidateCfg.date && birthdayConfigToJd(candidateCfg) !== null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canLaunch) return;
    unlockAudio();
    onLaunchBirthday(candidateCfg);
  };

  return (
    <div
      className="welcome-bday-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-bday-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onSkip();
        }
      }}
    >
      <div className="welcome-bday-card glass-panel">
        <button
          type="button"
          className="welcome-bday-close"
          onClick={onSkip}
          aria-label="Skip welcome birthday check-in"
          title="Skip for now"
        >
          <X size={16} />
        </button>

        <div className="welcome-bday-eyebrow">
          <span className="welcome-bday-pass">
            <Sparkles size={12} />
            BOARDING PASS · SPACESHIP EARTH
          </span>
          <span className="welcome-bday-opt-pill">Optional · Recommended</span>
        </div>

        <h2 id="welcome-bday-title" className="welcome-bday-title">
          When did you join Earth’s voyage?
        </h2>

        <p className="welcome-bday-copy">
          Drop your arrival date below — totally optional, though our Flight Director insists it’s
          twice as fun! Orbity will rewind the Solar System to your birth moment so you can spot
          where the Moon was glowing and which probes were already racing into the dark.
        </p>

        <form className="birthday-form welcome-bday-form" onSubmit={handleSubmit}>
          <label className="birthday-field">
            <span>Explorer Name (optional)</span>
            <input
              type="text"
              maxLength={36}
              placeholder="e.g. Carl"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>

          <label className="birthday-field">
            <span>Birth Date</span>
            <input
              type="date"
              min="1900-01-01"
              max="2100-12-31"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>

          <div className="birthday-row-2">
            <label className="birthday-field">
              <span>Hour (optional)</span>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </label>

            <div className="birthday-field">
              <span>Time Zone</span>
              <div className="birthday-tz-toggle">
                <button
                  type="button"
                  className={timezone === 'local' ? 'is-active' : ''}
                  onClick={() => setTimezone('local')}
                >
                  Local
                </button>
                <button
                  type="button"
                  className={timezone === 'utc' ? 'is-active' : ''}
                  onClick={() => setTimezone('utc')}
                >
                  UTC
                </button>
              </div>
            </div>
          </div>

          <div className="welcome-bday-actions">
            <button
              type="submit"
              className="birthday-btn-primary welcome-bday-launch"
              disabled={!canLaunch}
            >
              <Rocket size={14} />
              Launch to My Birthday
            </button>
            <button
              type="button"
              className="birthday-btn-secondary welcome-bday-skip"
              onClick={onSkip}
            >
              Skip for now — Explore Today
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
