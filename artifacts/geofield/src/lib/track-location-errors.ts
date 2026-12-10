export interface TrackLocationError { code: number; message?: string }

/** A watcher callback failure is not proof that the watcher stopped.
 * iOS forwards non-permission Core Location errors without a plugin code while
 * retaining the watcher. Only explicit denial terminates the recording here;
 * addWatcher promise rejection handles failures to establish the service.
 * Android also reports an uncoded "Service not running" callback: retain its
 * fatal handling rather than leave a dead service marked as recording.
 */
export function trackLocationError(failure: { code?: string; message?: string }, platform: string): TrackLocationError {
  const code = failure.code === 'NOT_AUTHORIZED' ? 1
    : failure.code || platform === 'ios' ? 2 : 4;
  return { code, message: failure.message };
}
