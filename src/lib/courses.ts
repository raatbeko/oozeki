import { supabase } from './supabase'

export interface Course {
  id: string
  title_ky: string
  title_ru: string
  description_ky: string
  description_ru: string
  cover_url: string | null
  published: boolean
  highlights_ky: string[]
  highlights_ru: string[]
  tg_chat_id: number | null
}
export interface Tariff {
  id: string
  course_id: string
  level: number
  title_ky: string
  title_ru: string
  price_som: number
  old_price_som: number | null
  features_ky: string[]
  features_ru: string[]
}
export interface Lesson {
  id: string
  module_id: string
  title_ky: string
  title_ru: string
  duration_min: number | null
  duration_sec: number | null
  sort: number
  is_free_preview: boolean
  kind: 'video' | 'homework' | 'qa'
  section: string | null
}
export interface Module {
  id: string
  course_id: string
  title_ky: string
  title_ru: string
  sort: number
  required_level: number
  lessons: Lesson[]
}
export interface Enrollment {
  course_id: string
  level: number
}
export interface Payment {
  id: string
  course_id: string
  tariff_id: string
  amount_expected: number
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'
  reject_reason: string | null
  created_at: string
}

export async function listCourses(): Promise<Course[]> {
  if (!supabase) return []
  const { data } = await supabase.from('courses').select('*').order('sort')
  return (data as Course[] | null) ?? []
}

/** Ар бир курс жана анын эң арзан тарифи (карточка үчүн). */
export async function listCoursesWithPrice(): Promise<{ course: Course; tariff: Tariff | null }[]> {
  if (!supabase) return []
  const [c, t] = await Promise.all([
    supabase.from('courses').select('*').order('sort'),
    supabase.from('tariffs').select('*').order('level'),
  ])
  const tariffs = (t.data as Tariff[] | null) ?? []
  return ((c.data as Course[] | null) ?? []).map((course) => ({
    course,
    tariff: tariffs.find((x) => x.course_id === course.id) ?? null,
  }))
}

export interface CourseFull {
  course: Course
  tariffs: Tariff[]
  modules: Module[]
}

export async function getCourse(id: string): Promise<CourseFull | null> {
  if (!supabase) return null
  const [c, t, m] = await Promise.all([
    supabase.from('courses').select('*').eq('id', id).maybeSingle(),
    supabase.from('tariffs').select('*').eq('course_id', id).order('level'),
    supabase.from('modules').select('*, lessons(*)').eq('course_id', id).order('sort'),
  ])
  if (!c.data) return null
  const modules = ((m.data as Module[] | null) ?? []).map((mod) => ({
    ...mod,
    lessons: [...(mod.lessons ?? [])].sort((a, b) => a.sort - b.sort),
  }))
  return { course: c.data as Course, tariffs: (t.data as Tariff[] | null) ?? [], modules }
}

/** Кирген колдонуучунун id'си. Админге RLS баарын берет — ошондуктан «меники» суроолор ар дайым user_id менен чыпкаланат. */
export async function myId(): Promise<string | null> {
  if (!supabase) return null
  return (await supabase.auth.getSession()).data.session?.user.id ?? null
}

export async function myEnrollment(courseId: string): Promise<Enrollment | null> {
  const uid = await myId()
  if (!supabase || !uid) return null
  const { data } = await supabase.from('enrollments').select('course_id,level').eq('user_id', uid).eq('course_id', courseId).maybeSingle()
  return (data as Enrollment | null) ?? null
}

/** Аккаунтка Telegram байланганбы. Билинбесе — true: ашыкча баскыч көрсөтпөйбүз. */
export async function myTelegramLinked(): Promise<boolean> {
  const id = await myId()
  if (!supabase || !id) return true
  const { data, error } = await supabase.from('tg_links').select('user_id').eq('user_id', id).maybeSingle()
  return Boolean(error || data)
}

