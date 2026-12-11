import { BROWSER_DEMO } from './api'
import { useState, type FormEvent } from 'react'
import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, BadgeCheck, ChartNoAxesCombined, ChevronRight, Compass, FlaskConical, Gift, Globe2, LayoutDashboard, Menu, Moon, PanelLeftClose, PanelLeftOpen, ShieldCheck, Sparkles, Sun, Trophy, UserRound, X } from 'lucide-react'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useFin } from './state'
import { Brand, ErrorNotice, FinePrint, Modal, Pill } from './ui'

export const navigation = [
  ['dashboard', 'Dashboard', '仪表盘', LayoutDashboard],
  ['advisor', 'AI Advisor', 'AI 投顾', Compass],
  ['analysis', 'Portfolio Analysis', '组合分析', ChartNoAxesCombined],
  ['validation', 'Strategy Validation', '策略验证', BadgeCheck],
  ['sandbox', 'Investment Sandbox', '投资沙盒', FlaskConical],
  ['assistant', 'AI Assistant', 'AI 助手', Sparkles],
  ['challenge', 'Investment Challenge', '投资挑战赛', Trophy],
  ['rewards', 'Rewards', '积分商城', Gift],
  ['profile', 'Profile', '个人设置', UserRound],
] as const

export function Appearance() {
  const { lang, theme, t, setLang, toggleTheme } = useFin()
  return <div className="appearance">
    <button className="icon-button language" type="button" onClick={() => setLang(lang === 'en' ? 'zh' : 'en')} title={t('Switch to Simplified Chinese', '切换至英语')} aria-label={t('Switch to Simplified Chinese', '切换至英语')}><Globe2 size={16} /><span>{lang === 'en' ? 'EN' : '中文'}</span></button>
    <button className="icon-button" type="button" onClick={toggleTheme} aria-label={t('Toggle color theme', '切换颜色主题')} title={t('Toggle color theme', '切换颜色主题')}>{theme === 'light' ? <Moon size={17} /> : <Sun size={18} />}</button>
  </div>
}

