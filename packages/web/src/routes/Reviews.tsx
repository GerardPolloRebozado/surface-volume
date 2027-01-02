import { useState } from 'react'
import { I18nProvider } from '../components/I18nProvider'
import { useI18n } from '../i18n'
import { decideReview, type ReviewTask } from '../lib/reviews'
import type { Locale } from '../i18n/locales'

function stringifyValue(value: unknown): string {
  if (typeof value === 'string') return value
  return JSON.stringify(value ?? null, null, 2)
}

function parseEdited(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

function ReviewsRouteInner({
  initialReviews,
  token,
  backend,
}: {
  initialReviews: ReviewTask[]
  token: string
  backend: string
}) {
  const { t } = useI18n()
  const [reviews, setReviews] = useState(initialReviews)
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')

  async function decide(review: ReviewTask, action: 'approve' | 'reject' | 'edit') {
    setBusyId(review.id)
    setError('')
    try {
      const body =
        action === 'edit'
          ? { action, value: parseEdited(edits[review.id] ?? '') }
          : { action }
      await decideReview(token, backend, review.id, body)
      setReviews((current) => current.filter((item) => item.id !== review.id))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusyId('')
    }
  }

  return (
    <main>
      <div className="mx-auto max-w-[900px] px-6 py-8">
        <h1 className="text-[28px] font-black tracking-tight">{t('reviews.title')}</h1>
        <p className="mt-1 text-[14px] text-mute">{t('reviews.subtitle')}</p>
        {error ? (
          <p role="alert" className="err mt-4">
            {error}
          </p>
        ) : null}
        {reviews.length === 0 ? (
          <p className="mt-8 text-[14px] text-mute">{t('reviews.empty')}</p>
        ) : (
          <div className="mt-6 space-y-4">
            {reviews.map((review) => {
              const proposed = (review.proposedOutput as { value?: unknown } | null)?.value
              const editText = edits[review.id] ?? stringifyValue(proposed)
              return (
                <article key={review.id} className="card space-y-3 p-4 sm:p-5">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-[13px] font-semibold">
                      {t('reviews.workflow')}: {review.workflowId.slice(0, 8)}
                    </span>
                    <span className="text-[12px] text-mute">
                      {review.nodeId} · {t('reviews.expires')}{' '}
                      {new Date(review.expiresAt).toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <div className="text-[12px] font-semibold">{t('reviews.proposed')}</div>
                    <pre className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-fill p-3 font-mono text-[12px]">
                      {stringifyValue(proposed)}
                    </pre>
                  </div>
                  <label className="block">
                    <span className="label">{t('reviews.editValue')}</span>
                    <textarea
                      className="input mt-1 font-mono text-[12px]"
                      rows={3}
                      value={editText}
                      onChange={(event) =>
                        setEdits((current) => ({ ...current, [review.id]: event.target.value }))
                      }
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-accent btn-sm"
                      disabled={busyId === review.id}
                      onClick={() => void decide(review, 'approve')}
                    >
                      {t('reviews.approve')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busyId === review.id}
                      onClick={() => void decide(review, 'edit')}
                    >
                      {t('reviews.editValue')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm text-bad"
                      disabled={busyId === review.id}
                      onClick={() => void decide(review, 'reject')}
                    >
                      {t('reviews.reject')}
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </main>
  )
}

export function ReviewsRoute(props: {
  locale: Locale
  reviews: ReviewTask[]
  token: string
  backend: string
}) {
  return (
    <I18nProvider locale={props.locale}>
      <ReviewsRouteInner initialReviews={props.reviews} token={props.token} backend={props.backend} />
    </I18nProvider>
  )
}
