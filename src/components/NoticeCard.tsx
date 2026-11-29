// 공고 한 건. 펼치면 조건별 판정과 근거가 나온다.
import { useState } from 'react';
import { Link } from 'react-router';
import { Bookmark, Check, ChevronDown, ExternalLink, HelpCircle, Lock, X } from 'lucide-react';
import { TRACK_STATUS, TRACK_STATUSES, VERDICT } from '../../shared/constants.js';
import type { Check as CheckResult, ReportItem, RequirementState, TrackStatus, TrackedItem, Verdict } from '../../shared/types.js';
import { useAuth } from '../lib/auth.js';
import { formatDate, formatDday, formatSupport } from '../lib/format.js';
import { useAnswer, useTrack } from '../lib/queries.js';
import { VerdictBadge } from './ui.js';

type Item = ReportItem | TrackedItem;

const EVIDENCE_LABELS = [
  { key: 'target', label: '신청 대상' },
  { key: 'industry', label: '업종' },
  { key: 'amount', label: '금액' },
] as const;

const CHIP: Record<Verdict, { Icon: typeof Check; tone: string }> = {
  [VERDICT.PASS]: { Icon: Check, tone: 'text-emerald-700' },
  [VERDICT.UNKNOWN]: { Icon: HelpCircle, tone: 'text-amber-700' },
  [VERDICT.FAIL]: { Icon: X, tone: 'text-slate-500' },
};

/** 조건별 판정을 펼치지 않고도 한눈에 보여준다. */
function CheckChips({ checks }: { checks: CheckResult[] }) {
  return (
    <ul className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1" aria-label="조건별 판정">
      {checks.map(({ name, verdict }) => {
        const { Icon, tone } = CHIP[verdict];
        return (
          <li key={name} className={`inline-flex items-center gap-1 text-xs font-medium ${tone}`} title={`${name}: ${verdict}`}>
            <Icon className="size-3.5" aria-hidden /> {name}<span className="sr-only">: {verdict}</span>
          </li>
        );
      })}
    </ul>
  );
}

function DdayChip({ daysLeft }: { daysLeft: number }) {
  const tone = daysLeft < 0 ? 'bg-slate-100 text-slate-600' : daysLeft <= 7 ? 'bg-red-50 text-red-700' : 'bg-brand-50 text-brand-700';
  return <span className={`whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${tone}`}>{formatDday(daysLeft)}</span>;
}

/** 담기 버튼. 담은 뒤에는 상태를 바꾸거나 뺄 수 있다. */
export function TrackControl({ noticeId, status }: { noticeId: string; status: TrackStatus | null }) {
  const { userId, enabled, openAuth } = useAuth();
  const track = useTrack();
  if (!enabled) return null;

  if (!status) {
    return (
      <button className="btn-ghost px-2.5 py-1.5" disabled={track.isPending}
        onClick={() => (userId ? track.mutate({ noticeId, status: TRACK_STATUS.WATCHING }) : openAuth())}>
        <Bookmark className="size-4" /> 담기
      </button>
    );
  }
  return (
    <select className="field w-auto border-brand-200 bg-brand-50 py-1.5 font-semibold text-brand-700" aria-label="담은 공고 상태"
      value={status} disabled={track.isPending}
      onChange={(event) => track.mutate({ noticeId, status: event.target.value === '' ? null : event.target.value as TrackStatus })}>
      {TRACK_STATUSES.map((option) => <option key={option}>{option}</option>)}
      <option value="">담은 목록에서 빼기</option>
    </select>
  );
}

