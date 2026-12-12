import { Topbar } from '@/components/Topbar'
import { Icon } from '@/components/Icon'
import { Page } from '@/components/Page'
import { relativeTime } from '@/lib/format'

export type AndroidApk = {
  url: string
  sizeBytes: number
  builtAt: string
}

function megabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function AndroidRoute({ apk }: { apk: AndroidApk | null }) {
  return (
    <div className="flex h-full flex-col">
      <Topbar title="Android client" subtitle="Same workspace, smaller screen" />

      <div className="scroll flex-1 overflow-auto">
        <Page maxWidth={720}>
          {apk ? (
            <div className="card px-6 py-8 text-center">
              <span className="grid mx-auto h-10 w-10 place-items-center rounded-xl bg-fill text-mute">
                <Icon name="phone" size={18} />
              </span>
              <div className="mt-3 text-[13px] font-semibold">Install the Android app</div>
              <div className="mt-1 text-[12px] text-mute">
                {megabytes(apk.sizeBytes)} · built {relativeTime(apk.builtAt)}
              </div>
              <a href={apk.url} download="client.apk" className="btn btn-accent mt-4 inline-flex items-center gap-2">
                <Icon name="download" size={14} />
                Download client.apk
              </a>
            </div>
          ) : (
            <div className="card px-6 py-10 text-center">
              <span className="grid mx-auto h-10 w-10 place-items-center rounded-xl bg-fill text-mute">
                <Icon name="phone" size={18} />
              </span>
              <div className="mt-3 text-[13px] font-semibold">The APK has not been built yet</div>
              <div className="mt-1 text-[12px] text-mute">
                Build it with{' '}
                <code className="mono">docker compose -f deploy/app/docker-compose.yml run --rm --build mobile</code>
              </div>
            </div>
          )}

          <div className="card mt-4 px-6 py-5 text-[12px] text-mute">
            <div className="text-[13px] font-semibold text-ink">Point the app at this server</div>
            <p className="mt-1">
              On the sign-in screen tap <strong>Change</strong> next to “Server”, or open Settings → Server address.
              The address is saved on the device.
            </p>
            <ul className="mt-2 list-disc pl-5">
              <li>
                Android emulator: <code className="mono">http://10.0.2.2:8080</code>
              </li>
              <li>
                Phone on the same network: <code className="mono">http://&lt;this computer’s LAN IP&gt;:8080</code>
              </li>
            </ul>
          </div>
        </Page>
      </div>
    </div>
  )
}
