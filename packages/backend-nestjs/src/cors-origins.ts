const LOCAL_ORIGINS = [
  'http://localhost:4321',
  'http://127.0.0.1:4321',
  'http://localhost:8081',
  'http://localhost:3000',
  'http://10.0.2.2:8080',
  'http://10.0.2.2:8081',
  '*',
];

export function corsOrigins(webUrl: string | undefined): string[] {
  const origins = [...LOCAL_ORIGINS];
  const extra = webUrl?.trim().replace(/\/$/, '');
  if (extra && !origins.includes(extra)) origins.push(extra);
  return origins;
}
