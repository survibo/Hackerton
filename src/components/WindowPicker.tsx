import { WINDOW_OPTIONS } from '../../shared/constants.js';
import { windowLabel } from '../lib/format.js';
import { useSettings } from '../lib/settings.js';
import { Segmented } from './ui.js';

const OPTIONS = WINDOW_OPTIONS.map((days) => ({ value: days as number, label: windowLabel(days) }));

/** 며칠 전에 마감된 공고까지 볼지 고른다. */
export function WindowPicker({ dark = false }: { dark?: boolean }) {
  const { windowDays, setWindowDays } = useSettings();
  return <Segmented label="조회 기간" options={OPTIONS} value={windowDays} onChange={setWindowDays} dark={dark} />;
}
