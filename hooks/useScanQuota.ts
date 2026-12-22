import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getScanQuota, resetScanQuota } from '../services/vinylService';

const scanQuotaQueryKey = ['scan-quota'] as const;

export function useScanQuotaQuery() {
  // Always refetched on mount: scanning changes it outside this cache.
  return useQuery({ queryKey: scanQuotaQueryKey, queryFn: getScanQuota, staleTime: 0 });
}

export function useResetScanQuotaMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: resetScanQuota,
    onSuccess: (quota) => queryClient.setQueryData(scanQuotaQueryKey, quota),
  });
}
