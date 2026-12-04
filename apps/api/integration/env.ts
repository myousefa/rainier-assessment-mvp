// Settings the integration tests need. A missing one stops them with a clear message, instead
// of letting a client fall back to its defaults and reach some other local database.

export function requireEnv(name: string): string {
  const value = Bun.env[name];
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env.`);
  return value;
}
