import { useQuery } from '@tanstack/react-query';
import { getFeatures } from '../services/featuresService';

/** Unfinished features stay hidden until the server says otherwise. Straightening is on unless it says not to. */
export function useFeatures() {
  const { data } = useQuery({ queryKey: ['features'], queryFn: getFeatures });
  return { liveLookup: data?.liveLookup === true, sleeveStraightening: data?.sleeveStraightening !== false };
}
