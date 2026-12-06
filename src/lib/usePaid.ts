import { useEffect, useState } from 'react'
import { useAuth } from './auth'
import { myEnrollments } from './courses'

/** Колдонуучу кирген жана жок дегенде бир курсту сатып алганбы (header'деги «Claude'го туташтыруу» үчүн). */
export function usePaid(): boolean {
  const { session } = useAuth()
  const uid = session?.user.id ?? null
  const [paid, setPaid] = useState(false)
  useEffect(() => {
    let alive = true
    if (!uid) {
      setPaid(false)
      return
    }
    myEnrollments().then((list) => alive && setPaid(list.some((e) => e.level > 0)))
    return () => {
      alive = false
    }
  }, [uid])
  return paid
}
