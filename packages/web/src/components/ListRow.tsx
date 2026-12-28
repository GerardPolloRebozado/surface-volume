import type { ReactNode } from 'react'

export function ListRow({
  leading,
  content,
  trailing,
}: {
  leading?: ReactNode
  content: ReactNode
  trailing?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3">
      {leading ? <div className="shrink-0">{leading}</div> : null}
      <div className="min-w-0 flex-1">{content}</div>
      {trailing ? <div className="flex min-w-0 flex-wrap items-center gap-2">{trailing}</div> : null}
    </div>
  )
}
