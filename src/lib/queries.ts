// 서버 데이터 훅.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AlertsResponse, AnswerRequest, MeResponse, MetaResponse, MeUpdateRequest, Profile, ReportRequest, ReportResponse, TrackStatus,
} from '../../shared/types.js';
import { api } from './api.js';
import { useAuth } from './auth.js';

export function useMeta() {
  return useQuery({ queryKey: ['meta'], queryFn: () => api<MetaResponse>('/meta'), staleTime: 5 * 60_000 });
}

export function useMe() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['me', userId],
    queryFn: () => api<MeResponse>('/me'),
    enabled: Boolean(userId),
    staleTime: 60_000,
  });
}

export function useReport(profile: Profile, windowDays: number, view: 'summary' | 'full', facts?: Record<string, boolean>) {
  const { userId, loading } = useAuth();
  return useQuery({
    queryKey: ['report', userId, profile, windowDays, view, facts],
    queryFn: () => api<ReportResponse>('/report', { body: { profile, facts, windowDays, view } satisfies ReportRequest }),
    enabled: !loading,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

export function useAlerts() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['alerts', userId],
    queryFn: () => api<AlertsResponse>('/alerts'),
    enabled: Boolean(userId),
    refetchInterval: 60_000,
  });
}

/** 계정에 쌓인 값이 바뀌면 판정 결과도 달라지므로 리포트를 다시 받는다. */
function useAccountMutation<Input>(send: (input: Input) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: ['report'] }),
      queryClient.invalidateQueries({ queryKey: ['me'] }),
    ]),
  });
}

export const useTrack = () => useAccountMutation(({ noticeId, status }: { noticeId: string; status: TrackStatus | null }) =>
  api(`/me/tracked/${encodeURIComponent(noticeId)}`, { method: 'PUT', body: { status } }));

export const useAnswer = () => useAccountMutation(({ noticeId, ...body }: AnswerRequest & { noticeId: string }) =>
  api(`/me/answers/${encodeURIComponent(noticeId)}`, { method: 'PUT', body }));

export function usePushTest() {
  return useMutation({ mutationFn: () => api('/me/push-test', { method: 'POST' }) });
}

export const useUpdateMe = () => useAccountMutation((body: MeUpdateRequest) => api('/me', { method: 'PUT', body }));
