import { useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import QRCode from 'qrcode'
import { Alert, App, Button, Card, Flex, Form, Input, Steps, Tag, Typography } from 'antd'
import { ApiError, apost, session, setAdminToken } from '../api'
import { errText } from '../ui'

/** Everything a signed-out admin can open: sign in, set up the first sign-in (/setup) and reset a password (/forgot). */
export default function SignedOut() {
  const path = useLocation().pathname.replace(/\/+$/, '')
  const [email, setEmail] = useState('') // kept between the screens
  const screen = path === '/setup' || path === '/forgot' ? path : ''
  return (
    <Flex justify="center" align="center" style={{ minHeight: '100vh', padding: 16 }} className="admin-auth">
      <Card style={{ width: 440, maxWidth: '100%' }}
        title={<Flex align="center" gap={8}><span className="knot" aria-hidden /><span style={{ fontFamily: 'var(--font-display)' }}>Tthoron Admin</span><span style={{ flex: 1 }} /><Tag>Staff only</Tag></Flex>}>
        {screen ? <WithCode key={screen} setup={screen === '/setup'} email={email} setEmail={setEmail} /> : <WithPassword email={email} setEmail={setEmail} />}
      </Card>
    </Flex>
  )
}

type EmailProps = { email: string; setEmail: (v: string) => void }

/** Runs a request: one at a time, with the error as a toast. A sign-in that ran out goes back to the start. */
function useRun(restart: () => void) {
  const [busy, setBusy] = useState(false)
  const { message } = App.useApp()
  const run = async (fn: () => Promise<void>, failed?: () => void) => {
    if (busy) return
    setBusy(true)
    message.destroy('signin')
    try {
      await fn()
    } catch (e) {
      message.error({ content: errText(e), key: 'signin', duration: 6 })
      if (e instanceof ApiError && (e.code === 'auth.expired' || e.code === 'auth.otp_locked')) restart()
      else failed?.()
    } finally {
      setBusy(false)
    }
  }
  return { busy, run }
}

type Session = { access_token: string }

function WithPassword({ email, setEmail }: EmailProps) {
  const [password, setPassword] = useState('')
  const [mfa, setMfa] = useState('')
  const [code, setCode] = useState('')
  const start = () => { setMfa(''); setCode(''); setPassword('') }
  const { busy, run } = useRun(start)
  const submit = () =>
    mfa
      ? run(async () => {
        const r = await apost<Session>('/auth/totp/verify', { mfa_token: mfa, code })
        setAdminToken(r.access_token)
      }, () => setCode(''))
      : run(async () => {
        const r = await apost<{ mfa_token: string }>('/auth/login', { email, password })
        setMfa(r.mfa_token)
      })
  return (
    <>
      {!mfa && session.ended && (
        <Alert type="info" showIcon style={{ marginBottom: 16 }}
          title={session.ended === 'idle' ? `You were signed out after ${Math.round(session.idleS / 60)} minutes without activity.` : 'Your session ended. Sign in again.'} />
      )}
      <Progress current={mfa ? 1 : 0} steps={['Password', 'Authenticator']} />
      <Form layout="vertical" onFinish={submit} requiredMark={false}>
        {mfa ? (
          <>
            <Typography.Paragraph type="secondary">Open your authenticator app and enter the current code for Tthoron Admin.</Typography.Paragraph>
            <Code label="Authenticator code" value={code} onChange={setCode} />
          </>
        ) : (
          <>
            <Email value={email} onChange={setEmail} autoFocus={!email} />
            <Password label="Password" value={password} onChange={setPassword} autoFocus={!!email} />
          </>
        )}
        <Submit busy={busy} disabled={mfa ? code.length !== 6 : !email || !password}>{mfa ? 'Sign in' : 'Continue'}</Submit>
      </Form>
      {mfa ? (
        <>
          <Button type="link" block onClick={start}>Start over</Button>
          <Note>Lost your authenticator? Ask another admin to invite you again.</Note>
        </>
      ) : (
        <Flex justify="space-between" wrap gap={8} style={{ marginTop: 16 }}>
          <Link to="/forgot">Forgot password?</Link>
          <Link to="/setup">First time here?</Link>
        </Flex>
      )}
    </>
  )
}

type Verified = { mfa_token: string; secret?: string; qr?: string }

function WithCode({ setup, email, setEmail }: EmailProps & { setup: boolean }) {
  const [sent, setSent] = useState<{ challenge_id: string; dev_code?: string } | null>(null)
  const [ok, setOk] = useState<Verified | null>(null)
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const start = () => { setSent(null); setOk(null); setCode(''); setPassword('') }
  const { busy, run } = useRun(start)
  const { message } = App.useApp()

  const send = () => run(async () => {
    setSent(await apost('/auth/otp/send', { email }))
    setCode('')
  })
  const submit = () => {
    if (!sent) return send()
    if (!ok)
      return run(async () => {
        const r = await apost<Verified & { otpauth_uri?: string }>('/auth/otp/verify', { challenge_id: sent.challenge_id, code })
        setOk({ ...r, qr: r.otpauth_uri && (await QRCode.toDataURL(r.otpauth_uri, { margin: 1, width: 200 })) })
        setCode('')
      }, () => setCode(''))
    return run(async () => {
      const r = await apost<Session>('/auth/totp/verify', { mfa_token: ok.mfa_token, code, password })
      message.success(ok.secret ? 'You\'re set up. Next time, sign in with your password and authenticator.' : 'Password changed. Your other sessions were signed out.', 5)
      setAdminToken(r.access_token)
    })
  }
  return (
    <>
      <Typography.Title level={4} style={{ marginTop: 0 }}>{setup ? 'Set up your sign-in' : 'Reset your password'}</Typography.Title>
      <Progress current={ok ? 2 : sent ? 1 : 0} steps={['Email', 'Code', 'Password']} />
      <Form layout="vertical" onFinish={submit} requiredMark={false}>
        {!sent && (
          <>
            <Typography.Paragraph type="secondary">
              {setup ? 'Enter the address your invitation was sent to. We\'ll email you a code.' : 'We\'ll email you a code. You need your authenticator app too.'}
            </Typography.Paragraph>
            <Email value={email} onChange={setEmail} autoFocus />
          </>
        )}
        {sent && !ok && (
          <>
            <Typography.Paragraph type="secondary">
              If {email} belongs to an admin{setup && ' with a valid invitation'}, a 6-digit code is on its way.
            </Typography.Paragraph>
            <Code key={sent.challenge_id} label="Email code" value={code} onChange={setCode}
              extra={sent.dev_code && <>Development: your code is <b style={{ fontFamily: 'var(--font-mono)' }}>{sent.dev_code}</b></>} />
          </>
        )}
        {ok && (
          <>
            {ok.qr && (
              <>
                <Typography.Paragraph><b>Connect an authenticator app.</b> Scan this with Google Authenticator, 1Password or similar. You need it every time you sign in.</Typography.Paragraph>
                <Flex justify="center" style={{ marginBottom: 12 }}><img src={ok.qr} alt="Authenticator QR code" width={200} height={200} /></Flex>
                <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
                  Can't scan? Enter this key: <Typography.Text copyable code>{ok.secret}</Typography.Text>
                </Typography.Paragraph>
              </>
            )}
            <Code label="Authenticator code" value={code} onChange={setCode} />
            {/* so that a password manager saves the new password under the right name */}
            <input type="email" autoComplete="username" value={email} readOnly hidden />
            <Password label={ok.qr ? 'Choose a password' : 'New password'} value={password} onChange={setPassword} fresh />
          </>
        )}
        <Submit busy={busy} disabled={!sent ? !email : code.length !== 6 || (!!ok && !password)}>
          {!sent ? 'Send code' : !ok ? 'Continue' : ok.qr ? 'Finish and sign in' : 'Change password and sign in'}
        </Submit>
      </Form>
      {sent && !ok && <Button type="link" block disabled={busy} onClick={send}>Send a new code</Button>}
      {sent && <Button type="link" block onClick={start}>Start over</Button>}
      {!setup && ok && !ok.qr && <Note>Lost your authenticator? Ask another admin to invite you again.</Note>}
      <div style={{ marginTop: 16 }}><Link to="/">Back to sign in</Link></div>
    </>
  )
}

const Progress = ({ current, steps }: { current: number; steps: string[] }) => (
  <Steps size="small" responsive={false} current={current} items={steps.map((title) => ({ title }))} style={{ marginBottom: 20 }} />
)

const Email = ({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) => (
  <Form.Item label="Admin email" htmlFor="email">
    <Input id="email" type="email" autoComplete="username" size="large" value={value} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus} />
  </Form.Item>
)

const Password = ({ label, value, onChange, fresh, autoFocus }: { label: string; value: string; onChange: (v: string) => void; fresh?: boolean; autoFocus?: boolean }) => (
  <Form.Item label={label} htmlFor="password" extra={fresh && 'At least 8 characters. A few unrelated words work well.'}>
    <Input.Password id="password" autoComplete={fresh ? 'new-password' : 'current-password'} size="large" value={value} onChange={(e) => onChange(e.target.value)} autoFocus={autoFocus} />
  </Form.Item>
)

const Code = ({ label, value, onChange, extra }: { label: string; value: string; onChange: (v: string) => void; extra?: ReactNode }) => (
  <Form.Item label={label} extra={extra}>
    <Input.OTP length={6} value={value} onChange={onChange} autoFocus size="large" formatter={(s) => s.replace(/\D/g, '')} />
  </Form.Item>
)

const Submit = ({ busy, disabled, children }: { busy: boolean; disabled: boolean; children: ReactNode }) => (
  <Button type="primary" htmlType="submit" block size="large" loading={busy} disabled={disabled}>{children}</Button>
)

const Note = ({ children }: { children: ReactNode }) => (
  <Typography.Paragraph type="secondary" style={{ textAlign: 'center', margin: '8px 0 0' }}>{children}</Typography.Paragraph>
)
