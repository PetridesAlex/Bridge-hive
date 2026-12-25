import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import {
  assignmentsFromDemoCatalog,
  fetchAppReviewDemoCatalog,
} from '@/lib/app-review-demo';
import {
  getMyAssignments,
  type AssignmentWithShift,
} from '@/lib/queries';
import { useAuth } from '@/providers/AuthProvider';

export function useAssignments(workerId?: string | null) {
  const { isAppReviewDemo } = useAuth();
  const [assignments, setAssignments] = useState<AssignmentWithShift[]>([]);
  const [loading, setLoading] = useState(Boolean(workerId));
  const [error, setError] = useState<string>();
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const currentRequest = ++requestId.current;
    if (!workerId) {
      if (currentRequest !== requestId.current) return;
      setAssignments([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(undefined);
    if (isAppReviewDemo) {
      const catalog = await fetchAppReviewDemoCatalog();
      if (currentRequest !== requestId.current) return;
      if (catalog.error || !catalog.data) {
        setError(catalog.error ?? 'Could not load demonstration work.');
        setAssignments([]);
      } else {
        setAssignments(assignmentsFromDemoCatalog(catalog.data, workerId));
      }
      setLoading(false);
      return;
    }
    const result = await getMyAssignments(workerId);
    if (currentRequest !== requestId.current) return;
    if (result.error) setError(result.error);
    else setAssignments(result.data);
    setLoading(false);
  }, [workerId, isAppReviewDemo]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  return { assignments, loading, error, refresh };
}
