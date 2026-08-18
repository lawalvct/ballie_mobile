import { Redirect } from 'expo-router';

/**
 * Verified Android App Link entry point for https://ballie.co/download.
 * The root route sends authenticated users to the dashboard and everyone
 * else to login after the auth store has finished hydrating.
 */
export default function DownloadEntry() {
  return <Redirect href="/" />;
}
