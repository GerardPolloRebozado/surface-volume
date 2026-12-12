export function isPublicPath(pathname: string): boolean {
  const publicPaths = ['/', '/signin', '/register', '/api/health']
  return (
    publicPaths.includes(pathname) ||
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/_astro') ||
    pathname.startsWith('/favicon')
  )
}
