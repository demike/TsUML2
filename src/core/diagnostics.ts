export type DiagnosticLevel = "info" | "warn" | "error";

export type Diagnostic = {
  level: DiagnosticLevel;
  message: string;
  data?: unknown;
};

export interface DiagnosticsCollector {
  report(diagnostic: Diagnostic): void;
  info(message: string, data?: unknown): void;
  warn(message: string, data?: unknown): void;
  error(message: string, data?: unknown): void;
}

export const NullDiagnosticsCollector: DiagnosticsCollector = {
  report: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
};

let currentDiagnosticsCollector: DiagnosticsCollector = NullDiagnosticsCollector;

/** Returns the currently configured diagnostics collector (defaults to no-op). */
export function logger(): DiagnosticsCollector {
  return currentDiagnosticsCollector;
}

/**
 * Sets the diagnostics collector globally.
 * Returns the previously configured collector (useful for temporary overrides in tests).
 */
export function provideDiagnostics(collector: DiagnosticsCollector): DiagnosticsCollector {
  const previous = currentDiagnosticsCollector;
  currentDiagnosticsCollector = collector;
  return previous;
}

export function createArrayDiagnosticsCollector() {
  const diagnostics: Diagnostic[] = [];

  const collector: DiagnosticsCollector = {
    report: (diagnostic) => {
      diagnostics.push(diagnostic);
    },
    info: (message, data) => diagnostics.push({ level: "info", message, data }),
    warn: (message, data) => diagnostics.push({ level: "warn", message, data }),
    error: (message, data) => diagnostics.push({ level: "error", message, data }),
  };

  return { diagnostics, collector };
}

export function createConsoleDiagnosticsCollector(
  logger: Pick<Console, "log" | "warn" | "error"> = console,
): DiagnosticsCollector {
  // All diagnostics go to stderr so stdout stays clean for machine-readable
  // results (see docs/adr/0002-agent-facing-artifacts.md). Node has no
  // stderr "info", so info shares the error channel. Undefined data is omitted
  // so console.error never appends a stray "undefined".
  const emit = (fn: (msg: string, ...data: unknown[]) => void, message: string, data?: unknown) =>
    data === undefined ? fn(message) : fn(message, data);
  return {
    report: ({ level, message, data }) => {
      if (level === "warn") {
        emit(logger.warn, message, data);
      } else {
        emit(logger.error, message, data);
      }
    },
    info: (message, data) => emit(logger.error, message, data),
    warn: (message, data) => emit(logger.warn, message, data),
    error: (message, data) => emit(logger.error, message, data),
  };
}
