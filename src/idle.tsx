import { useEffect, useRef, useState } from 'react'
import { App, Button, Flex, Modal, Typography } from 'antd'
import { aapi, session, setAdminToken, type Me } from './api'
import { errText } from './ui'

const WARN_S = 120 // the warning shows this long before the end
const PING_S = 60 // activity without a request (typing in a form) is reported at most this often

const left = () => session.idleS - (Date.now() - session.active) / 1000

/** Asks how long is left without counting as activity: another tab may share the session. */
const ask = () =>
  aapi<Me>('/me', { background: true })
    .then((m) => { session.active = Date.now() - (session.idleS - m.idle_left_s) * 1000 })
    .catch(() => {})

/** Warns before the session ends for being idle, then signs out. The server decides; this only keeps up with it. */
export default function IdleGuard({ onSignOut }: { onSignOut: () => void }) {
  const [warn, setWarn] = useState<number | null>(null) // seconds left, while the warning shows
  const [busy, setBusy] = useState(false)
  const tick = useRef(() => {})
  const { message } = App.useApp()

  useEffect(() => {
    let acted = false
    let warning = false
    let waiting = false
    let gone = false
    const act = () => { acted = true }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const
    events.forEach((e) => window.addEventListener(e, act, { capture: true, passive: true }))

    const run = async () => {
      if (!warning && acted && left() > 0 && left() < session.idleS - PING_S) {
        acted = false
        await aapi('/me').catch(() => {})
      }
      if (!warning && left() <= WARN_S) {
        await ask()
        warning = left() <= WARN_S
      }
      if (warning && left() <= 0) {
        await ask()
        if (!gone && left() <= 0) setAdminToken(null, 'idle') // the server couldn't be reached: close the console anyway
      }
      if (gone) return
      if (left() > WARN_S) warning = false
      acted = acted && !warning
      setWarn(warning ? Math.max(0, Math.ceil(left())) : null)
    }
    tick.current = () => {
      if (waiting) return
      waiting = true
      run().finally(() => { waiting = false })
    }
    const t = setInterval(() => tick.current(), 1000)
    return () => {
      gone = true
      clearInterval(t)
      events.forEach((e) => window.removeEventListener(e, act, { capture: true }))
    }
  }, [])

  const clock = warn === null ? '' : `${Math.floor(warn / 60)}:${String(warn % 60).padStart(2, '0')}`
  useEffect(() => {
    if (!clock) return
    const was = document.title
    document.title = `Signing out in ${clock}`
    return () => { document.title = was }
  }, [clock])

  const stay = async () => {
    setBusy(true)
    try {
      await aapi('/me')
      tick.current()
    } catch (e) {
      message.error({ content: errText(e), key: 'idle', duration: 6 })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={warn !== null} title="Are you still there?" centered width={420} zIndex={2000} closable={false} keyboard={false}
      mask={{ closable: false }}
      footer={<Flex justify="flex-end" gap={8}>
        <Button onClick={onSignOut}>Sign out</Button>
        <Button type="primary" loading={busy} onClick={stay} autoFocus>Stay signed in</Button>
      </Flex>}>
      <Typography.Paragraph>
        You'll be signed out in <b style={{ fontVariantNumeric: 'tabular-nums' }}>{clock}</b> because nothing has happened here for a while.
        Anything you haven't saved will be lost.
      </Typography.Paragraph>
    </Modal>
  )
}
