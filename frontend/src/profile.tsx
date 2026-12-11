import { ArrowRight, Database, LogOut, ShieldCheck, UserRound } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from './api'
import { money, objectives, prettyDate } from './i18n'
import { useFin } from './state'
import { ErrorNotice, Modal, Notice, PageTitle, Pill, RouteButton, SectionTitle } from './ui'

export function ProfilePage() {
  const { t, lang, theme, profile, market, setLang, toggleTheme, reset, refresh, signOut } = useFin()
  const { user, risk, investment, membership, points } = profile!
  const navigate = useNavigate()
  const [name, setName] = useState(user.name)
  const [saved, setSaved] = useState(false)
  const [modal, setModal] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const handle = async (action: () => Promise<void>) => {
    setBusy(true); setError(null)
    try { await action() }
    catch (error) { setError(error) }
    finally { setBusy(false) }
  }
  const save = (event: FormEvent) => {
    event.preventDefault()
    void handle(async () => {
      await api('/profile', { method: 'PUT', body: { name } })
      await refresh(); setSaved(true)
    })
  }
  return <>
    <PageTitle title={t('Profile & Settings', '个人资料与设置')} subtitle={t('Manage your account, investing preferences and application data.', '管理账户、投资偏好与应用数据。')} />
    <ErrorNotice error={!modal && error} />
    <div className="split-grid align-start">
      <section className="card padded">
        <SectionTitle title={t('Account details', '账户详情')} action={<div className="icon-tile"><UserRound size={19} /></div>} />
        <form className="stack" onSubmit={save}><label>{t('Display name', '显示名称')}<input value={name} required maxLength={50} onChange={e => { setName(e.target.value); setSaved(false) }} /></label>
          <p className="muted">{user.email ?? t('Guest session', '访客会话')}</p>
          {saved && <Notice variant="success">{t('Profile saved.', '资料已保存。')}</Notice>}
          <div className="button-row"><button className="button primary" disabled={busy || name.trim() === user.name}>{t('Save Profile', '保存资料')}</button><button type="button" className="button secondary" disabled={busy} onClick={() => void handle(async () => { await signOut(); navigate('/', { replace: true }) })}><LogOut size={16} />{t('Sign Out', '退出账户')}</button></div>
        </form>
      </section>
      <section className="card padded">
        <SectionTitle title={t('Investor profile', '投资画像')} action={<div className="icon-tile"><ShieldCheck size={19} /></div>} />
        <div className="metric-list">
          <span>{t('Risk level', '风险等级')}</span><strong>{risk ? `C${risk.level} · ${risk.name[lang]}` : '—'}</strong>
          <span>{t('Investment amount', '投资金额')}</span><strong>{money(investment?.amount)}</strong>
          <span>{t('Objective', '投资目标')}</span><strong>{investment ? t(...objectives[investment.objective]) : '—'}</strong>
          <span>{t('Membership', '会员')}</span><strong>{membership.tier}</strong>
          <span>{t('FinPoints', 'FinPoints 积分')}</span><strong>{points.toLocaleString()} FP</strong>
        </div>
        <RouteButton to="/advisor?retake=1" variant="secondary">{t('Retake Risk Assessment', '重新风险评估')}</RouteButton>
      </section>
    </div>
    <section className="card padded">
      <SectionTitle title={t('Appearance', '外观')} />
      <div className="form-grid">
        <label>{t('Language', '语言')}<select value={lang} onChange={e => setLang(e.target.value === 'zh' ? 'zh' : 'en')}><option value="en">English</option><option value="zh">简体中文</option></select></label>
        <label>{t('Color theme', '颜色主题')}<select value={theme} onChange={e => { if (theme !== e.target.value) toggleTheme() }}><option value="light">{t('Light mode', '浅色模式')}</option><option value="dark">{t('Dark mode', '深色模式')}</option></select></label>
      </div>
    </section>
    <section className="card padded">
      <SectionTitle title={t('Market data', '行情数据')} action={market?.stale && <Pill variant="gold">{t('Historical snapshot', '历史快照')}</Pill>} />
      <div className="metric-list">
        <span>{t('Source', '来源')}</span><strong>{market?.source ?? '—'}</strong>
        <span>{t('ETFs with historical data', '有历史数据的 ETF')}</span><strong>{market ? Object.keys(market.assets).length : '—'}</strong>
        <span>{t('ETFs in automatic recommendations', '自动推荐池中的 ETF')}</span><strong>{market?.recommendation_etfs ?? '—'}</strong>
        <span>{t('Common estimation cutoff', '共同估计截止日')}</span><strong>{prettyDate(market?.end, lang)}</strong>
        <span>{t('Cache download or import date', '缓存下载或导入日期')}</span><strong>{prettyDate(market?.downloaded_at, lang)}</strong>
        <span>{t('Assets without local coverage', '暂无本地数据的资产')}</span><strong>{market?.missing.join(', ') || '—'}</strong>
      </div>
      {market?.stale && <Notice>{t('The common snapshot is more than seven calendar days old. It remains available for historical practice.', '共同快照距今超过七个日历日，仍可用于历史练习。')}</Notice>}
      {!!Object.keys(market?.assets ?? {}).length && <details className="data-details"><summary>{t('View per-asset history', '按资产查看行情覆盖')}</summary><div className="table-wrap"><table><thead><tr><th>{t('Asset', '资产')}</th><th>{t('First date', '首日')}</th><th>{t('Last date', '截止日')}</th><th>{t('Sessions', '交易日')}</th></tr></thead>
        <tbody>{Object.entries(market!.assets).map(([asset, coverage]) => <tr key={asset}><td>{asset}</td><td>{coverage.start}</td><td>{coverage.end}</td><td>{coverage.rows.toLocaleString()}</td></tr>)}</tbody></table></div></details>}
    </section>
    {profile!.reset_allowed !== false && <section className="card padded danger-card">
      <SectionTitle title={t('Data Management', '数据管理')} action={<div className="icon-tile"><Database size={19} /></div>} />
      <p>{t('Reset all local accounts, portfolios, replays, messages, memberships and preferences. The app returns to the welcome page with English and light mode.', '清除所有本地账户、投资组合、回放、消息、会员及偏好，并恢复英语及浅色模式的欢迎页面。')}</p>
      <div className="button-row"><button className="button danger" disabled={busy} onClick={() => { setError(null); setModal(true) }}>{t('Reset All Data', '重置全部数据')}</button><Link className="button quiet" to="/assistant">{t('Manage chat history', '管理聊天记录')}<ArrowRight size={15} /></Link></div>
    </section>}
    {modal && <Modal title={t('Reset all local data?', '重置全部本地数据？')} onClose={() => { if (!busy) setModal(false) }}>
      <div className="stack"><Notice variant="warning">{t('This action will permanently delete all locally stored user data and restore FinPilot AI to its initial state.', '此操作将永久删除本地保存的全部用户数据，并将 FinPilot AI 恢复为初始状态。')}</Notice>
        <ErrorNotice error={error} /><div className="button-row"><button className="button secondary" disabled={busy} onClick={() => setModal(false)}>{t('Cancel', '取消')}</button><button className="button danger" disabled={busy} onClick={() => void handle(reset)}>{busy ? t('Resetting…', '正在重置…') : t('Confirm Reset', '确认重置')}</button></div></div>
    </Modal>}
  </>
}