/** 추가 조건 문장 하나. 사용자가 직접 해당 여부를 답한다. */
function RequirementRow({ noticeId, requirement }: { noticeId: string; requirement: RequirementState }) {
  const { userId, enabled, openAuth } = useAuth();
  const answer = useAnswer();
  const choose = (met: boolean) => {
    if (!userId) return openAuth();
    answer.mutate({ noticeId, requirement: requirement.text, met: requirement.met === met ? null : met });
  };
  const button = (met: boolean, label: string, Icon: typeof Check, active: string) => (
    <button type="button" disabled={answer.isPending} aria-pressed={requirement.met === met} onClick={() => choose(met)}
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold ${requirement.met === met ? active : 'border-line bg-white text-muted hover:text-ink'}`}>
      <Icon className="size-3.5" /> {label}
    </button>
  );
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-3 py-2">
      <span className="text-sm">
        {requirement.text}
        {requirement.by && <span className="ml-1.5 text-xs text-muted">({requirement.by})</span>}
      </span>
      {enabled && (
        <span className="flex gap-1.5">
          {button(true, '해당', Check, 'border-emerald-300 bg-emerald-50 text-emerald-700')}
          {button(false, '해당 없음', X, 'border-slate-300 bg-slate-200 text-slate-700')}
        </span>
      )}
    </li>
  );
}

function CheckRow({ noticeId, check }: { noticeId: string; check: CheckResult }) {
  return (
    <li className="py-2.5">
      <div className="flex items-start gap-3">
        <span className="w-16 shrink-0 pt-0.5 text-xs font-medium text-muted">{check.name}</span>
        <VerdictBadge verdict={check.verdict} />
        <span className="min-w-0 flex-1 text-sm text-ink">
          {check.requirements ? null : check.reason ?? <span className="text-muted">근거는 유료 플랜에서 볼 수 있습니다</span>}
        </span>
      </div>
      {check.requirements && (
        <ul className="mt-2 space-y-1.5 sm:ml-19">
          {check.requirements.map((requirement) => <RequirementRow key={requirement.text} noticeId={noticeId} requirement={requirement} />)}
        </ul>
      )}
    </li>
  );
}

export function NoticeCard({ item, trackStatus, defaultOpen = false }: { item: Item; trackStatus: TrackStatus | null; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const { notice, daysLeft, verdict, checks } = item;
  const { rounds, gap, locked } = item as ReportItem;
  const support = formatSupport(notice.supportType, notice.maxAmountKrw);
  const evidence = EVIDENCE_LABELS.map(({ key, label }) => ({ label, quote: notice.evidence?.[key] })).filter((entry) => entry.quote);
  const openRequirements = checks.flatMap((check) => check.requirements ?? []).filter((requirement) => requirement.met === null).length;

  return (
    <article className="card overflow-hidden">
      <div className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <DdayChip daysLeft={daysLeft} />
          <VerdictBadge verdict={verdict} prefix="자격 " />
          {rounds && rounds > 1 && <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600">같은 사업 공고 {rounds}건</span>}
          <span className="ml-auto text-xs text-muted">{notice.source}</span>
        </div>

        <h3 className="mt-2.5 text-base font-semibold leading-snug">
          <a href={notice.url} target="_blank" rel="noreferrer" className="hover:text-brand-700 hover:underline">
            {notice.title} <ExternalLink className="mb-0.5 inline size-3.5 text-muted" />
          </a>
        </h3>
        <p className="mt-1 text-sm text-muted">
          {[notice.org, notice.applyEnd && `${formatDate(notice.applyEnd)} 마감`].filter(Boolean).join(' · ')}
        </p>
        {support && <p className="mt-2 text-sm font-semibold tabular-nums text-ink">{support}</p>}
        <CheckChips checks={checks} />
        {gap && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <strong className="font-semibold">{gap.name}</strong>만 달랐습니다{gap.reason ? ` — ${gap.reason}` : ''}
          </p>
        )}

        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
          <button className="inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:underline" aria-expanded={open} onClick={() => setOpen(!open)}>
            {openRequirements > 0 && !open ? `확인할 조건 ${openRequirements}개 답하기` : `판정 근거 ${open ? '접기' : '보기'}`}
            <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
          <TrackControl noticeId={notice.id} status={trackStatus} />
        </div>
      </div>

      {open && (
        <div className="border-t border-line bg-white px-4 py-3 sm:px-5">
          {locked && (
            <p className="mb-1 flex items-center gap-1.5 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900">
              <Lock className="size-4 shrink-0" />
              <span>무료 플랜은 목록마다 앞의 3건만 판정 근거를 보여드립니다. <Link to="/pricing" className="font-semibold underline">요금 보기</Link></span>
            </p>
          )}
          <ul className="divide-y divide-line">
            {checks.map((check) => <CheckRow key={check.name} noticeId={notice.id} check={check} />)}
          </ul>
          {evidence.length > 0 && (
            <div className="mt-2 border-t border-line pt-3">
              <p className="text-xs font-medium text-muted">공고 원문에서 찾은 근거</p>
              <dl className="mt-1.5 space-y-1.5">
                {evidence.map(({ label, quote }) => (
                  <div key={label} className="flex gap-3 text-sm">
                    <dt className="w-16 shrink-0 text-xs text-muted">{label}</dt>
                    <dd className="min-w-0 flex-1 border-l-2 border-line pl-2.5 text-slate-700">{quote}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          {verdict !== VERDICT.PASS && <p className="mt-3 text-xs text-muted">확인하지 못한 조건은 공고 원문에서 직접 확인해 주세요.</p>}
        </div>
      )}
    </article>
  );
}
