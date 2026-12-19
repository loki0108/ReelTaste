function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable: ${name}`);
  }
  return value;
}

// Browsers only send a Secure cookie over https. Docker Compose serves the app
// over plain http on this machine, so it is the one place that turns this off
export function secureCookies(env = process.env): boolean {
  return env.NODE_ENV === "production" && env.COOKIE_SECURE !== "false";
}

export const config = {
  databaseUrl: required("DATABASE_URL"),
  port: Number(process.env.PORT ?? 3000),

  // Only this machine can connect, unless a container sets it to 0.0.0.0
  host: process.env.HOST ?? "127.0.0.1",
};