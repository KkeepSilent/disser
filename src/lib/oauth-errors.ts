// Client-safe messages for /login?auth_error=<code> after Google sign-in.
export type OAuthErrorCode = "unavailable" | "cancelled" | "expired" | "failed" | "limit";

export const OAUTH_ERRORS: Record<OAuthErrorCode, string> = {
  unavailable: "Вход через Google пока не настроен.",
  cancelled: "Вход через Google отменён.",
  expired: "Сеанс входа через Google истёк. Попробуйте ещё раз.",
  failed: "Не удалось войти через Google. Попробуйте ещё раз.",
  limit: "Слишком много запросов. Повторите позже."
};

export function oauthErrorMessage(code: string | null): string | null {
  return code && Object.hasOwn(OAUTH_ERRORS, code) ? OAUTH_ERRORS[code as OAuthErrorCode] : null;
}
