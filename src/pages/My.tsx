// 내 공고: 저장한 공고와 진행 상태.
import { useState } from 'react';
import { Link } from 'react-router';
import { TRACK_STATUSES } from '../../shared/constants.js';
import type { TrackStatus } from '../../shared/types.js';
import { NoticeCard } from '../components/NoticeCard.js';
import { CardSkeletons, Chips, EmptyState, ErrorState, LoginRequired, PageHeader, Spinner } from '../components/ui.js';
import { useAuth } from '../lib/auth.js';
import { useSettingsReport } from '../lib/settings.js';

const ALL = '전체';
type Filter = TrackStatus | typeof ALL;

export function My() {
  const { userId, loading } = useAuth();
  const report = useSettingsReport('summary');
  const [filter, setFilter] = useState<Filter>(ALL);

  if (loading) return <Spinner />;
  if (!userId) {
    return (
      <>
        <PageHeader title="내 공고" />
        <LoginRequired title="관심 있는 공고를 저장해 두세요">로그인하면 공고를 저장하고, 마감 7일 전과 1일 전에 메일로 알려드립니다.</LoginRequired>
      </>
    );
  }

  const tracked = report.data?.tracked;
  const count = (status: TrackStatus) => tracked?.filter((item) => item.status === status).length ?? 0;
  const options = [
    { value: ALL as Filter, label: ALL, count: tracked?.length },
    ...TRACK_STATUSES.filter((status) => count(status) > 0).map((status) => ({ value: status as Filter, label: status, count: count(status) })),
  ];
  const shown = tracked?.filter((item) => filter === ALL || item.status === filter);

  return (
    <div className="space-y-4">
      <PageHeader title="내 공고" description="‘관심’ 상태인 공고는 마감 7일 전과 1일 전에 다시 알려드립니다." />

      {!tracked || !shown ? (
        report.isError ? <ErrorState error={report.error} onRetry={() => report.refetch()} /> : <CardSkeletons />
      ) : tracked.length === 0 ? (
        <EmptyState title="아직 저장한 공고가 없습니다">
          <p>공고 카드의 ‘저장’을 누르면 여기에 모입니다.</p>
          <Link to="/notices" className="btn-primary mt-5">공고 보러 가기</Link>
        </EmptyState>
      ) : (
        <>
          {options.length > 2 && <Chips label="진행 상태" options={options} value={filter} onChange={setFilter} />}
          <div className="space-y-3">
            {shown.length === 0
              ? <EmptyState title="이 상태의 공고가 없습니다"><button className="link" onClick={() => setFilter(ALL)}>전체 보기</button></EmptyState>
              : shown.map((item) => <NoticeCard key={item.notice.id} item={item} trackStatus={item.status} />)}
          </div>
        </>
      )}
    </div>
  );
}
