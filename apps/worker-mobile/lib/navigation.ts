import { router, type Href } from 'expo-router';
import { Platform } from 'react-native';

/**
 * One step back to the screen the person just left.
 * On web, the browser history is the source of truth. Replacing the route when
 * the URL has not changed yet sends people to Home instead of that screen.
 */
export function navigateBack(fallback: Href = '/(tabs)') {
  if (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    window.history.length > 1
  ) {
    window.history.back();
    return;
  }

  if (router.canGoBack()) {
    router.back();
    return;
  }

  router.replace(fallback);
}