export function Welcome() {
  const { profile, loading, t, authenticate, connectionError } = useFin()
  const navigate = useNavigate()
  const [mode, setMode] = useState<'login' | 'register' | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<unknown>(null)
  if (profile) return <Navigate to="/dashboard" replace />
  async function enter(flow: string, data?: unknown) {
    setPending(true)
    setError(null)
    try {
      await authenticate(flow, data)
      navigate('/dashboard')
    } catch (error) { setError(error) }
    finally { setPending(false) }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void enter(mode!, Object.fromEntries(data))
  }
  const open = (next: 'login' | 'register') => { setError(null); setMode(next) }
  return <div className="welcome">
    <header className="welcome-nav">
      <Brand /><div className="welcome-nav-actions"><Appearance />{!BROWSER_DEMO && <button className="button secondary header-signin" onClick={() => open('login')}>{t('Sign In', '登录')}</button>}</div>
    </header>
    <main className="welcome-main">
      <section className="welcome-hero">
        <div className="welcome-copy">
          <div className="welcome-kicker"><i />{t('TRY BEFORE YOU INVEST.', '先练习，再投资。')}</div>
          <h1>{t('Your First Step Toward', '迈出更聪明的')} <em>{t('Smarter Investing.', '投资第一步。')}</em></h1>
          <p>{t('Discover your investment style, explore AI-powered portfolios, and practice investing before risking real money.', '了解自己的投资风格，探索 AI 驱动的投资组合，在投入真实资金前先用虚拟资金练习。')}</p>
          <div className="button-row">
            {!BROWSER_DEMO && <button className="button primary" type="button" onClick={() => open('register')} disabled={loading || pending}>{t('Get Started', '开始使用')}<ArrowRight size={17} /></button>}
            <button className={BROWSER_DEMO ? 'button primary' : 'button secondary'} type="button" onClick={() => void enter('guest')} disabled={loading || pending}>{pending && !mode
              ? BROWSER_DEMO ? t('Preparing the simulator…', '正在加载模拟器…') : t('Opening…', '正在打开…')
              : t('Continue as Guest', '以访客身份继续')}<ArrowUpRight size={16} /></button>
          </div>
          {BROWSER_DEMO && <small className="fine-print browser-demo-note">{t('Your progress is stored in this browser. The first visit loads the investment simulator.', '进度保存在当前浏览器中。首次体验需要加载投资模拟器。')}</small>}
          {!mode && <ErrorNotice error={error || (connectionError && new Error('The local API is unavailable. Check that both services are running.'))} />}
        </div>
        <div className="hero-visual" aria-hidden>
          <div className="hero-grid" />
          <div className="hero-caption"><span><i />{t('FINPILOT AI', 'FINPILOT AI')}</span><Compass size={21} /></div>
          <div className="orbital">
            <span className="orbit orbit-one" /><span className="orbit orbit-two" /><span className="orbit orbit-three" />
            <span className="orbit cross-a" /><span className="orbit cross-b" />
            <span className="orbit-dot dot-a" /><span className="orbit-dot dot-b" /><span className="orbit-dot dot-c" />
            <div className="compass-core"><Compass size={73} strokeWidth={1} /></div>
            <div className="orbit-chip chip-advisor"><Compass size={15} />{t('AI Advisor', 'AI 投顾')}</div>
            <div className="orbit-chip chip-analysis"><Activity size={15} />{t('Portfolio Analysis', '组合分析')}</div>
            <div className="orbit-chip chip-replay"><FlaskConical size={15} />{t('Market Replay', '行情回放')}</div>
          </div>
          <div className="hero-footer"><span>{t('A practice space for new investors', '投资新手的实践空间')}</span><ArrowDownRight size={16} /></div>
        </div>
      </section>
      <section className="welcome-features" aria-label={t('FinPilot features', 'FinPilot 功能')}>
        {[
          [Compass, 'Personalized AI Investment Advice', '个性化 AI 投资建议', 'Build a portfolio around your goals and your comfort with risk.', '根据投资目标和风险承受能力构建组合。'],
          [FlaskConical, 'Practice with Virtual Money', '用虚拟资金练习', 'Replay real markets and see how your portfolio would have behaved.', '回放真实历史行情，观察组合在过去的表现。'],
          [ShieldCheck, 'Learn and Grow Through Investing', '在投资实践中学习', 'Understand the trade-offs behind every allocation.', '理解每一项资产配置背后的权衡。'],
        ].map(([Icon, title, zh, copy, copyZh]) => <article key={String(title)}><div className="icon-tile"><Icon size={20} /></div><div><h2>{t(String(title), String(zh))}</h2><p>{t(String(copy), String(copyZh))}</p></div></article>)}
      </section>
      <FinePrint />
    </main>
    {mode && <Modal title={mode === 'register' ? t('Create your account', '创建账户') : t('Sign in to FinPilot', '登录 FinPilot')} onClose={() => { if (!pending) setMode(null) }}>
      <form className="stack" onSubmit={submit}>
        {mode === 'register' && <label>{t('Name', '名称')}<input required name="name" maxLength={50} autoComplete="name" /></label>}
        <label>{t('Email', '邮箱')}<input required name="email" type="email" maxLength={254} autoComplete="email" /></label>
        <label>{t('Password', '密码')}<input required name="password" type="password" minLength={8} maxLength={128} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} /></label>
        <ErrorNotice error={error} />
        <button className="button primary" type="submit" disabled={pending}>{pending ? t('Working…', '处理中…') : mode === 'register' ? t('Create Account', '创建账户') : t('Sign In', '登录')}<ArrowRight size={16} /></button>
        <button type="button" className="text-button" disabled={pending} onClick={() => open(mode === 'register' ? 'login' : 'register')}>{mode === 'register' ? t('I already have an account', '已有账户') : t('Create a local account', '创建本地账户')}</button>
      </form>
    </Modal>}
  </div>
}

