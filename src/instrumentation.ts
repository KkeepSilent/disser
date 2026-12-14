export async function onRequestError(error: unknown) {
  const { captureServerError } = await import("@/lib/sentry");
  await captureServerError(error);
}
