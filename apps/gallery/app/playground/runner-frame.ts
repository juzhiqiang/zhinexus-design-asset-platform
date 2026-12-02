import { ipPreviewMode, type PreviewGrant } from '../lib/preview-validation';
import { PLAYGROUND_LIMITS } from './playground-contracts';

export function getRunnerSandboxAttribute(grant: PreviewGrant | null): string {
  const opaque = grant ? grant.isolation === 'ip-port' : ipPreviewMode;
  return opaque ? 'allow-scripts' : 'allow-scripts allow-same-origin';
}

const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g;
const GRANT_QUERY_RE = /([?&]grant=)[A-Za-z0-9_-]{16,}/gi;
const AUTH_HEADER_RE = /\b(Authorization|Cookie|Set-Cookie)\s*:\s*[^\r\n]+/gi;

function scrubSensitiveText(input: string, maxLength: number): string {
  return input
    .replace(AUTH_HEADER_RE, '$1: [REDACTED]')
    .replace(BEARER_RE, 'Bearer [REDACTED]')
    .replace(JWT_RE, '[REDACTED_TOKEN]')
    .replace(GRANT_QUERY_RE, '$1[REDACTED]')
    .slice(0, maxLength);
}

export function sanitizeRuntimeError(
  message: string,
  stack?: string,
): { message: string; stack?: string } {
  const cleanMessage = scrubSensitiveText(message || '组件运行发生未知异常', PLAYGROUND_LIMITS.maxMessageLength);
  const cleanStack = stack ? scrubSensitiveText(stack, PLAYGROUND_LIMITS.maxStackLength) : undefined;
  return cleanStack ? { message: cleanMessage, stack: cleanStack } : { message: cleanMessage };
}
