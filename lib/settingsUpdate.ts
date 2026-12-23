import type { MutationOptions, QueryClient } from '@tanstack/react-query';
import type { UserSettings, UserSettingsUpdate } from '../services/settingsService';

export const settingsQueryKey = ['settings'] as const;

/** Shows a changed setting at once, then saves it. */
export function settingsUpdate(
  queryClient: QueryClient,
  save: (update: UserSettingsUpdate) => Promise<UserSettings>,
  _onFailed: (error: Error) => void,
) {
  return {
    mutationFn: save,
    onMutate: async (update) => {
      await queryClient.cancelQueries({ queryKey: settingsQueryKey });
      const previous = queryClient.getQueryData<UserSettings>(settingsQueryKey);
      if (previous) queryClient.setQueryData<UserSettings>(settingsQueryKey, { ...previous, ...update });
      return { previous };
    },
    onError: (_err, _update, context) => {
      if (context?.previous) queryClient.setQueryData(settingsQueryKey, context.previous);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: settingsQueryKey });
    },
  } satisfies MutationOptions<UserSettings, Error, UserSettingsUpdate, { previous?: UserSettings }>;
}
