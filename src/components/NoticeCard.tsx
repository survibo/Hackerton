// 공고 한 건. 펼치면 조건별 판정과 근거가 나온다.
import { useState } from 'react';
import { Link } from 'react-router';
import { Bookmark, Check, ChevronDown, CircleHelp, ExternalLink, Lock, X } from 'lucide-react';
import { SUPPORT_TYPE, TRACK_STATUS, TRACK_STATUSES, VERDICT } from '../../shared/constants.js';
import type { Check as CheckResult, ReportItem, RequirementState, TrackStatus, TrackedItem, Verdict } from '../../shared/types.js';
import { useAuth } from '../lib/auth.js';
import { formatDate, formatDday, formatSupport } from '../lib/format.js';
import { useAnswer, useTrack } from '../lib/queries.js';
import { showToast } from '../lib/toast.js';
import { VerdictBadge } from './ui.js';

type Item = ReportItem | TrackedItem;

const EVIDENCE_LABELS = [
  { key: 'target', label: '신청 대상' },
  { key: 'industry', label: '업종' },
  { key: 'amount', label: '금액' },
] as const;

const CHIP: Record<Verdict, { Icon: typeof Check; tone: string }> = {
  [VERDICT.PASS]: { Icon: Check, tone: 'text-emerald-600' },
  [VERDICT.UNKNOWN]: { Icon: CircleHelp, tone: 'text-amber-600' },
  [VERDICT.FAIL]: { Icon: X, tone: 'text-faint' },
};

