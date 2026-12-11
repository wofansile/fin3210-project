import { ArrowRight, BadgeCheck, ChartNoAxesCombined, Coins, Compass, FlaskConical, Goal as GoalIcon, Layers3, ShieldCheck, Sparkles, Trophy, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from './api'
import { Donut, HistoryChart } from './charts'
import { goalLabels, money, objectives, pct } from './i18n'
import { useFin } from './state'
import type { Simulation } from './types'
import { Pill, QuickLink, RouteButton, SectionTitle, Stat } from './ui'

export function Dashboard() {
  const { t, lang, profile, market } = useFin()
  const { risk, investment, portfolio, goal, simulations, membership, points, user } = profile!
  const recent = simulations[0]
  const [replay, setReplay] = useState<Simulation | null>(null)
  useEffect(() => {
    if (!recent?.id) return
    const stop = new AbortController()
    api<Simulation>('/simulation/' + recent.id, { signal: stop.signal }).then(setReplay).catch(() => {})
    return () => stop.abort()
  }, [recent?.id])
  return <>
    <div className="dashboard-heading">
      <div><div className="eyebrow">{t('YOUR INVESTING WORKSPACE', '你的投资工作台')}</div><h1>{user.name === 'Guest' ? t('Welcome to FinPilot.', '欢迎使用 FinPilot。') : t(`Welcome, ${user.name}.`, `欢迎你，${user.name}。`)}</h1><p>{t('Track your portfolio, practice with virtual funds, and build confidence as you go.', '追踪组合，用虚拟资金练习，逐步积累投资经验。')}</p></div>
      <Pill variant={market?.end && !market.stale ? 'green' : 'neutral'}><i className="status-dot" />{market?.end ? (market.stale ? t('Historical data snapshot', '历史行情快照') : t('Market cache ready', '行情缓存就绪')) : t('Market cache unavailable', '暂无行情缓存')}</Pill>
    </div>
    {!risk && <section className="dashboard-hero">
      <div className="dashboard-hero-copy"><div className="dashboard-hero-icon"><Compass size={23} /></div><h2>{t('Discover Your Investment Profile', '探索你的投资画像')}</h2><p>{t('Answer nine questions about your goals and comfort with risk. FinPilot will use your answers to build an ETF portfolio you can practice with.', '回答九道关于目标和风险承受能力的问题。FinPilot 将据此构建一个可用于模拟练习的 ETF 组合。')}</p><RouteButton to="/advisor">{t('Start Risk Assessment', '开始风险评估')}</RouteButton></div>
      <div className="dashboard-orbit" aria-hidden><span /><span /><span /><Compass size={112} strokeWidth={.7} /></div>
    </section>}
    {risk && !portfolio && <div className="card padded"><SectionTitle title={t('Your profile is ready', '风险画像已就绪')} text={t('Generate your first ETF portfolio to see allocations and risk estimates.', '生成首个 ETF 组合，查看资产配置与风险估计。')} /><RouteButton to="/advisor">{t('Continue to AI Advisor', '继续使用 AI 投顾')}</RouteButton></div>}
    <div className="stat-grid four">
      <Stat icon={ShieldCheck} label={t('Risk profile', '风险画像')} value={risk ? `C${risk.level}` : '—'} detail={risk ? risk.name[lang] : t('Assessment pending', '尚未评估')} />
      <Stat icon={GoalIcon} label={t('Investment goal', '投资目标')} value={investment ? t(...objectives[investment.objective]) : '—'} detail={goal ? t(...goalLabels[goal.status]) : t('No target set', '尚未设置目标')} />
      <Stat icon={Wallet} label={t('Virtual portfolio value', '虚拟组合价值')} value={money(recent?.current.value)} detail={recent ? t(`${pct(recent.current.return, true)} total return · ${pct(recent.progress, false, 0)} complete`, `累计收益 ${pct(recent.current.return, true)} · 已完成 ${pct(recent.progress, false, 0)}`) : t('No active replay', '尚无历史回放')} />
      <Stat icon={Coins} label={t('FinPoints balance', 'FinPoints 余额')} value={`${points.toLocaleString()} FP`} detail={t(`${membership.tier} membership`, `${membership.tier} 会员`)} />
    </div>
    {portfolio && <div className="split-grid dashboard-split">
      <section className="card padded"><SectionTitle title={t('Active allocation', '当前资产配置')} action={<RouteButton to="/analysis" variant="quiet">{t('Open analysis', '查看分析')}</RouteButton>} /><Donut allocations={portfolio.allocations} compact /></section>
      <section className="card padded"><SectionTitle title={t('Portfolio risk overview', '组合风险概览')} text={t('Estimated with market close data', '根据历史收盘数据估算')} /><div className="metric-list"><span>{t('Expected annual return', '预期年化收益')}</span><strong>{pct(portfolio.expected_return, true)}</strong><span>{t('Annualized volatility', '年化波动率')}</span><strong>{pct(portfolio.volatility)}</strong><span>{t('Historical maximum drawdown', '历史最大回撤')}</span><strong>{pct(portfolio.max_drawdown)}</strong><span>{t('Market cutoff', '行情截止')}</span><strong>{portfolio.as_of}</strong></div></section>
    </div>}
    {replay && <section className="card padded"><SectionTitle title={t('Sandbox performance', '沙盒表现')} action={<RouteButton to="/sandbox" variant="quiet">{t('View replay', '查看回放')}</RouteButton>} /><HistoryChart data={replay.history} kind="value" /></section>}
    <section className="quick-section"><SectionTitle title={t('Explore your workspace', '探索工作台')} /><div className="quick-grid">
      <QuickLink title={t('Get AI Advice', '获取 AI 建议')} subtitle={t('Goals and portfolio recommendations', '目标检查与组合建议')} icon={Compass} to="/advisor" />
      <QuickLink title={t('Analyze My Portfolio', '分析投资组合')} subtitle={t('Allocation, risk and diversification', '配置、风险与分散化')} icon={ChartNoAxesCombined} to="/analysis" />
      <QuickLink title={t('Validate the Strategy', '验证策略有效性')} subtitle={t('Walk-forward out-of-sample test', '滚动样本外检验')} icon={BadgeCheck} to="/validation" />
      <QuickLink title={t('Start Virtual Investing', '开始虚拟投资')} subtitle={t('Replay market history', '回放真实历史行情')} icon={FlaskConical} to="/sandbox" />
      <QuickLink title={t('Ask AI', '询问 AI')} subtitle={t('Make sense of investing terms', '理解常见投资术语')} icon={Sparkles} to="/assistant" />
      <QuickLink title={t('Investment Challenge', '投资挑战赛')} subtitle={t('Explore the six-month format', '了解半年赛季规则')} icon={Trophy} to="/challenge" />
      <QuickLink title={t('FinPilot Membership', 'FinPilot 会员')} subtitle={t('View plan features', '查看会员权益')} icon={Layers3} to="/membership" />
    </div></section>
  </>
}
