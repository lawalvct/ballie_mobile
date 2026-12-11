import { router, type Href } from 'expo-router';

/**
 * Go back when there is a screen to return to; otherwise open `fallback`.
 * A screen opened directly (a deep link, a browser refresh or a typed URL) has
 * no history, and `router.back()` alone would do nothing and log an error.
 */
export function goBack(fallback: Href = '/(tabs)'): void {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace(fallback);
}
