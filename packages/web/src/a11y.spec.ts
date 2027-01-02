import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)))

function read(relative: string): string {
  return readFileSync(join(root, relative), 'utf8')
}

describe('web accessibility contracts', () => {
  it('darkens faint tokens so small text can meet 4.5:1', () => {
    const tokens = read('styles/tokens.css')
    assert.match(tokens, /--faint:\s*#5f5d66/)
    assert.match(tokens, /--faint:\s*#9a97a1/)
    assert.doesNotMatch(tokens, /--faint:\s*#8b8992/)
  })

  it('gives public pages a skip link and main landmark', () => {
    const base = read('layouts/Base.astro')
    assert.match(base, /publicShell/)
    assert.match(base, /href="#main"/)
    assert.doesNotMatch(base, /publicShell \? <a[\s\S]*<main/)
    assert.match(read('pages/register.astro'), /<main id="main"/)
    assert.match(read('pages/signin.astro'), /<main id="main"/)
    const landing = read('pages/index.astro')
    assert.match(landing, /<header[\s\S]*<main id="main"[\s\S]*<\/main>[\s\S]*<footer/)
    assert.match(landing, /flex-wrap/)
    assert.match(read('components/Topbar.tsx'), /flex-wrap/)
    assert.match(read('layouts/App.astro'), /aria-label=\{t\('nav\.sections'\)\}/)
    assert.doesNotMatch(read('styles/tokens.css'), /\.input:focus[\s\S]{0,120}outline:\s*none/)
  })

  it('exposes register and login headings, alerts, and underlined in-text links', () => {
    const register = read('routes/Register.tsx')
    const signin = read('routes/Signin.tsx')
    assert.match(register, /<h1[\s\S]*register\.title/)
    assert.match(register, /role="alert"/)
    assert.match(register, /aria-invalid/)
    assert.match(register, /aria-describedby=\{error \? 'register-error'/)
    assert.match(register, /className="text-accent underline"/)
    assert.match(signin, /<h1[\s\S]*signin\.title/)
    assert.match(signin, /id="signin-error"/)
    assert.match(signin, /role="alert"/)
    assert.match(signin, /aria-invalid/)
    assert.match(signin, /className="text-accent underline"/)
  })

  it('names workflow row actions and announces list errors', () => {
    const workflows = read('routes/Workflows.tsx')
    assert.match(workflows, /role="alert"/)
    assert.match(workflows, /\$\{t\('workflows\.runNow'\)\} \$\{workflow\.name\}/)
    assert.match(workflows, /\$\{t\('templates\.export'\)\} \$\{workflow\.name\}/)
    assert.match(workflows, /\$\{t\('common\.delete'\)\} \$\{workflow\.name\}/)
    assert.match(workflows, /\$\{workflow\.status === 'on' \? t\('workflows\.pause'\) : t\('workflows\.enable'\)\} \$\{workflow\.name\}/)
    assert.match(read('layouts/App.astro'), /aria-label=\{item\.label\}/)
    assert.match(read('layouts/App.astro'), /aria-label=\{t\('nav\.signOut'\)\}/)
    assert.match(read('layouts/App.astro'), /bg-accent-soft text-\[12px\] font-semibold text-ink/)
    assert.match(read('layouts/App.astro'), /flex flex-wrap gap-1/)
    assert.match(read('components/ListRow.tsx'), /flex-wrap/)
    assert.match(read('components/Pill.tsx'), /bg-accent-soft text-ink/)
    assert.match(read('styles/tokens.css'), /\.pill-accent \{[\s\S]*color: var\(--ink\)/)
    assert.match(read('styles/tokens.css'), /\.ref \{[\s\S]*color: var\(--ink\)/)
    assert.match(read('routes/Settings.tsx'), /bg-accent-soft text-\[15px\] font-semibold text-ink/)
  })

  it('marks run filters as pressed and run failures as alerts', () => {
    assert.match(read('routes/Runs.tsx'), /aria-pressed=\{filter === value\}/)
    assert.match(read('routes/Runs.tsx'), /role="alert"/)
    assert.match(read('routes/RunDetail.tsx'), /<h2[\s\S]*run\.steps/)
    assert.match(read('routes/RunDetail.tsx'), /<h3[\s\S]*step\.nodeId/)
    assert.match(read('routes/RunDetail.tsx'), /role="alert"/)
  })

  it('keeps the builder outline, non-drag connect, and named test-run control', () => {
    const builder = read('routes/Builder.tsx')
    assert.match(builder, /builder\.outline/)
    assert.match(builder, /builder\.connect/)
    assert.match(builder, /nodesFocusable/)
    assert.match(builder, /edgesFocusable/)
    assert.match(builder, /aria-modal="true"/)
    assert.match(builder, /builder\.disconnect/)
    assert.match(builder, /edge\.target === selected/)
    assert.match(builder, /\$\{t\('builder\.removeStep'\)\} \$\{data\.name \|\| id\}/)
    assert.match(builder, /aria-current=\{selected === node\.id \? 'true' : undefined\}/)
    assert.match(builder, /fieldChoices\(field\.choices\)/)
    assert.match(builder, /Object\.entries\(choices\)/)
    assert.match(builder, /flex-col overflow-hidden lg:flex-row/)
    assert.match(builder, /max-h-\[46%\][\s\S]*overflow-y-auto/)
    assert.match(builder, /lg:w-\[240px\]/)
    assert.doesNotMatch(builder, /absolute inset-y-0 left-0 z-20/)
    assert.doesNotMatch(builder, /absolute inset-y-0 right-0 z-20/)
    assert.match(builder, /aria-label=\{running \? t\('builder\.running'\) : t\('builder\.testRun'\)\}/)
    assert.match(builder, /aria-label=\{`\$\{t\('builder\.resetZoom'\)\} 100%`\}/)
    assert.match(builder, /onClick=\{\(\) => setTab\(value\)\}/)
    assert.match(builder, /htmlFor=\{fieldId\}/)
    assert.doesNotMatch(builder, /(?:^|[\s"'`])hidden lg:flex(?:[\s"'`]|$)/)
    assert.doesNotMatch(builder, /window\.location\.href = appId/)
    assert.doesNotMatch(builder, /field\.choices\.map/)
  })

  it('lets the audit script take Node, JDK, and Android paths from the environment', () => {
    const script = readFileSync(join(root, '../../../scripts/audit-a11y.sh'), 'utf8')
    assert.doesNotMatch(script, /\/opt\/homebrew/)
    assert.match(script, /NODE_BIN/)
    assert.match(script, /JAVA_HOME/)
    assert.match(script, /ANDROID_HOME/)
    assert.match(script, /ANDROID_SDK_ROOT/)
  })
})