/** 조건별 판정을 펼치지 않고도 한눈에 보여준다. */
function CheckChips({ checks }: { checks: CheckResult[] }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1" aria-label="조건별 판정">
      {checks.map(({ name, verdict }) => {
        const { Icon, tone } = CHIP[verdict];
        return (
          <li key={name} className={`inline-flex items-center gap-1 text-[13px] font-medium ${tone}`} title={`${name}: ${verdict}`}>
            <Icon className="size-3.5" strokeWidth={2.5} aria-hidden /> {name}<span className="sr-only">: {verdict}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function DdayChip({ daysLeft }: { daysLeft: number }) {
  const tone = daysLeft < 0 ? 'bg-fill text-muted' : daysLeft <= 7 ? 'bg-red-50 text-red-600' : 'bg-brand-50 text-brand-700';
  return <span className={`whitespace-nowrap rounded-md px-2 py-1 text-xs font-bold leading-none tabular-nums ${tone}`}>{formatDday(daysLeft)}</span>;
}

/** 저장 버튼. 저장한 뒤에는 옆에서 진행 상태를 바꾼다. */
export function TrackControl({ noticeId, status }: { noticeId: string; status: TrackStatus | null }) {
  const { userId, enabled, openAuth } = useAuth();
  const track = useTrack();
  if (!enabled) return null;

  const change = (next: TrackStatus | null, done?: string) => {
    if (!userId) return openAuth();
    track.mutate({ noticeId, status: next }, {
      onSuccess: () => done && showToast(done),
      onError: () => showToast('저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'),
    });
  };

  return (
    <>
      {status && (
        <select className="h-9 rounded-lg bg-fill px-2 text-sm font-semibold text-body outline-none" aria-label="진행 상태"
          value={status} disabled={track.isPending} onChange={(event) => change(event.target.value as TrackStatus)}>
          {TRACK_STATUSES.map((option) => <option key={option}>{option}</option>)}
        </select>
      )}
      <button type="button" aria-pressed={Boolean(status)} disabled={track.isPending}
        onClick={() => (status ? change(null, '내 공고에서 뺐습니다') : change(TRACK_STATUS.WATCHING, '내 공고에 저장했습니다. 마감 전에 알려드릴게요.'))}
        className={`btn btn-sm ${status ? 'bg-brand-50 text-brand-700 hover:bg-brand-100' : 'bg-fill text-body hover:bg-line'}`}>
        <Bookmark className="size-4" fill={status ? 'currentColor' : 'none'} /> {status ? '저장됨' : '저장'}
      </button>
    </>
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
  const button = (met: boolean, label: string, active: string) => (
    <button type="button" disabled={answer.isPending} aria-pressed={requirement.met === met} onClick={() => choose(met)}
      className={`h-8 rounded-lg px-3 text-sm font-semibold transition-colors ${requirement.met === met ? active : 'bg-fill text-muted hover:text-ink'}`}>
      {label}
    </button>
  );
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl bg-white px-3.5 py-2.5">
      <span className="min-w-0 flex-1 basis-56 text-sm text-body">
        {requirement.text}
        {requirement.by && <span className="ml-1.5 text-xs text-faint">({requirement.by})</span>}
      </span>
      {enabled && (
        <span className="flex gap-1.5">
          {button(true, '해당', 'bg-emerald-600 text-white')}
          {button(false, '해당 없음', 'bg-slate-600 text-white')}
        </span>
      )}
    </li>
  );
}

function CheckRow({ noticeId, check }: { noticeId: string; check: CheckResult }) {
  const { Icon, tone } = CHIP[check.verdict];
  return (
    <li className="py-2.5">
      <div className="flex items-start gap-2.5">
        <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} strokeWidth={2.5} aria-label={check.verdict} />
        <span className="w-16 shrink-0 text-sm font-semibold">{check.name}</span>
        <span className="min-w-0 flex-1 text-sm text-body">
          {check.requirements
            ? <span className="text-muted">아래 조건에 해당하는지 답해 주세요.</span>
            : check.reason ?? <span className="text-faint">근거는 유료 플랜에서 볼 수 있습니다</span>}
        </span>
      </div>
      {check.requirements && (
        <ul className="mt-2 space-y-1.5">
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
  const cash = Boolean(notice.maxAmountKrw) && notice.supportType !== SUPPORT_TYPE.NON_CASH;
  const evidence = EVIDENCE_LABELS.map(({ key, label }) => ({ label, quote: notice.evidence?.[key] })).filter((entry) => entry.quote);
  const openRequirements = checks.flatMap((check) => check.requirements ?? []).filter((requirement) => requirement.met === null).length;

  return (
    <article className="card p-5">
      <div className="flex flex-wrap items-center gap-1.5">
        <DdayChip daysLeft={daysLeft} />
        <VerdictBadge verdict={verdict} prefix="자격 " />
        {rounds && rounds > 1 && <span className="rounded-md bg-fill px-2 py-1 text-xs font-medium leading-none text-muted">같은 사업 {rounds}건</span>}
        <span className="ml-auto text-xs text-faint">{notice.source}</span>
      </div>

      <h3 className="mt-3 text-[17px] font-bold leading-snug">{notice.title}</h3>
      <p className="mt-1 text-sm text-muted">
        {[notice.org, notice.applyEnd && `${formatDate(notice.applyEnd)} 마감`].filter(Boolean).join(' · ')}
      </p>
      {support && <p className={`mt-2.5 tabular-nums ${cash ? 'text-[17px] font-bold text-brand-600' : 'text-sm font-medium text-body'}`}>{support}</p>}
      {gap && (
        <div className="mt-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span><strong className="font-semibold">{gap.name}</strong>만 어긋났습니다</span>
            {gap.close && <span className="rounded-md bg-amber-200/70 px-1.5 py-0.5 text-xs font-bold leading-none">근소한 차이</span>}
            {gap.margin && <span className="font-semibold">{gap.margin}</span>}
          </p>
          {gap.reason
            ? <p className="mt-1 text-[13px] text-amber-900/80">{gap.reason}</p>
            : <p className="mt-1 text-[13px] text-amber-900/80">무엇이 얼마나 어긋났는지는 <Link to="/pricing" className="font-semibold underline">유료 플랜</Link>에서 볼 수 있습니다.</p>}
        </div>
      )}
      <CheckChips checks={checks} />

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button className={`btn btn-sm ${openRequirements > 0 && !open ? 'bg-amber-50 text-amber-800 hover:bg-amber-100' : 'bg-fill text-body hover:bg-line'}`}
          aria-expanded={open} onClick={() => setOpen(!open)}>
          {openRequirements > 0 && !open ? `조건 ${openRequirements}개 답하기` : '판정 근거'}
          <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        <span className="ml-auto flex items-center gap-2">
          <TrackControl noticeId={notice.id} status={trackStatus} />
          <a href={notice.url} target="_blank" rel="noreferrer" className="btn btn-sm bg-ink text-white hover:bg-body">
            원문 <ExternalLink className="size-3.5" />
          </a>
        </span>
      </div>

      {open && (
        <div className="mt-4 rounded-2xl bg-surface px-4 py-2">
          {locked && (
            <p className="mb-1 mt-2 flex items-start gap-2 rounded-xl bg-brand-50 px-3.5 py-2.5 text-sm text-brand-900">
              <Lock className="mt-0.5 size-4 shrink-0" />
              <span>무료 플랜은 목록마다 앞의 3건만 판정 근거를 보여드립니다. <Link to="/pricing" className="font-semibold underline">요금 보기</Link></span>
            </p>
          )}
          <ul className="divide-y divide-line">
            {checks.map((check) => <CheckRow key={check.name} noticeId={notice.id} check={check} />)}
          </ul>
          {evidence.length > 0 && (
            <div className="border-t border-line py-3">
              <p className="text-xs font-semibold text-muted">공고 원문에서 찾은 근거</p>
              <dl className="mt-2 space-y-2">
                {evidence.map(({ label, quote }) => (
                  <div key={label} className="text-sm">
                    <dt className="text-xs font-medium text-faint">{label}</dt>
                    <dd className="mt-0.5 border-l-2 border-line pl-2.5 leading-relaxed text-body">{quote}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          {verdict !== VERDICT.PASS && <p className="border-t border-line py-3 text-xs text-faint">확인하지 못한 조건은 공고 원문에서 직접 확인해 주세요.</p>}
        </div>
      )}
    </article>
  );
}
