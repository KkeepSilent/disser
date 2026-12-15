export function emailInput(value: unknown): string {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[A-Za-z0-9._%+!-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) throw new Error("Введите корректный email латиницей.");
  return email;
}

export function registrationInput(value: unknown): { username: string; email: string; password: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Проверьте данные регистрации.");
  const body = value as Record<string, unknown>;
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!/^[A-Za-z0-9_-]{6,32}$/.test(username)) throw new Error("Логин: 6–32 символа — латинские буквы, цифры, дефис или подчёркивание.");
  if (password.length < 8 || password.length > 72 || /[^\x21-\x7E]/.test(password)) throw new Error("Пароль: 8–72 символа — латинские буквы, цифры и знаки, без пробелов.");
  if (body.password_confirmation !== password) throw new Error("Пароли не совпадают.");
  return { username: username.toLowerCase(), email: emailInput(body.email), password };
}
