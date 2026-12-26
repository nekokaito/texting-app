const listeners = new Set();
const pending = new Set();
let retrying = false;

function publish() {
  const state = { visible: pending.size > 0, retrying };
  listeners.forEach((listener) => listener(state));
}

// subscribes to database issues
export function subscribeToDatabaseIssues(listener) {
  listeners.add(listener);
  publish();
  return () => listeners.delete(listener);
}

// recognizes a database availability error
function isDatabaseIssue(response) {
  return (
    response.status >= 500 && response.headers.get("X-Database-Error") === "1"
  );
}

// keep failed reads pending so retry can resume the screen's original load
export async function fetchWithDatabaseRetry(url, options) {
  const response = await fetch(url, options);
  if (
    (options?.method && options.method.toUpperCase() !== "GET") ||
    !isDatabaseIssue(response) ||
    !listeners.size ||
    options?.signal?.aborted
  ) {
    return response;
  }

  return new Promise((resolve, reject) => {
    let lastResponse = response;
    const finish = () => {
      options?.signal?.removeEventListener("abort", entry.dismiss);
      pending.delete(entry);
      publish();
    };
    const entry = {
      dismiss() {
        finish();
        resolve(lastResponse);
      },
      async retry() {
        try {
          const next = await fetch(url, options);
          if (isDatabaseIssue(next)) {
            lastResponse = next;
            return;
          }
          finish();
          resolve(next);
        } catch (error) {
          finish();
          reject(error);
        }
      },
    };
    pending.add(entry);
    options?.signal?.addEventListener("abort", entry.dismiss, { once: true });
    publish();
  });
}

// retries database reads
export async function retryDatabaseReads() {
  if (retrying || pending.size === 0) return;

  retrying = true;
  publish();
  await Promise.all([...pending].map((entry) => entry.retry()));
  retrying = false;
  publish();
}

// dismisses database issue
export function dismissDatabaseIssue() {
  if (retrying) return;

  [...pending].forEach((entry) => entry.dismiss());
}
