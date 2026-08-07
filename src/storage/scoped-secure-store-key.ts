const VALID_NAMESPACE = /^[A-Za-z0-9._-]+$/;
const NUMERIC_SESSION_SCOPE = /^(\d+):(\d+)$/;

/**
 * Converts the SQLite session scope (`userId:tenantId`) into an Expo
 * SecureStore-safe key without changing the scope used anywhere else.
 */
export function scopedSecureStoreKey(namespace: string, scopeKey: string): string {
  if (!VALID_NAMESPACE.test(namespace)) {
    throw new Error(
      'SecureStore namespace must contain only letters, numbers, periods, hyphens, or underscores.',
    );
  }

  const scope = NUMERIC_SESSION_SCOPE.exec(scopeKey);
  if (!scope) {
    throw new Error('SecureStore session scope must use the numeric userId:tenantId format.');
  }

  const [, userId, tenantId] = scope;
  return `${namespace}.u${userId}.t${tenantId}`;
}
