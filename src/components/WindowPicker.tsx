import { WINDOW_OPTIONS } from '../../shared/constants.js';
import { windowLabel } from '../lib/format.js';
import { useSettings } from '../lib/settings.js';

/** 며칠 전에 마감된 공고까지 볼지 고른다. */
export function WindowPicker() {
  const { windowDays, setWindowDays } = useSettings();
  return (
    <div className="inline-flex rounded-lg border border-line bg-white p-0.5" role="group" aria-label="조회 기간">
      {WINDOW_OPTIONS.map((days) => (
        <button key={days} aria-pressed={windowDays === days} onClick={() => setWindowDays(days)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium ${windowDays === days ? 'bg-brand-600 text-white' : 'text-muted hover:text-ink'}`}>
          {windowLabel(days)}
        </button>
      ))}
    </div>
  );
}
