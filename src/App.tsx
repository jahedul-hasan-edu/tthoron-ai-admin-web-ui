import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import {
  App as AntApp, Avatar, Badge, Button, ConfigProvider, Drawer, Dropdown, Flex, Form, Grid, Input, Layout, Menu, Result,
  Spin, Tag, Typography, theme,
} from 'antd'
import {
  AppstoreOutlined, AuditOutlined, BarChartOutlined, CheckSquareOutlined, CreditCardOutlined, DashboardOutlined, DollarOutlined,
  KeyOutlined, LogoutOutlined, MenuOutlined, SettingOutlined, SyncOutlined, TeamOutlined, UserOutlined,
} from '@ant-design/icons'
import { aapi, adminToken, apost, onAdminAuth, session, setAdminToken, type Me, type Page } from './api'
import { AdminCtx, FormModal, PageLoader, errText } from './ui'
import IdleGuard from './idle'
import SignedOut from './pages/SignIn'
import Overview from './pages/Overview'
import Users, { UserDetail } from './pages/Users'
import { Payments, Subscriptions } from './pages/Billing'
import Catalog from './pages/Catalog'
import { Finance, UsagePage } from './pages/Finance'
import Settings from './pages/Settings'
import Approvals from './pages/Approvals'
import Audit from './pages/Audit'
import Admins from './pages/Admins'
import './admin.css'

const NAV: { to: string; label: string; perm: string; icon: React.ReactNode }[] = [
  { to: '/', label: 'Overview', perm: 'overview:read', icon: <DashboardOutlined /> },
  { to: '/users', label: 'Users', perm: 'users:read', icon: <UserOutlined /> },
  { to: '/payments', label: 'Payments', perm: 'payments:read', icon: <CreditCardOutlined /> },
  { to: '/subscriptions', label: 'Subscriptions', perm: 'payments:read', icon: <SyncOutlined /> },
  { to: '/catalog', label: 'Catalog', perm: 'catalog:read', icon: <AppstoreOutlined /> },
  { to: '/finance', label: 'Finance', perm: 'finance:read', icon: <DollarOutlined /> },
  { to: '/usage', label: 'Usage', perm: 'usage:read', icon: <BarChartOutlined /> },
  { to: '/settings', label: 'Flags & settings', perm: 'overview:read', icon: <SettingOutlined /> },
  { to: '/approvals', label: 'Approvals', perm: 'approvals:read', icon: <CheckSquareOutlined /> },
  { to: '/audit', label: 'Audit log', perm: 'audit:read', icon: <AuditOutlined /> },
  { to: '/admins', label: 'Admins', perm: 'admins:manage', icon: <TeamOutlined /> },
]

const isAt = (to: string, path: string) => path === to || (to !== '/' && path.startsWith(to + '/'))

const BRAND = '#2b3a67'

function useDark() {
  const mq = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null
  const [dark, setDark] = useState(!!mq?.matches)
  useEffect(() => {
    if (!mq) return
    const f = (e: MediaQueryListEvent) => setDark(e.matches)
    mq.addEventListener('change', f)
    return () => mq.removeEventListener('change', f)
  }, [mq])
  return dark
}

export default function App() {
  const [tok, setTok] = useState(adminToken())
  const dark = useDark()
  useEffect(() => onAdminAuth(() => setTok(adminToken())), [])
  return (
    <ConfigProvider
      theme={{
        algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: { colorPrimary: dark ? '#7f93e0' : BRAND, borderRadius: 8, fontFamily: "'Hind Siliguri', system-ui, sans-serif" },
        components: {
          Layout: { siderBg: dark ? '#141a30' : BRAND, headerBg: dark ? '#151922' : '#fffdf9', bodyBg: dark ? '#0e1117' : '#f7f5f0', headerPadding: '0 20px' },
          Menu: { darkItemBg: 'transparent', darkSubMenuItemBg: 'transparent', darkItemSelectedBg: 'rgba(255,255,255,.16)' },
          Table: { headerBg: dark ? '#1b2030' : '#f4f2ec' },
        },
      }}>
      <AntApp>{tok ? <Console /> : <SignedOut />}</AntApp>
    </ConfigProvider>
  )
}