export async function myEnrollments(): Promise<Enrollment[]> {
  const uid = await myId()
  if (!supabase || !uid) return []
  const { data } = await supabase.from('enrollments').select('course_id,level').eq('user_id', uid)
  return (data as Enrollment[] | null) ?? []
}

export async function myPayments(courseId?: string): Promise<Payment[]> {
  const uid = await myId()
  if (!supabase || !uid) return []
  let q = supabase
    .from('payments')
    .select('id,course_id,tariff_id,amount_expected,status,reject_reason,created_at')
    .eq('user_id', uid)
    .order('created_at', { ascending: false })
  if (courseId) q = q.eq('course_id', courseId)
  const { data } = await q
  return (data as Payment[] | null) ?? []
}

export interface LessonContent {
  body_ky: string
  body_ru: string
  video_id: string | null
  video_provider: 'bunny' | 'youtube'
  files: { name: string; url: string }[]
  chapters: Chapter[]
}
export interface Chapter {
  t: number
  ky: string
  ru: string
}

export async function getLessonContent(lessonId: string): Promise<LessonContent | null> {
  if (!supabase) return null
  const { data } = await supabase.from('lesson_content').select('*').eq('lesson_id', lessonId).maybeSingle()
  return (data as LessonContent | null) ?? null
}

export const canOpen = (mod: Module, lesson: Lesson, level: number) => lesson.is_free_preview || level >= mod.required_level

/** Тариф үчүн төлөнчү сумма: жогорку тарифке өтсө — айырмасы гана. */
export function priceFor(tariffs: Tariff[], target: Tariff, currentLevel: number): number {
  const current = tariffs.find((t) => t.level === currentLevel)
  return Math.max(0, target.price_som - (current?.price_som ?? 0))
}

export const som = (n: number) => `${n.toLocaleString('ru-RU').replace(/,/g, ' ')} сом`

/* ── Прогресс ────────────────────────────────────────── */
/** Курстагы көрүлгөн видеолордун id'лери. */
export async function myProgress(lessonIds: string[]): Promise<Set<string>> {
  const uid = await myId()
  if (!supabase || !uid || !lessonIds.length) return new Set()
  const { data } = await supabase.from('lesson_progress').select('lesson_id').eq('user_id', uid).in('lesson_id', lessonIds)
  return new Set(((data as { lesson_id: string }[] | null) ?? []).map((r) => r.lesson_id))
}

export async function setDone(lessonId: string, done: boolean): Promise<boolean> {
  const uid = await myId()
  if (!supabase || !uid) return false
  const { error } = done
    ? await supabase.from('lesson_progress').upsert({ user_id: uid, lesson_id: lessonId }, { ignoreDuplicates: true })
    : await supabase.from('lesson_progress').delete().eq('user_id', uid).eq('lesson_id', lessonId)
  return !error
}

/** Секунд → «4:12» же «1:04:12». */
export function fmtDur(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.floor(sec % 60)
  const ss = String(s).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** Узактык секунд менен (эски сабактарда мүнөт гана бар). */
export const lessonSec = (l: Lesson) => l.duration_sec ?? (l.duration_min ? l.duration_min * 60 : 0)

/** Модулдун ичинде: негизги тизме, анан подгруппалар (биринчи пайда болгон тартибинде). Видеолор 1.1, 1.2… деп номерленет. */
export interface ProgramItem {
  lesson: Lesson
  num: string | null
}
export function groupModule(mod: Module, modIndex: number): { section: string | null; items: ProgramItem[] }[] {
  const groups: { section: string | null; items: ProgramItem[] }[] = [{ section: null, items: [] }]
  let n = 0
  for (const l of mod.lessons) {
    const sec = l.section?.trim() || null
    let g = groups.find((x) => x.section === sec)
    if (!g) groups.push((g = { section: sec, items: [] }))
    const num = !sec && l.kind === 'video' ? `${modIndex + 1}.${++n}` : null
    g.items.push({ lesson: l, num })
  }
  return groups.filter((g) => g.items.length)
}
