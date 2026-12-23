// The one fetch every outside-service client uses.
// It adds a timeout and turns every failure into an IntegrationError whose
// message is safe to show: no key, no header and no URL ever goes into it.
import "server-only";

export class IntegrationError extends Error {
  readonly service: string;
  /** HTTP status, when the service answered. */
  readonly status?: number;
  /** The service's own error code or name, when it sent one. */
  readonly code?: string;

  constructor(
    service: string,
    message: string,
    options: { status?: number; code?: string } = {},
  ) {
    super(message);
    this.name = "IntegrationError";
    this.service = service;
    this.status = options.status;
    this.code = options.code;
  }
}

export type FetchJsonOptions = {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  /** Sent as a JSON body. */
  json?: unknown;
  /** Sent as a form body (application/x-www-form-urlencoded). */
  form?: Record<string, string>;
  /** Default 15 seconds. */
  timeoutMs?: number;
  /** Values (keys, tokens) to blank out if the service echoes them back. */
  secrets?: string[];
};

const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_MESSAGE_LENGTH = 200;

function scrub(text: string, secrets: string[] = []): string {
  let clean = text;
  for (const secret of secrets) {
    if (secret) clean = clean.split(secret).join("[hidden]");
  }
  // A URL may carry a key in its query string. Never repeat one.
  clean = clean.replace(/https?:\/\/\S+/g, "[link]");
  return clean.length > MAX_MESSAGE_LENGTH
    ? `${clean.slice(0, MAX_MESSAGE_LENGTH)}…`
    : clean;
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return undefined;
}

/** Pulls a short reason and code out of the error shapes the services use. */
function readError(body: unknown): { message?: string; code?: string } {
  if (!body || typeof body !== "object") return {};
  const b = body as Record<string, unknown>;
  const nested =
    b.error && typeof b.error === "object"
      ? (b.error as Record<string, unknown>)
      : undefined;
  const first =
    Array.isArray(b.errors) && b.errors[0] && typeof b.errors[0] === "object"
      ? (b.errors[0] as Record<string, unknown>)
      : undefined;
  return {
    message: firstString(
      typeof b.error === "string" ? b.error : undefined,
      nested?.message,
      first?.details,
      b.message,
      b.description,
    ),
    code: firstString(nested?.status, first?.id, b.code, b.name, b.error_code),
  };
}

/**
 * Calls a service and returns its parsed JSON body.
 * Throws IntegrationError on a timeout, a network failure, a non-2xx answer
 * or a body that is not JSON. Parse the result with zod in the client.
 */
export async function fetchJson(
  service: string,
  url: string,
  options: FetchJsonOptions = {},
): Promise<unknown> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...options.headers,
  };
  let body: string | undefined;
  if (options.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.json);
  } else if (options.form) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(options.form).toString();
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: options.method ?? (body === undefined ? "GET" : "POST"),
      headers,
      body,
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (error) {
    const timedOut =
      error instanceof Error &&
      (error.name === "TimeoutError" || error.name === "AbortError");
    throw new IntegrationError(
      service,
      timedOut
        ? `${service} did not answer within ${Math.round(timeoutMs / 1000)} seconds.`
        : `Could not reach ${service}.`,
    );
  }

  const text = await response.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    parsed = undefined;
  }

  if (!response.ok) {
    const { message, code } = readError(parsed);
    throw new IntegrationError(
      service,
      `${service} answered ${response.status}${
        message ? `: ${scrub(message, options.secrets)}` : "."
      }`,
      { status: response.status, code },
    );
  }

  if (parsed === undefined) {
    throw new IntegrationError(
      service,
      `${service} sent an answer that is not JSON.`,
      { status: response.status },
    );
  }
  return parsed;
}

/** For a response that did not match the zod schema. Names fields, never values. */
export function badShape(service: string, what: string): IntegrationError {
  return new IntegrationError(
    service,
    `${service} sent an unexpected answer (${what}).`,
  );
}
