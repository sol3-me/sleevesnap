import { useQuery } from '@tanstack/react-query';
import { getFeatures } from '../services/featuresService';

/** Unfinished features this user may see. All hidden until the server says otherwise. */
export function useFeatures() {
  const { data } = useQuery({ queryKey: ['features'], queryFn: getFeatures });
  return { liveLookup: data?.liveLookup === true, sleeveStraightening: data?.sleeveStraightening === true };
}