function SideNav({ nav, pending, onGo }: { nav: typeof NAV; pending: number; onGo?: () => void }) {
  const loc = useLocation()
  const go = useNavigate()
  const sel = [...nav].reverse().find((n) => isAt(n.to, loc.pathname))?.to
  return (
    <Menu theme="dark" mode="inline" selectedKeys={sel ? [sel] : []} style={{ borderInlineEnd: 0 }}
      onClick={(e) => { go(e.key); onGo?.() }}
      items={nav.map((n) => ({
        key: n.to, icon: n.icon,
        label: n.to === '/approvals' && pending > 0
          ? <Flex justify="space-between" align="center">{n.label}<Badge count={pending} color="#f2a93b" style={{ color: '#1a1300' }} /></Flex>
          : n.label,
      }))} />
  )
}

function Brand({ env }: { env: string }) {
  const dev = env === 'local' || env === 'dev'
  return (
    <Flex vertical gap={6} style={{ padding: '18px 20px 14px' }}>
      <Link to="/" style={{ color: '#fff', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="knot" aria-hidden />
        <b style={{ fontFamily: 'var(--font-display)', fontSize: 18 }}>Tthoron</b>
        <Tag color="#f2a93b" style={{ color: '#1a1300', marginInlineEnd: 0 }}>Admin</Tag>
      </Link>
      <Tag color={dev ? 'default' : 'red'} style={{ alignSelf: 'flex-start', textTransform: 'uppercase', fontSize: 11 }} variant="filled">
        {dev ? 'Development' : env}
      </Tag>
    </Flex>
  )
}

function Console() {
  const [me, setMe] = useState<Me | null>(null)
  const [error, setError] = useState('')
  const [drawer, setDrawer] = useState(false)
  const [pending, setPending] = useState(0)
  const [password, setPassword] = useState(false)
  const loc = useLocation()
  const screens = Grid.useBreakpoint()
  const { token } = theme.useToken()
  useEffect(() => {
    aapi<Me>('/me').then((m) => { session.idleS = m.idle_timeout_s; setMe(m) }).catch((e) => setError(errText(e)))
  }, [])
  useEffect(() => {
    if (!me?.permissions.includes('approvals:read')) return
    const f = encodeURIComponent(JSON.stringify([{ field: 'status', op: 'eq', value: 'pending' }]))
    const load = () => aapi<Page<unknown>>(`/approvals?limit=1&filters=${f}`, { background: true }).then((r) => setPending(r.total ?? 0)).catch(() => {})
    load()
    const t = setInterval(load, 30000)
    return () => clearInterval(t)
  }, [me, loc.pathname])
  const ctx = useMemo(
    () =>
      me && {
        me,
        can: (p: string) => me.permissions.includes(p),
        signOut: () => {
          apost('/auth/logout').catch(() => {}).finally(() => setAdminToken(null))
        },
      },
    [me],
  )
  if (error) return <Result status="error" title="Couldn't open the console" subTitle={error} extra={<Button onClick={() => setAdminToken(null)}>Sign in again</Button>} />
  if (!me || !ctx) return <Flex justify="center" align="center" style={{ height: '100vh' }}><Spin description="Loading console…" size="large"><div style={{ width: 120 }} /></Spin></Flex>
  const nav = NAV.filter((n) => ctx.can(n.perm))
  const wide = screens.lg !== false
  const userMenu = (
    <Dropdown trigger={['click']} menu={{
      items: [
        { key: 'who', label: <div><b>{me.email}</b><div style={{ fontSize: 12, opacity: .7 }}>{me.roles.join(' · ')}</div></div>, disabled: true },
        { type: 'divider' },
        { key: 'password', icon: <KeyOutlined />, label: 'Change password', onClick: () => setPassword(true) },
        { key: 'out', icon: <LogoutOutlined />, label: 'Sign out', danger: true, onClick: ctx.signOut },
      ],
    }}>
      <Button type="text" style={{ height: 40 }}>
        <Avatar size="small" style={{ background: BRAND }}>{me.email[0]?.toUpperCase()}</Avatar>
        {wide && <span style={{ marginInlineStart: 6 }}>{me.email}</span>}
      </Button>
    </Dropdown>
  )
  return (
    <AdminCtx.Provider value={ctx}>
      <IdleGuard onSignOut={ctx.signOut} />
      {password && <ChangePassword email={me.email} onClose={() => setPassword(false)} />}
      <Layout style={{ minHeight: '100vh' }} className="admin-console">
        {wide && (
          <Layout.Sider width={236} style={{ position: 'sticky', top: 0, height: '100vh', overflow: 'auto' }}>
            <Brand env={me.env} />
            <SideNav nav={nav} pending={pending} />
          </Layout.Sider>
        )}
        <Drawer open={!wide && drawer} onClose={() => setDrawer(false)} placement="left" size={260} closable={false}
          styles={{ body: { padding: 0, background: token.Layout?.siderBg ?? BRAND } }}>
          <Brand env={me.env} />
          <SideNav nav={nav} pending={pending} onGo={() => setDrawer(false)} />
        </Drawer>
        <Layout>
          <Layout.Header style={{ display: 'flex', alignItems: 'center', gap: 12, borderBottom: `1px solid ${token.colorBorderSecondary}`, position: 'sticky', top: 0, zIndex: 10 }}>
            {!wide && <Button type="text" icon={<MenuOutlined />} onClick={() => setDrawer(true)} aria-label="Open menu" />}
            <Typography.Text strong>{nav.find((n) => isAt(n.to, loc.pathname))?.label ?? 'Tthoron Admin'}</Typography.Text>
            <span style={{ flex: 1 }} />
            {userMenu}
          </Layout.Header>
          <Layout.Content style={{ padding: wide ? 24 : 12, maxWidth: 1440, width: '100%', margin: '0 auto' }}>
            <PageLoader>
            <Routes>
              <Route index element={ctx.can('overview:read') ? <Overview /> : nav[0] ? <Navigate to={nav[0].to} replace /> : <Result status="403" title="Your role has no sections here" />} />
              <Route path="users" element={<Users />} />
              <Route path="users/:id" element={<UserDetail />} />
              <Route path="payments" element={<Payments />} />
              <Route path="subscriptions" element={<Subscriptions />} />
              <Route path="catalog" element={<Catalog />} />
              <Route path="finance" element={<Finance />} />
              <Route path="usage" element={<UsagePage />} />
              <Route path="settings" element={<Settings />} />
              <Route path="approvals" element={<Approvals />} />
              <Route path="audit" element={<Audit />} />
              <Route path="admins" element={<Admins />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </PageLoader>
          </Layout.Content>
        </Layout>
      </Layout>
    </AdminCtx.Provider>
  )
}

function ChangePassword({ email, onClose }: { email: string; onClose: () => void }) {
  const { message } = AntApp.useApp()
  return (
    <FormModal<{ current_password: string; password: string }> title="Change password" confirm="Change password" reason={false} width={440}
      note="Signs you out everywhere else." onClose={onClose}
      onSubmit={async (v) => {
        await apost('/auth/password/change', v)
        message.success('Password changed. Your other sessions were signed out.')
      }}>
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <Form.Item name="current_password" label="Current password" rules={[{ required: true, message: 'Enter your current password.' }]}>
        <Input.Password autoComplete="current-password" autoFocus />
      </Form.Item>
      <Form.Item name="password" label="New password" extra="At least 8 characters. A few unrelated words work well."
        rules={[{ required: true, message: 'Choose a new password.' }, { min: 8, message: 'Use at least 8 characters.' }]}>
        <Input.Password autoComplete="new-password" />
      </Form.Item>
    </FormModal>
  )
}
