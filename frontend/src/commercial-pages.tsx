import { ArrowRight, BookOpen, Check, Coins, Compass, Crown, Gift, GraduationCap, LineChart, SlidersHorizontal, Sparkles, Trophy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from './api'
import { money, number, pct, prettyDate } from './i18n'
import { useFin } from './state'
import { ErrorNotice, Modal, Notice, PageTitle, Pill, RouteButton, SectionTitle, Stat } from './ui'

type Style = "managed" | "assisted" | "self"
const styles: Record<Style, { icon: typeof Compass; name: [string, string]; text: [string, string] }> = {
  managed: { icon: Compass, name: ['AI Managed Portfolio', 'AI 管理组合'], text: ['Use the AI allocation as your starting point.', '直接采用 AI 建议配置。'] },
  assisted: { icon: SlidersHorizontal, name: ['AI Assisted Portfolio', 'AI 辅助组合'], text: ['Start with AI guidance and adjust the allocation.', '在 AI 配置基础上手动调整。'] },
  self: { icon: LineChart, name: ['Self-Directed Trading', '自主交易'], text: ['Choose ordinary stocks and ETFs in the proposed format.', '在规划模式中自主选择普通股票与 ETF。'] },
}
type Challenge = { id: string; start: string; end: string; initial: number; style: Style | null; sample_claimed: boolean }
type Leader = { name: string; return: number; sharpe: number; drawdown: number; score: number; style: Style }

export function ChallengePage() {
  const { t, refresh } = useFin()
  const [season, setSeason] = useState<Challenge | null>(null)
  const [leaders, setLeaders] = useState<Leader[]>([])
  const [style, setStyle] = useState<Style>('managed')
  const [join, setJoin] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [message, setMessage] = useState('')
  const load = () => api<Challenge>('/challenge/current').then(setSeason)
  useEffect(() => { Promise.all([load(), api<Leader[]>('/challenge/leaderboard').then(setLeaders)]).catch(setError) }, [])
  async function submit(action: 'join' | 'sample-reward') {
    setBusy(true); setError(null)
    try {
      await api('/challenge/' + action, { method: 'POST', body: action === 'join' ? { style } : undefined })
      await Promise.all([load(), refresh()])
      setJoin(false)
      if (action === 'sample-reward') setMessage(t('500 sample FinPoints added to your local balance.', '已向本地账户添加 500 示例 FinPoints。'))
    } catch (error) { setError(error) }
    finally { setBusy(false) }
  }
  return <>
    <PageTitle eyebrow={t('PRACTICE WITH A PURPOSE', '在实践中提升')} title={t('Investment Challenge', '投资挑战赛')} subtitle={t('Explore the proposed six-month FinPilot Investment Challenge.', '体验 FinPilot 半年投资挑战赛原型。')}
      action={<Pill variant="gold">{t('Competition prototype', '比赛原型')}</Pill>} />
    <ErrorNotice error={error} />
    <section className="feature-hero challenge-hero"><Trophy size={34} /><div>
      <h2>{t('A season to test your strategy', '用一个赛季检验策略')}</h2>
      <p>{t('Free entry · January–June and July–December · $10,000 virtual starting balance', '免费报名 · 1–6 月及 7–12 月 · 10,000 美元虚拟起始资金')}</p>
      {season && <p>{season.id} · {season.start} – {season.end}</p>}
    </div>{!season?.style && <button className="button primary" disabled={!season} onClick={() => setJoin(true)}>{t('Join Challenge', '报名挑战赛')}<ArrowRight size={17} /></button>}</section>
    <div className="three-grid">{(Object.keys(styles) as Style[]).map(id => {
      const item = styles[id]
      const Icon = item.icon
      return <section className="card padded" key={id}><div className="icon-tile"><Icon size={20} /></div><h3>{t(...item.name)}</h3><p className="muted">{t(...item.text)}</p></section>
    })}</div>
    {season?.style && <section className="card padded">
      <SectionTitle title={t('Your prototype competition account', '你的比赛原型账户')} text={t(...styles[season.style].name)} action={<Pill variant="green">{t('Registered', '已报名')}</Pill>} />
      <div className="mini-stats"><div><small>{t('Virtual starting balance', '虚拟起始资金')}</small><strong>{money(season.initial)}</strong></div><div><small>{t('Season', '赛季')}</small><strong>{season.id}</strong></div></div>
      {message && <Notice variant="success">{message}</Notice>}
      <div className="button-row">
        <button className="button secondary" onClick={() => { setStyle(season.style!); setJoin(true) }}>{t('Change Investment Style', '更换投资模式')}</button>
        <button className="button primary" onClick={() => void submit('sample-reward')} disabled={busy || season.sample_claimed}>{season.sample_claimed ? t('Sample Reward Claimed', '已领取示例积分') : t('Claim Sample Reward · 500 FP', '领取示例积分 · 500 FP')}</button>
      </div>
    </section>}
    <section className="card padded">
      <SectionTitle title={t('Sample leaderboard', '示例排行榜')} text={t('Illustrative leaderboard — sample participants and results.', '示例排行榜：参赛者与结果均为示例。')} />
      <div className="table-wrap"><table><thead><tr><th>{t('Rank', '排名')}</th><th>{t('Participant', '参赛者')}</th><th>{t('Total return', '累计收益')}</th><th>{t('Sharpe', '夏普')}</th><th>{t('Max drawdown', '最大回撤')}</th><th>{t('Score', '综合分数')}</th><th>{t('Style', '投资模式')}</th></tr></thead>
        <tbody>{leaders.map((item, i) => <tr key={item.name}><td>{i + 1}</td><td><b>{item.name}</b></td><td>{pct(item.return, true)}</td><td>{number(item.sharpe)}</td><td>{pct(item.drawdown)}</td><td>{number(item.score, 1)}</td><td>{t(...styles[item.style].name)}</td></tr>)}</tbody></table></div>
      <p className="fine-print">{t('Score uses 40% return percentile, 40% Sharpe percentile, and 20% drawdown-control percentile. Smaller drawdowns score higher on drawdown control.', '综合评分由 40% 收益百分位、40% 夏普率百分位和 20% 回撤控制百分位构成。回撤越小，控制得分越高。')}</p>
    </section>
    <section className="card padded"><SectionTitle title={t('Season rules & example rewards', '赛季规则与示例奖励')} />
      <p>{t('Ordinary stocks and ETFs qualify in the proposed format. Additional deposits, leverage, short selling, crypto, options and futures are excluded.', '拟支持普通股票及 ETF。比赛不允许追加虚拟资金、杠杆、卖空、加密资产、期权及期货。')}</p>
      <p>{t('Proposed awards: first 5,000 FP · second 3,000 FP · third 2,000 FP · top 10% 500 FP. Points have no cash value and cannot be transferred.', '暂定奖励：第一名 5,000 FP · 第二名 3,000 FP · 第三名 2,000 FP · 前 10% 500 FP。积分无现金价值且不可转让。')}</p>
      <p className="fine-print">{t('Example participants and competition accounts support a walkthrough. Live competition trading and settlement are planned.', '示例参赛者与比赛账户供体验流程使用。实时比赛交易与结算为后续规划。')}</p></section>
    {join && <Modal title={t('Choose an investment style', '选择投资模式')} onClose={() => { if (!busy) setJoin(false) }}><div className="options">{(Object.keys(styles) as Style[]).map(id => <label key={id} className={style === id ? 'selected' : ''}><input type="radio" name="style" checked={style === id} onChange={() => setStyle(id)} /><span>{t(...styles[id].name)}</span></label>)}</div><ErrorNotice error={error} /><div className="button-row"><button className="button secondary" disabled={busy} onClick={() => setJoin(false)}>{t('Cancel', '取消')}</button><button className="button primary" disabled={busy} onClick={() => void submit('join')}>{t('Confirm Participation', '确认报名')}</button></div></Modal>}
  </>
}

type Reward = { id: string; en: string; zh: string; points: number; days?: number }
type Balances = { balance: number; transactions: { id: number; amount: number; reason: string; created: string }[]; redemptions: { id: string; reward: string; points: number; created: string }[] }
const rewardIcons = { pro7: Crown, mug: Gift, pro30: Sparkles, book: BookOpen, coupon: GraduationCap }
export function RewardsPage() {
  const { t, lang, profile, refresh } = useFin()
  const [items, setItems] = useState<Reward[]>([])
  const [history, setHistory] = useState<Balances | null>(null)
  const [selected, setSelected] = useState<Reward | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [message, setMessage] = useState('')
  const balance = history?.balance ?? profile!.points
  const load = () => api<Balances>('/rewards/balance').then(setHistory)
  useEffect(() => { Promise.all([load(), api<Reward[]>('/rewards/catalog').then(setItems)]).catch(setError) }, [])
  async function redeem() {
    if (!selected) return
    setBusy(true); setError(null)
    try {
      await api('/rewards/redeem', { body: { reward: selected.id } })
      setMessage(selected.days ? t('Reward redeemed. Your Pro membership has been updated.', '兑换成功，已更新 Pro 会员状态。') : t('Reward redeemed. A prototype record has been saved.', '兑换成功，已保存原型兑换记录。'))
      await Promise.all([load(), refresh()])
      setSelected(null)
    } catch (error) { setError(error) }
    finally { setBusy(false) }
  }
  return <>
    <PageTitle eyebrow={t('FINPOINTS', 'FINPOINTS 积分')} title={t('Rewards Center', '积分商城')} subtitle={t('Use FinPoints for membership time and illustrative rewards.', '使用 FinPoints 兑换会员时长及示例奖励。')} />
    <ErrorNotice error={!selected && error} />
    {message && <Notice variant="success">{message}</Notice>}
    <div className="split-grid"><Stat icon={Coins} label={t('Current FinPoints balance', '当前 FinPoints 余额')} value={`${balance.toLocaleString()} FP`} /><section className="card padded reward-entry"><div><h3>{t('Explore the sample reward flow', '体验示例奖励领取')}</h3><p className="muted">{t('Join the challenge prototype to claim example FinPoints.', '参加挑战赛原型即可领取示例积分。')}</p></div><RouteButton variant="quiet" to="/challenge">{t('View Challenge', '查看挑战赛')}</RouteButton></section></div>
    <SectionTitle title={t('Available rewards', '可兑换奖励')} />
    <div className="three-grid">{items.map(item => {
      const Icon = rewardIcons[item.id as keyof typeof rewardIcons] ?? Gift
      return <article className="card padded reward-card" key={item.id}><div className="icon-tile"><Icon size={22} /></div><div><h3>{item[lang]}</h3><p className="muted">{item.points.toLocaleString()} FP</p></div><button className="button secondary" onClick={() => { setSelected(item); setError(null); setMessage('') }}>{t('Redeem', '兑换')}</button></article>
    })}</div>
    <div className="split-grid">
      <section className="card padded"><SectionTitle title={t('Points History', '积分历史')} />{history?.transactions.length ? <div className="history-list">{history.transactions.map(row => <div key={row.id}><span>{row.reason === 'sample_challenge' ? t('Sample challenge reward', '挑战赛示例奖励') : t('Reward redemption', '奖励兑换')}<small>{prettyDate(row.created, lang)}</small></span><b>{row.amount > 0 ? '+' : ''}{row.amount} FP</b></div>)}</div> : <p className="muted">{t('Your points activity will appear here.', '积分活动将显示在此处。')}</p>}</section>
      <section className="card padded"><SectionTitle title={t('Redemption History', '兑换历史')} />{history?.redemptions.length ? <div className="history-list">{history.redemptions.map(row => <div key={row.id}><span>{items.find(item => item.id === row.reward)?.[lang] ?? row.reward}<small>{prettyDate(row.created, lang)}</small></span><b>{row.points} FP</b></div>)}</div> : <p className="muted">{t('Your redemptions will appear here.', '兑换记录将显示在此处。')}</p>}</section>
    </div>
    {selected && <Modal title={t('Confirm redemption', '确认兑换')} onClose={() => { if (!busy) setSelected(null) }}><div className="stack"><p>{selected[lang]} · {selected.points.toLocaleString()} FP</p>
      {balance < selected.points && <Notice variant="warning">{t('Insufficient FinPoints.', 'FinPoints 积分不足。')}</Notice>}
      {!selected.days && <Notice>{t('This records an illustrative redemption. There is no product delivery.', '此处仅保存示例兑换记录，不安排礼品配送。')}</Notice>}
      <ErrorNotice error={error} /><div className="button-row"><button className="button secondary" disabled={busy} onClick={() => setSelected(null)}>{t('Cancel', '取消')}</button><button className="button primary" disabled={busy || balance < selected.points} onClick={() => void redeem()}>{t('Confirm Redemption', '确认兑换')}</button></div></div></Modal>}
  </>
}

export function MembershipPage() {
  const { t, lang, profile } = useFin()
  const { membership } = profile!
  const [step, setStep] = useState<number | null>(null)
  const free = [t('Risk assessment and ETF recommendation', '风险评估及 ETF 组合建议'), t('Goal check and diversification diagnostics', '目标检查与分散化诊断'), t('Monte Carlo projection and challenge access', '蒙特卡洛模拟与挑战赛'), t('One active virtual portfolio', '一个活跃虚拟组合'), t('Limited daily assistant access', '有限的每日 AI 助手额度')]
  const pro = [t('Everything in FinPilot Free', '包含 FinPilot Free 的全部权益'), t('Up to five active virtual portfolios', '最多五个活跃虚拟组合'), t('Multi-portfolio replay comparison', '多组合回放比较'), t('Higher daily assistant allowance', '更高的每日 AI 助手额度')]
  return <>
    <PageTitle eyebrow={t('FINPILOT PLANS', 'FINPILOT 方案')} title={t('Membership', '会员')} subtitle={t('Explore plan features and how a Pro trial works.', '查看会员权益与 Pro 试用方式。')} />
    <div className="split-grid plans">{(['Free','Pro'] as const).map(plan => <section className={`card padded plan-card ${plan === 'Pro' ? 'plan-pro' : ''}`} key={plan}>
      <div className="section-title"><div className="icon-tile">{plan === 'Pro' ? <Crown size={23} /> : <Compass size={23} />}</div>{membership.tier === plan && <Pill variant="green">{t('Current plan', '当前方案')}</Pill>}</div>
      <h2>FinPilot {plan}</h2><div className="plan-price">{plan === 'Pro' ? '$4.99' : '$0'} <small>{t('/ month', '/ 月')}</small></div>
      {plan === 'Pro' && <p className="fine-print">{t('Illustrative price', '示例价格')}</p>}
      <ul className="check-list">{(plan === 'Free' ? free : pro).map(item => <li key={item}><Check size={17} />{item}</li>)}</ul>
      {plan === 'Pro' && <button className="button primary" onClick={() => setStep(0)}>{t('Preview Pro Purchase', '预览 Pro 购买流程')}<ArrowRight size={16} /></button>}
    </section>)}</div>
    <section className="card padded">
      <SectionTitle title={t('30-day Pro trial', '30 天 Pro 试用')} action={membership.pro_until ? <Pill variant="green">{t('Active through', '有效期至')} {prettyDate(membership.pro_until, lang)}</Pill> : undefined} />
      <p>{t('Complete a personal historical replay and generate your review to earn 30 days of Pro. FinPoints membership rewards can also add time to your plan.', '完成个人历史回放并生成复盘，即可获得 30 天 Pro。使用 FinPoints 兑换会员也可增加会员时间。')}</p>
      <div className="button-row"><RouteButton to="/sandbox" variant="secondary">{t('Open Sandbox', '打开投资沙盒')}</RouteButton><Link to="/rewards" className="button quiet">{t('Browse Rewards', '查看积分奖励')}</Link></div>
    </section>
    <section className="card padded"><SectionTitle title={t('Planned Pro features', '规划中的 Pro 功能')} /><p className="muted">{t('Advanced stress testing, periodic portfolio reporting, and expanded investment reviews.', '高级压力测试、定期组合报告及更深入的投资复盘。')}</p></section>
    {step !== null && <Modal title={t('Pro purchase preview', 'Pro 购买预览')} onClose={() => setStep(null)}><div className="stack">
      <Pill variant="gold">{t('Simulated purchase', '模拟购买')}</Pill>
      {step === 0 ? <><p>{t('FinPilot Pro · illustrative $4.99/month. This preview collects no payment information.', 'FinPilot Pro · 示例价格每月 4.99 美元。此预览不收集支付信息。')}</p><button className="button primary" onClick={() => setStep(1)}>{t('Confirm Mock Purchase', '确认模拟购买')}</button></>
        : <><Notice variant="success">{t('Purchase preview complete. The checkout is illustrative. Use the trial or FinPoints to activate local Pro time.', '已完成模拟购买。可通过回放试用奖励或 FinPoints 激活本地 Pro 时长。')}</Notice><button className="button secondary" onClick={() => setStep(null)}>{t('Done', '完成')}</button></>}
    </div></Modal>}
  </>
}
