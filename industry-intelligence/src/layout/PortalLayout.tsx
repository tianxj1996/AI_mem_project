import { Button, Drawer, Dropdown, Layout, Menu, App as AntApp } from 'antd'
import { LogoutOutlined, MenuOutlined, PlusOutlined, ReloadOutlined, UserOutlined } from '@ant-design/icons'
import { useState } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router'
import { api } from '../services/api'
import { COLORS } from '../theme'
import { COPYRIGHT } from './copyright'

const { Header, Content, Footer } = Layout
/** 顶栏按钮比默认略大，与 16px 的菜单文字匹配 */
const NAV_BTN = { height: 36, fontSize: 15, paddingInline: 16 }

export function PortalLayout() {
  const nav = useNavigate()
  const loc = useLocation()
  const { message } = AntApp.useApp()
  const session = api.session()
  /** 手机端（≤ 767px）导航收进右侧抽屉；桌面端与手机端两套入口由 CSS 按宽度二选一 */
  const [menuOpen, setMenuOpen] = useState(false)
  const active = loc.pathname.startsWith('/cases') ? 'cases' : loc.pathname.startsWith('/projects') ? 'projects' : loc.pathname === '/' ? 'home' : ''
  const items = [
    { key: 'home', label: <Link to="/">首页</Link> },
    { key: 'cases', label: <Link to="/cases">案例库</Link> },
    ...(session ? [{ key: 'projects', label: <Link to="/projects">我的方案</Link> }] : []),
  ]
  const go = (path: string) => {
    setMenuOpen(false)
    nav(path)
  }
  const login = () => go(`/login?redirect=${encodeURIComponent(loc.pathname + loc.search)}`)
  const account = async (key: string) => {
    setMenuOpen(false)
    if (key === 'reset') {
      api.resetDemoData()
      message.success('数据已重置')
      nav('/projects')
    } else {
      await api.logout()
      nav('/')
    }
  }

  return (
    <Layout style={{ minHeight: '100%' }}>
      <Header style={{ display: 'flex', alignItems: 'center', gap: 28, position: 'sticky', top: 0, zIndex: 10, boxShadow: 'inset 0 -1px #dee0e3' }}>
        <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 10, color: COLORS.text, flex: 'none' }}>
          <img src="/portal/logo.svg" width={32} height={32} alt="" />
          <span style={{ fontSize: 18, fontWeight: 600 }}>工业智能一体化平台</span>
        </Link>
        <Menu
          className="nav-desktop"
          theme="light"
          mode="horizontal"
          selectedKeys={[active]}
          items={items}
          style={{ flex: 1, minWidth: 0, background: 'transparent', borderBottom: 0, fontSize: 16, lineHeight: '54px' }}
        />
        <Button className="nav-desktop" type="primary" icon={<PlusOutlined />} style={NAV_BTN} onClick={() => nav('/projects/new')}>
          创建方案
        </Button>
        {session ? (
          <Dropdown
            menu={{
              items: [
                { key: 'reset', icon: <ReloadOutlined />, label: '重置数据' },
                { type: 'divider' },
                { key: 'logout', icon: <LogoutOutlined />, label: '退出登录' },
              ],
              onClick: ({ key }) => account(key),
            }}
          >
            <span className="nav-desktop" style={{ color: COLORS.sub, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontSize: 15 }}>
              <UserOutlined /> {session.displayName}
            </span>
          </Dropdown>
        ) : (
          <Button className="nav-desktop" style={NAV_BTN} onClick={login}>
            登录
          </Button>
        )}
        <Button className="nav-mobile" type="text" size="large" icon={<MenuOutlined style={{ fontSize: 20 }} />} aria-label="打开菜单" onClick={() => setMenuOpen(true)} />
      </Header>
      <Drawer
        title="工业智能一体化平台"
        placement="right"
        size={280}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        destroyOnHidden
        styles={{ body: { padding: '8px 0 16px', display: 'flex', flexDirection: 'column', gap: 16 } }}
      >
        <Menu mode="inline" selectedKeys={[active]} items={items} onClick={() => setMenuOpen(false)} style={{ borderInlineEnd: 0 }} />
        <div style={{ padding: '0 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Button type="primary" block icon={<PlusOutlined />} onClick={() => go('/projects/new')}>
            创建方案
          </Button>
          {session ? (
            <>
              <div style={{ marginTop: 8, color: COLORS.sub, display: 'flex', alignItems: 'center', gap: 6 }}>
                <UserOutlined /> {session.displayName}
              </div>
              <Button block icon={<ReloadOutlined />} onClick={() => account('reset')}>
                重置数据
              </Button>
              <Button block icon={<LogoutOutlined />} onClick={() => account('logout')}>
                退出登录
              </Button>
            </>
          ) : (
            <Button block onClick={login}>
              登录
            </Button>
          )}
        </div>
      </Drawer>
      <Content>
        <Outlet />
      </Content>
      <Footer style={{ textAlign: 'center', color: COLORS.sub, background: 'transparent', fontSize: 13, lineHeight: 1.9 }}>
        <div>工业智能一体化平台 · 一期 · 物流仓库末端码垛场景</div>
        <div>{COPYRIGHT}</div>
      </Footer>
    </Layout>
  )
}
