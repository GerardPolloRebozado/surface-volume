import { Topbar } from '@/components/Topbar'
import { Icon } from '@/components/Icon'
import { I18nProvider } from '@/components/I18nProvider'
import { Page } from '@/components/Page'
import { useT, type Locale } from '@/i18n'

export function AndroidRoute({ locale }: { locale: Locale }) {
  return (
    <I18nProvider locale={locale}>
      <Android />
    </I18nProvider>
  )
}

function Android() {
  const t = useT()
  return (
    <div className="flex h-full flex-col">
      <Topbar title={t('nav.android')} subtitle={t('android.subtitle')} />

      <div className="scroll flex-1 overflow-auto">
        <Page maxWidth={720}>
          <div className="card px-6 py-10 text-center">
            <span className="grid mx-auto h-10 w-10 place-items-center rounded-xl bg-fill text-mute">
              <Icon name="phone" size={18} />
            </span>
            <div className="mt-3 text-[13px] font-semibold">{t('android.emptyTitle')}</div>
            <div className="mt-1 text-[12px] text-mute">
              {t('android.emptyBody')}
            </div>
          </div>
        </Page>
      </div>
    </div>
  )
}
