import { Topbar } from '@/components/Topbar'
import { Icon } from '@/components/Icon'
import { I18nProvider } from '@/components/I18nProvider'
import { Page } from '@/components/Page'
import { useT, type Locale } from '@/i18n'
import { relativeTime } from '@/lib/format'

export type AndroidApk = {
  url: string
  sizeBytes: number
  builtAt: string
}

function megabytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1)
}

export function AndroidRoute({ locale, apk }: { locale: Locale; apk: AndroidApk | null }) {
  return (
    <I18nProvider locale={locale}>
      <Android apk={apk} />
    </I18nProvider>
  )
}

function Android({ apk }: { apk: AndroidApk | null }) {
  const t = useT()
  return (
    <div className="flex h-full flex-col">
      <Topbar title={t('nav.android')} subtitle={t('android.subtitle')} />

      <div className="scroll flex-1 overflow-auto">
        <Page maxWidth={720}>
          {apk ? (
            <div className="card px-6 py-8 text-center">
              <span className="grid mx-auto h-10 w-10 place-items-center rounded-xl bg-fill text-mute">
                <Icon name="phone" size={18} />
              </span>
              <div className="mt-3 text-[13px] font-semibold">{t('android.installTitle')}</div>
              <div className="mt-1 text-[12px] text-mute">
                {t('android.apkMeta', { size: megabytes(apk.sizeBytes), time: relativeTime(t, apk.builtAt) })}
              </div>
              <a href={apk.url} download="client.apk" className="btn btn-accent mt-4 inline-flex items-center gap-2">
                <Icon name="download" size={14} />
                {t('android.download')}
              </a>
            </div>
          ) : (
            <div className="card px-6 py-10 text-center">
              <span className="grid mx-auto h-10 w-10 place-items-center rounded-xl bg-fill text-mute">
                <Icon name="phone" size={18} />
              </span>
              <div className="mt-3 text-[13px] font-semibold">{t('android.notBuiltTitle')}</div>
              <div className="mt-1 text-[12px] text-mute">
                {t('android.notBuiltBody')}{' '}
                <code className="mono">docker compose -f deploy/app/docker-compose.yml run --rm --build mobile</code>
              </div>
            </div>
          )}

          <div className="card mt-4 px-6 py-5 text-[12px] text-mute">
            <div className="text-[13px] font-semibold text-ink">{t('android.pointTitle')}</div>
            <p className="mt-1">{t('android.pointBody')}</p>
            <ul className="mt-2 list-disc pl-5">
              <li>
                {t('android.emulator')} <code className="mono">http://10.0.2.2:8080</code>
              </li>
              <li>
                {t('android.sameNetwork')} <code className="mono">http://&lt;{t('android.lanIp')}&gt;:8080</code>
              </li>
            </ul>
          </div>
        </Page>
      </div>
    </div>
  )
}
