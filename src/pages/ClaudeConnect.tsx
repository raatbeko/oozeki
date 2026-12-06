import { Link, useTitle } from '../router'
import { BackButton } from '../components/BackButton'
import { PageHead } from '../components/Layout'
import { CopyButton } from '../components/Prompt'
import { useTr } from '../i18n'

/* «Claude'го туташтыруу» — oozeki.app MCP серверин Claude'го кошуу (api/mcp.ts). */
const MCP_URL = 'https://oozeki.app/mcp'
const CODE_CMD = `claude mcp add --transport http oozeki ${MCP_URL}`

function CopyLine({ text }: { text: string }) {
  return (
    <div className="mt-3 flex items-center gap-2 rounded-xl border border-line bg-bg-soft py-1.5 pr-1.5 pl-4">
      <code className="min-w-0 flex-1 overflow-x-auto text-[15px] whitespace-nowrap">{text}</code>
      <CopyButton text={text} />
    </div>
  )
}

export function ClaudeConnect() {
  const tr = useTr()
  useTitle(tr("Claude'го туташтыруу", 'Подключить Claude'))

  const asks = [
    tr('oozeki курсунда эмне бар? Программасын көрсөт', 'Что есть в курсе oozeki? Покажи программу'),
    tr('CLAUDE.md жөнүндө кайсы сабакта, кайсы мүнөттө айтылат?', 'В каком уроке и на какой минуте про CLAUDE.md?'),
    tr('Мен видео монтаж кылгым келет — эмнени көрүшүм керек?', 'Хочу монтировать видео — что мне посмотреть?'),
    tr('2.1 сабакта эмне айтылат? Таймкоддору менен', 'О чём урок 2.1? С таймкодами'),
  ]

  return (
    <main className="mx-auto max-w-3xl px-4 pt-6 sm:px-6 md:pt-10">
      <BackButton fallback="/kabinet" />
      <PageHead kicker="MCP" title={tr("Claude'го туташтыруу", 'Подключить Claude')}>
        <p>
          {tr(
            "oozeki.app'тын өзүнүн MCP сервери бар. Аны Claude'го кошсоң, Claude курстун программасын, ар бир сабакта эмне айтыларын жана кайсы мүнөттө экенин билет. «Эмнени окуйм?», «бул тема кайсы сабакта?» деп суроо бересиң — ал сабакты таймкоду менен табып берет.",
            'У oozeki.app есть свой MCP-сервер. Подключи его к Claude — и Claude будет знать программу курса, о чём каждый урок и на какой минуте. Спрашиваешь «что изучить?», «в каком уроке эта тема?» — он находит урок с таймкодом.',
          )}
        </p>
      </PageHead>

      <section className="mt-10 rounded-2xl border border-line bg-surface p-6">
        <h2 className="font-serif text-[22px] font-bold">{tr('Сервердин дареги', 'Адрес сервера')}</h2>
        <CopyLine text={MCP_URL} />
      </section>

      <section className="mt-6 rounded-2xl border border-line bg-surface p-6">
        <h2 className="font-serif text-[22px] font-bold">{tr('Claude (сайт же программа)', 'Claude (сайт или приложение)')}</h2>
        <ol className="mt-4 grid gap-3 text-[15px] leading-relaxed">
          {[
            tr('claude.ai же Claude Desktop → Settings (Жөндөөлөр) → Connectors.', 'claude.ai или Claude Desktop → Settings (Настройки) → Connectors.'),
            tr('«Add custom connector» басасың.', 'Нажимаешь «Add custom connector».'),
            tr('Name: oozeki, URL: жогорудагы дарек → Add → Connect.', 'Name: oozeki, URL: адрес выше → Add → Connect.'),
            tr("oozeki.app ачылат: Google менен кир (курсту сатып алган аккаунт) → «Уруксат берүү».", 'Откроется oozeki.app: войди через Google (аккаунт с купленным курсом) → «Разрешить».'),
            tr('Чатта «+» → коннекторлордон oozeki күйүк экенин текшер.', 'В чате «+» → проверь, что oozeki включён в коннекторах.'),
          ].map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent/15 text-[13px] font-bold text-accent">{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-6 rounded-2xl border border-line bg-surface p-6">
        <h2 className="font-serif text-[22px] font-bold">Claude Code</h2>
        <p className="mt-2 text-[15px] text-ink-muted">{tr('Терминалга ушул команданы жаз:', 'Выполни в терминале:')}</p>
        <CopyLine text={CODE_CMD} />
        <p className="mt-3 text-[14px] text-ink-muted">{tr('Анан Claude Code ичинде /mcp → oozeki → Authenticate → браузерде кирип, «Уруксат берүү».', 'Потом внутри Claude Code /mcp → oozeki → Authenticate → войди в браузере и нажми «Разрешить».')}</p>
      </section>

      <section className="mt-6 rounded-2xl border border-line bg-surface p-6">
        <h2 className="font-serif text-[22px] font-bold">{tr('Эмне деп сураса болот', 'Что можно спросить')}</h2>
        <ul className="mt-3 grid gap-2">
          {asks.map((a) => (
            <li key={a} className="flex items-center gap-2 rounded-xl bg-bg-soft py-1.5 pr-1.5 pl-4 text-[15px]">
              <span className="min-w-0 flex-1">{a}</span>
              <CopyButton text={a} />
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[14px] leading-relaxed text-ink-muted">
          {tr(
            'Сабактардын сүрөттөмөсү жана таймкоддору — курсту сатып алган аккаунтка гана. Видеолорду жана толук тексттерди сервер бербейт. Видеолор ',
            'Описания и таймкоды — только для аккаунта с купленным курсом. Видео и полные тексты сервер не отдаёт. Видео — ',
          )}
          <Link href="/kabinet" className="font-semibold text-accent hover:underline">
            {tr('кабинетте', 'в кабинете')}
          </Link>
          .
        </p>
      </section>
    </main>
  )
}
