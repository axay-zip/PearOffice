// Shared error reporting and API self-check helpers for ONLYOFFICE sdkjs adapters.

/**
 * Emits a structured engine error without swallowing exceptions silently.
 * Always logs to console.error and dispatches an "engine-notice" event so the UI can inform the user.
 */
export function reportEngineError(adapter, scope, err, fallbackMessage) {
  console.error(`[${scope}]`, err);
  const message = fallbackMessage || err?.message || `Action failed (${scope}).`;
  adapter?.dispatchEvent?.(new CustomEvent("engine-notice", { detail: message }));
}

/**
 * Runs an engine call safely, logging and surfacing errors instead of swallowing them in catch {}.
 */
export function tryEngine(adapter, scope, fn, fallbackValue) {
  try {
    return fn();
  } catch (err) {
    reportEngineError(adapter, scope, err);
    return fallbackValue;
  }
}

/**
 * Verifies required sdkjs API methods exist after engine startup and logs any missing methods immediately.
 */
export function verifyEngineMethods(api, suite, methodNames) {
  if (!api) {
    console.error(`[${suite}] API instance is null after startup.`);
    return [];
  }
  const missing = methodNames.filter((name) => typeof api[name] !== "function");
  if (missing.length) {
    console.warn(`[${suite}] Missing expected sdkjs methods:`, missing);
  }
  return missing;
}