export function Shell() {
  const { t, profile, loading, market, refresh, connectionError } = useFin()
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('finpilot.sidebar') === '1')
  const [menuOpen, setMenuOpen] = useState(false)
  if (loading) return <div className="splash"><Brand /><p>{t('Opening FinPilot…', '正在打开 FinPilot…')}</p></div>
  if (!profile && connectionError) return <div className="splash"><Brand /><p>{t('The local API is unavailable.', '本地 API 无法连接。')}</p><button className="button secondary" onClick={() => void refresh().catch(() => {})}>{t('Retry connection', '重新连接')}</button></div>
  if (!profile) return <Navigate to="/" replace />
  const active = navigation.find(([id]) => location.pathname.startsWith('/' + id))
  const title = active ? t(active[1], active[2]) : t('Membership', '会员')
  const [current] = location.pathname.slice(1).split('/')
  const name = profile.user.name === 'Guest' ? t('Guest', '访客') : profile.user.name
  return <div className={`shell ${collapsed ? 'collapsed' : ''}`}>
    {menuOpen && <button className="nav-overlay" aria-label={t('Close navigation', '关闭导航')} onClick={() => setMenuOpen(false)} />}
    <aside className={`sidebar ${menuOpen ? 'mobile-open' : ''}`}>
      <div className="sidebar-brand"><Brand /><button className="icon-button mobile-menu" aria-label={t('Close navigation', '关闭导航')} onClick={() => setMenuOpen(false)}><X size={20} /></button></div>
      <nav aria-label={t('Main navigation', '主导航')}>
        <div className="nav-section">{t('WORKSPACE', '工作台')}</div>
        {navigation.slice(0, 6).map(([id, e, z, Icon]) => <NavLink key={id} to={'/' + id} onClick={() => setMenuOpen(false)} title={t(e, z)}><Icon size={19} /><span>{t(e, z)}</span></NavLink>)}
        <div className="nav-section">{t('COMMUNITY', '社区')}</div>
        {navigation.slice(6).map(([id, e, z, Icon]) => <NavLink key={id} to={'/' + id} onClick={() => setMenuOpen(false)} title={t(e, z)}><Icon size={19} /><span>{t(e, z)}</span></NavLink>)}
      </nav>
      <div className="sidebar-bottom">
        <Link to="/membership" className="side-plan" onClick={() => setMenuOpen(false)} title={t('View membership', '查看会员')}><Sparkles size={18} /><span><b>FinPilot {profile.membership.tier}</b><small>{t('View membership', '查看会员')}</small></span><ArrowUpRight size={14} /></Link>
        <button className="icon-button collapse-button" title={t('Toggle sidebar', '折叠或展开侧栏')} aria-label={t('Toggle sidebar', '折叠或展开侧栏')} onClick={() => { localStorage.setItem('finpilot.sidebar', collapsed ? '0' : '1'); setCollapsed(!collapsed) }}>{collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}</button>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumbs"><button className="icon-button mobile-menu" aria-label={t('Open navigation', '打开导航')} onClick={() => setMenuOpen(true)}><Menu size={21} /></button><span>{t('Workspace', '工作台')}</span><ChevronRight size={14} /><strong>{title}</strong></div>
        <div className="top-actions"><Appearance /><Link className="top-membership" to="/membership"><Pill variant={profile.membership.tier === 'Pro' ? 'gold' : 'neutral'}>{profile.membership.tier}</Pill></Link><Link className="avatar" to="/profile" aria-label={t('Open profile', '打开设置')} title={name}>{name.slice(0, 1).toUpperCase()}</Link></div>
      </header>
      <main className="workspace-main" key={current}><Outlet /><footer className="workspace-footer"><FinePrint />{market?.end && <p className="fine-print">{t('Market cache', '行情缓存')} · {market.end}{market.stale ? t(' · snapshot', ' · 历史快照') : ''}</p>}</footer></main>
    </div>
  </div>
}
