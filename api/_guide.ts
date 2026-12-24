// «БАШТОО»: бекер гайд (t.me/oozeki_bot?start=bashtoo). Тексттерди автор бекиткен — сөзмө-сөз.
import { adminClient } from './_supa.js'
import { buy, linkedUser, paidChannels, say, sendInvites, SITE, welcome } from './_bot.js'
import { tg, type TgUser } from './_tg.js'

const html = { parse_mode: 'HTML' }
const cb = (text: string, data: string) => ({ text, callback_data: data })

const REEL = 'Сиз «БАШТОО» деп жаздыңыз. '
const hello = (fromReel: boolean) => `Салам! 👋

${fromReel ? REEL : ''}Бул гайдды 5 мүнөттө окуп чыгасыз, анан бүгүн эле ЖИге биринчи тапшырмаңызды бересиз.

Адегенде алты сөздү түшүнүп алалы. Ушуларды билсеңиз, калганы алда канча жеңил болот.`

const WORDS = `<b>1. Жасалма интеллект (ЖИ)</b>
Көп текстти, сүрөттү, кодду көрүп үйрөнгөн программа. Сиз кадимки сөз менен жазасыз, ал түшүнүп жооп берет. Атайын тил же код билүү шарт эмес.

<b>2. Чат</b>
ЖИ менен сүйлөшүүнүн эң жөнөкөй жолу. Суроо бересиз, ал жооп берет. Мисалы, claude.ai сайтындагы Claude. Текст жазат, которот, документти кыскача түшүндүрөт.

<b>3. Промпт</b>
ЖИге жазган тапшырмаңыз. Жооптун сапаты ушундан көз каранды.

Начар: «Пост жазып бер».
Жакшы: «Мен Бишкекте торт бышырам. Туулган күнгө заказ алуу үчүн Instagram'га пост жаз. 5 сүйлөм, жөнөкөй тил, аягында WhatsApp'ка жазууга чакыр».

Айырмасы үч нерседе: сиз кимсиз, эмне керек, кандай көрүнүштө керек.

<b>4. Генерация</b>
ЖИ жаңы сүрөт, видео же үн жаратканы. Бир эле промпт ар бир жолу башкача жыйынтык бериши мүмкүн, ошондуктан бир нече жолу аракет кылуу кадимки көрүнүш.

<b>5. Агент</b>
Чат кантип кылууну айтып берет. Агент өзү кылат: файл ачат, сайт жасайт, видео монтаждайт, катасын тапса оңдойт. Мисалы, Claude Code.

<b>6. Галлюцинация</b>
ЖИ кээде жок нерсени ишенимдүү айтып коёт. Ошондуктан санды, датаны, мыйзамды жана ден соолукка байланыштуу кеңешти дайыма текшериңиз.`

const TODAY = `<b>Бүгүн үч кадам жасаңыз</b>

<b>1-кадам.</b> claude.ai сайтын ачып, катталыңыз. Баштоого бекер версиясы жетет.

<b>2-кадам.</b> Ойдон чыгарылган суроо бербеңиз. Бүгүн чындап бүтүрө турган бир ишиңизди тандаңыз: кат, пост, план, котормо же отчёт.

<b>3-кадам.</b> Төмөнкү текстти көчүрүп, кашаанын ичин өзүңүзгө алмаштырып жөнөтүңүз:

<code>Мен [кесибиңиз]. Мага [эмне керек] керек. Бул [ким үчүн] үчүн. Жообу [кыска / 5 пункт / таблица] болсун, жөнөкөй кыргызча жаз. Баштоодон мурун түшүнүксүз жерин менден сура.</code>

Жооп жакпаса, жаңы чат ачпаңыз. Ошол эле жерден «кыскараак», «жөнөкөйрөөк», «мисал кош» деп жазыңыз. ЖИ менен иштөө ушундай: бир сүйлөм эмес, сүйлөшүү.

Эртең дагы бир пайдалуу нерсе жөнөтөм.`

/** Гайд ар бир «Старт»та келет; чынжыр биринчисинде гана башталат. source: 'bashtoo' (рилстен) же 'start' (жөн эле /start). */
export async function sendGuide(chatId: number, source: 'bashtoo' | 'start' = 'bashtoo') {
  const HELLO = hello(source === 'bashtoo')
  const { error } = await adminClient().rpc('tg_sub_start', { p_tg: chatId, p_source: source })
  if (error) console.error('tg sub failed', error.code) // база иштебесе да гайд келсин
  const photo = await tg('sendPhoto', { chat_id: chatId, photo: `${SITE}/bot/bashtoo.jpg`, caption: HELLO })
  if (!photo.ok) {
    console.error('tg guide photo failed', photo.description)
    await say(chatId, HELLO)
  }
  await say(chatId, WORDS, html)
  const r = await say(chatId, TODAY, { ...html, reply_markup: { inline_keyboard: [[cb('✅ Байкап көрдүм', 'tried')], [cb('📚 Курс жөнүндө', 'course')]] } })
  if (!r.ok) console.error('tg guide failed', r.description)
}

/** Билдирүүнүн астындагы баскычтар. */
export async function onButton(q: { id: string; from: TgUser; data?: string; message?: { chat: { id: number; type: string } } }) {
  const note = q.data === 'tried' ? '👏' : q.data === 'stop' ? 'Макул, мындан ары жазбайм.' : undefined
  const db = adminClient()
  if (q.data === 'stop') {
    const { error } = await db.from('tg_subs').update({ status: 'stopped', next_at: null }).eq('telegram_id', q.from.id)
    if (error) throw new Error(`sub_stop_${error.code}`) // «жазбайм» деп алдабайлы
  }
  await tg('answerCallbackQuery', { callback_query_id: q.id, text: note })
  if (q.data === 'tried') await db.from('tg_subs').update({ tried_at: new Date().toISOString() }).eq('telegram_id', q.from.id)
  const chat = q.message?.chat
  if (chat?.type !== 'private' || (q.data !== 'course' && q.data !== 'buy')) return
  const uid = await linkedUser(q.from.id)
  if (q.data === 'buy') await buy(chat.id, q.from, uid)
  else if (uid && (await paidChannels(uid)).length) await sendInvites(uid, chat.id)
  else await welcome(chat.id)
}
