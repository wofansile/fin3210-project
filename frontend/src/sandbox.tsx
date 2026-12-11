import { ArrowRight, CalendarDays, ChartNoAxesCombined, ChevronRight, FlaskConical, Pause, Play, RefreshCw, ShieldCheck, Sparkles, Wallet } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from './api'
import { Donut, HistoryChart } from './charts'
import { money, number, pct, prettyDate } from './i18n'
import { useFin } from './state'
import type { Portfolio, Review, Simulation } from './types'
import { Empty, ErrorNotice, Modal, Notice, PageTitle, Pill, RouteButton, SectionTitle, Stat } from './ui'

function initialDate(end: string | null | undefined) {
  if (!end) return ''
  const date = new Date(end + 'T00:00:00Z')
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() - 8)
  return date.toISOString().slice(0, 10)
}

export function Sandbox() {
  const { t, lang, profile, market, refresh } = useFin()
  const { risk, portfolio, simulations, membership } = profile!
  const [list, setList] = useState<Portfolio[]>([])
  const [selected, setSelected] = useState(simulations[0]?.id ?? '')
  const [run, setRun] = useState<Simulation | null>(null)
  const [review, setReview] = useState<Review | null>(null)
  const [create, setCreate] = useState(!simulations.length)
  const [source, setSource] = useState('historical')
  const [amount, setAmount] = useState(String(portfolio?.amount ?? 10000))
  const [period, setPeriod] = useState('6')
  const [custom, setCustom] = useState('9')
  const [date, setDate] = useState(() => initialDate(market?.end))
  const [chart, setChart] = useState<'value' | 'return' | 'drawdown'>('value')
  const [busy, setBusy] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [restartModal, setRestartModal] = useState(false)
  const [real, setReal] = useState(false)
  const [latest, setLatest] = useState<Portfolio | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [message, setMessage] = useState('')
  const selectedRun = run?.id === selected ? run : null
  const recommendations = list.filter(item => item.kind === 'recommended')
  const adjustments = list.filter(item => item.kind === 'adjusted')
  useEffect(() => { api<Portfolio[]>('/portfolio/list').then(setList).catch(setError) }, [])
  useEffect(() => { if (!date && market?.end) setDate(initialDate(market.end)) }, [date, market?.end])
  useEffect(() => {
    if (!selected) return
    const stop = new AbortController()
    api<Simulation>('/simulation/' + selected, { signal: stop.signal }).then(setRun).catch(e => { if (!stop.signal.aborted) setError(e) })
    return () => stop.abort()
  }, [selected])
  useEffect(() => {
    if (!playing || !selectedRun || selectedRun.complete || busy) return
    const stop = new AbortController()
    const timer = window.setTimeout(() => {
      api<Simulation>(`/simulation/${selectedRun.id}/advance`, {
        body: { step: 'week', revision: selectedRun.revision }, signal: stop.signal,
      }).then(next => { setRun(next); if (next.complete) { setPlaying(false); void refresh().catch(setError) } })
        .catch(e => { if (!stop.signal.aborted) { setError(e); setPlaying(false) } })
    }, 500)
    return () => { window.clearTimeout(timer); stop.abort() }
  }, [playing, selectedRun, busy, refresh])

  async function act(work: () => Promise<void>) {
    setPlaying(false); setBusy(true); setError(null); setMessage('')
    try { await work() }
    catch (error) { setError(error) }
    finally { setBusy(false) }
  }
  async function makeRun(e: FormEvent) {
    e.preventDefault()
    await act(async () => {
      const [mode, id] = source.split(':')
      const result = await api<Simulation>('/simulation/create', { body: { source: mode, portfolio_id: id ?? null, amount: Number(amount), months: Number(period === 'custom' ? custom : period), start: date } })
      setReview(null); setRun(result); setSelected(result.id); setCreate(false)
      await refresh()
    })
  }
  async function advance(step: string) {
    if (!selectedRun) return
    await act(async () => {
      const result = await api<Simulation>(`/simulation/${selectedRun.id}/advance`, { body: { step, revision: selectedRun.revision } })
      setRun(result)
      await refresh()
    })
  }
  async function restart() {
    if (!selectedRun) return
    await act(async () => {
      const result = await api<Simulation>(`/simulation/${selectedRun.id}/restart`, { method: 'POST' })
      setReview(null); setRun(result); setSelected(result.id); setRestartModal(false)
      await refresh()
    })
  }
  async function getReview() {
    if (!selectedRun) return
    await act(async () => {
      const result = await api<{ review: Review }>(`/simulation/${selectedRun.id}/review`, { method: 'POST' })
      setReview(result.review)
      if (!membership.trial_claimed) setMessage(t('Your 30-day Pro trial is active.', '已激活 30 天 Pro 会员体验。'))
      await refresh()
    })
  }
  async function updateRecommendation() {
    await act(async () => {
      const result = await api<{ portfolio: Portfolio }>('/portfolio/recommend', { method: 'POST' })
      setLatest(result.portfolio)
      setList([result.portfolio, ...list])
      await refresh()
    })
  }
  const latestRecommendation = latest ?? recommendations[0]
  return <>
    <PageTitle eyebrow={t('TRY BEFORE YOU INVEST', '先练习，再投资')} title={t('Investment Sandbox', '投资沙盒')} subtitle={t('Use virtual dollars to replay a past market period and see how a portfolio behaves.', '使用虚拟美元回放历史行情，观察投资组合的实际变化。')}
      action={risk && selectedRun && <button className="button primary" onClick={() => setCreate(!create)}>{create ? t('Close setup', '关闭设置') : t('New Replay', '创建回放')}<ArrowRight size={16} /></button>} />
    <ErrorNotice error={error} />
    {!risk ? <Empty icon={FlaskConical} title={t('Start with your risk profile', '先了解你的风险画像')} text={t('Complete the assessment to fit a portfolio using only data available before your replay begins.', '完成评估后，系统仅使用回放开始前可获得的数据构建投资组合。')} to="/advisor" action={t('Start Risk Assessment', '开始风险评估')} /> : <>
      {create && <section className="card padded">
        <SectionTitle title={t('Create a historical replay', '创建历史回放')} text={t(`Use historical closes. Your plan supports ${membership.simulation_limit} active replay(s).`, `使用历史收盘数据。你的方案支持 ${membership.simulation_limit} 个活跃回放。`)} />
        <form className="stack" onSubmit={makeRun}>
          <div className="form-grid">
            <label>{t('Portfolio source', '组合来源')}<select value={source} onChange={e => setSource(e.target.value)}>
              <option value="historical">{t('Historical AI recommendation', '历史 AI 建议')}</option>
              {!!recommendations.length && <option value={`original:${recommendations.at(-1)!.id}`}>{t('Original AI risk profile · refit historically', '原始 AI 风险画像 · 按历史重新拟合')}</option>}
              {recommendations.length > 1 && <option value={`latest:${recommendations[0].id}`}>{t('Latest AI risk profile · refit historically', '最新 AI 风险画像 · 按历史重新拟合')}</option>}
              {adjustments.map(item => <option key={item.id} value={`adjusted:${item.id}`}>{t('User-adjusted weights', '用户调整权重')} · {item.id.slice(-5)}</option>)}</select></label>
            <label>{t('Virtual investment (USD)', '虚拟投资金额（美元）')}<input type="number" min={1} max={1e9} step="any" required value={amount} onChange={e => setAmount(e.target.value)} /></label>
            <label>{t('Historical starting date', '历史起始日期')}<input type="date" required max={market?.end ?? undefined} value={date} onChange={e => setDate(e.target.value)} /></label>
            <label>{t('Observation period', '观察周期')}<select value={period} onChange={e => setPeriod(e.target.value)}>{[1,3,6,12].map(n => <option value={n} key={n}>{t(`${n} ${n === 1 ? 'month' : 'months'}`, `${n} 个月`)}</option>)}<option value="custom">{t('Custom period', '自定义周期')}</option></select></label>
            {period === 'custom' && <label>{t('Custom months', '自定义月数')}<input type="number" min={1} max={24} required value={custom} onChange={e => setCustom(e.target.value)} /></label>}
          </div>
          <Notice>{source.startsWith('adjusted:') ? t('Manual weights may reflect knowledge you gained after the replay date. The replay uses those fixed weights as an explicit what-if scenario.', '手动权重可能受回放日期之后信息的影响。本回放明确使用固定权重进行假设测试。')
            : t('FinPilot fits the allocation using data through the trading session before your requested start. The next eligible close establishes buy-and-hold positions.', 'FinPilot 用截至所选日期之前交易日的数据拟合组合，并使用随后首个有效交易日的收盘价建立买入持有仓位。')}</Notice>
          <div className="button-row"><button className="button primary" disabled={busy || !market?.end}>{busy ? t('Preparing replay…', '正在准备回放…') : t('Create Replay', '创建回放')}<ArrowRight size={16} /></button></div>
        </form>
      </section>}
      {!!simulations.length && <div className="inline-toolbar">
        <label>{t('Saved replays', '已保存的回放')}<select value={selected} onChange={e => { setPlaying(false); setReview(null); setMessage(''); setSelected(e.target.value) }}>{simulations.map(sim => <option key={sim.id} value={sim.id}>{sim.start} · {money(sim.amount)} · {sim.complete ? t('Complete', '已完成') : t('In progress', '进行中')} · {sim.id.slice(-5)}</option>)}</select></label>
        <Pill variant="green">{t('Historical replay', '历史回放')}</Pill>
      </div>}
      {selectedRun && <div className="stack">
        <div className="stat-grid four">
          <Stat icon={Wallet} label={t('Current portfolio value', '当前组合价值')} value={money(selectedRun.current.value)} detail={t(`Initial ${money(selectedRun.amount)}`, `初始金额 ${money(selectedRun.amount)}`)} />
          <Stat icon={ChartNoAxesCombined} label={t('Total return', '累计收益率')} value={pct(selectedRun.current.return, true, 2)} trend={selectedRun.current.return} detail={t(`${selectedRun.profit_loss > 0 ? '+' : ''}${money(selectedRun.profit_loss)} total P/L`, `累计盈亏 ${selectedRun.profit_loss > 0 ? '+' : ''}${money(selectedRun.profit_loss)}`)} />
          <Stat icon={ShieldCheck} label={t('Maximum drawdown', '最大回撤')} value={pct(selectedRun.max_drawdown)} detail={t('Largest observed decline', '观察期内最大高点至低点跌幅')} />
          <Stat icon={CalendarDays} label={t('Replay date', '当前回放日期')} value={prettyDate(selectedRun.current.date, lang, true)} detail={t(`${selectedRun.total_sessions - selectedRun.cursor} trading sessions remaining`, `剩余 ${selectedRun.total_sessions - selectedRun.cursor} 个交易日`)} />
        </div>
        <section className="card padded">
          <SectionTitle title={t('Replay performance', '回放表现')} text={t(`Executed ${selectedRun.start} · training cutoff ${selectedRun.portfolio.as_of} · zero modeled fees`, `建仓日 ${selectedRun.start} · 训练截止 ${selectedRun.portfolio.as_of} · 模拟费用为零`)}
            action={<Pill variant={selectedRun.complete ? 'green' : 'neutral'}>{selectedRun.complete ? t('Completed', '已完成') : t('In progress', '进行中')}</Pill>} />
          <div className="replay-bar"><progress aria-label={t('Replay progress', '回放进度')} value={selectedRun.cursor} max={selectedRun.total_sessions} /><span>{pct(selectedRun.cursor / selectedRun.total_sessions, false, 0)}</span></div>
          <div className="toolbar-wrap">
            <div className="button-row">
              <button className="button primary" disabled={busy || selectedRun.complete} onClick={() => setPlaying(!playing)}>{playing ? <Pause size={15} /> : <Play size={15} />}{playing ? t('Pause', '暂停') : t('Play', '播放')}</button>
              <button className="button secondary" disabled={playing || busy || selectedRun.complete} onClick={() => void advance('day')}>{t('Next Trading Day', '下个交易日')}</button>
              <button className="button secondary" disabled={playing || busy || selectedRun.complete} onClick={() => void advance('week')}>{t('Next Week', '下一周')}</button>
              <button className="button secondary" disabled={playing || busy || selectedRun.complete} onClick={() => void advance('month')}>{t('Next Month', '下个月')}</button>
              <button className="button quiet" disabled={busy} onClick={() => { setPlaying(false); setRestartModal(true) }}><RefreshCw size={15} />{t('Restart Simulation', '重启模拟')}</button>
            </div>
            <div className="segmented" aria-label={t('Chart type', '图表类型')}>{([['value', 'Value', '市值'], ['return', 'Return', '收益'], ['drawdown', 'Drawdown', '回撤']] as const).map(([id,en,zh]) => <button key={id} className={chart === id ? 'active' : ''} aria-pressed={chart === id} onClick={() => setChart(id)}>{t(en, zh)}</button>)}</div>
          </div>
          <HistoryChart data={selectedRun.history} kind={chart} />
          <p className="fine-print">{t('Portfolio and VOO use the same window and total-return close convention. Dividend-adjusted prices form an index for this replay. Fractional index units are educational holdings.', '组合与 VOO 使用同一时间区间和总收益收盘口径。回放以股息复权价格构建指数，小数指数份额仅用于投资教育。')}</p>
        </section>
        <section className="card padded">
          <SectionTitle title={t('Original Trial Portfolio', '原始模拟组合')} text={t('Saved allocation and virtual positions as of the current replay session', '原始配置及当前回放日的虚拟持仓')} />
          {selectedRun.portfolio.status === 'historical_user_weights' && <Notice variant="warning">{t('Manual-weight replay. Hindsight may affect the allocation you chose.', '手动权重回放。配置选择可能受到事后信息影响。')}</Notice>}
          <div className="allocation-layout">
            <Donut allocations={selectedRun.portfolio.allocations} compact />
            <div className="table-wrap"><table><thead><tr><th>{t('Holding', '持仓')}</th><th>{t('Index units', '指数份额')}</th><th>{t('Current value', '当前价值')}</th><th>{t('Profit / loss', '盈亏')}</th></tr></thead>
              <tbody>{selectedRun.holdings.map(item => <tr key={item.ticker}><td><b>{item.ticker}</b></td><td>{number(item.units, 4)}</td><td>{money(item.value)}</td><td className={item.pnl < 0 ? 'negative' : 'positive'}>{item.pnl > 0 ? '+' : ''}{money(item.pnl)}</td></tr>)}</tbody></table></div>
          </div>
        </section>
        {selectedRun.complete && <section className="card padded">
          <SectionTitle title={t('AI Investment Review', 'AI 投资复盘')} text={t('Reflect on the outcome and compare it with the VOO benchmark.', '回顾本次表现，并对照 VOO 基准。')} action={<Pill>{t('Rule-based review', '规则复盘')}</Pill>} />
          {!review && <div className="button-row"><button className="button primary" onClick={() => void getReview()} disabled={busy}>{t('Generate Investment Review', '生成投资复盘')}<Sparkles size={16} /></button></div>}
          {message && <Notice variant="success">{message}</Notice>}
          {review && <ReviewPanel review={review} />}
        </section>}
        <section className="card padded">
          <SectionTitle title={t('Original trial & latest recommendation', '原始模拟与最新建议')} text={t('Review historical observations and today’s model estimates in their own context.', '分别查看已观察历史表现及最新模型估计。')} />
          <div className="split-grid">
            <div className="inset"><small>{t('ORIGINAL TRIAL · OBSERVED', '原始模拟 · 已观察')}</small><h3>{pct(selectedRun.current.return, true, 2)} {t('total return', '累计收益')}</h3><p>{selectedRun.start} – {selectedRun.current.date}</p><p>{selectedRun.portfolio.allocations.map(a => `${a.ticker} ${pct(a.weight)}`).join(' · ')}</p></div>
            <div className="inset"><small>{t('LATEST AI · ESTIMATED', '最新 AI 建议 · 模型估计')}</small><h3>{latestRecommendation ? `${pct(latestRecommendation.expected_return, true)} ${t('estimated annual return', '预期年化收益')}` : t('Generate a recommendation', '生成投资建议')}</h3><p>{latestRecommendation?.as_of ?? '—'}</p><p>{latestRecommendation?.allocations.map(a => `${a.ticker} ${pct(a.weight)}`).join(' · ')}</p></div>
          </div>
          <div className="button-row">
            <button className="button secondary" onClick={() => void updateRecommendation()} disabled={busy}><RefreshCw size={15} />{t('Get Updated AI Recommendation', '获取最新 AI 建议')}</button>
            <button className="button secondary" onClick={() => { setPlaying(false); setReal(true) }}>{t('Explore Real Investment', '了解真实投资')}<ChevronRight size={17} /></button>
            <button className="button quiet" onClick={() => { setCreate(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>{t('Continue Virtual Investing', '继续虚拟投资')}</button>
            <Link className="button quiet" to={`/assistant?simulation=${selectedRun.id}`}><Sparkles size={15} />{t('Ask AI About This Replay', '询问 AI 关于此回放')}</Link>
          </div>
        </section>
      </div>}
      {membership.tier === 'Pro' && simulations.length > 1 && <section className="card padded">
        <SectionTitle title={t('Compare saved replays', '比较已保存的回放')} text={t('Each return covers the dates shown on its row.', '每项收益均对应所在行的观察日期。')} />
        <div className="table-wrap"><table><thead><tr><th>{t('Window', '区间')}</th><th>{t('Starting value', '初始价值')}</th><th>{t('Current value', '当前价值')}</th><th>{t('Total return', '累计收益')}</th><th>{t('VOO return', 'VOO 收益')}</th></tr></thead>
          <tbody>{simulations.map(sim => <tr key={sim.id}><td>{sim.start} – {sim.current.date}</td><td>{money(sim.amount)}</td><td>{money(sim.current.value)}</td><td>{pct(sim.current.return, true, 2)}</td><td>{pct(sim.current.benchmark_return, true, 2)}</td></tr>)}</tbody></table></div>
      </section>}
    </>}
    {restartModal && <Modal title={t('Restart this simulation?', '重新开始本次模拟？')} onClose={() => { if (!busy) setRestartModal(false) }}>
      <p>{selectedRun?.complete ? t('A new run will start from the same allocation. You can still open the completed replay.', '新回放将从相同配置开始。已完成的回放仍可查看。') : t('The cursor will return to the first trading session.', '游标将返回首个交易日。')}</p>
      <div className="button-row"><button className="button secondary" disabled={busy} onClick={() => setRestartModal(false)}>{t('Cancel', '取消')}</button><button className="button primary" disabled={busy} onClick={() => void restart()}>{t('Confirm Restart', '确认重启')}</button></div>
    </Modal>}
    {real && <InvestmentPreview onClose={() => setReal(false)} onPortfolio={setLatest} />}
  </>
}

function ReviewPanel({ review }: { review: Review }) {
  const { t } = useFin()
  return <div className="stack">
    <div className="mini-stats risk-stats">
      <div><small>{t('Observed total return', '观察期累计收益')}</small><strong>{pct(review.return, true, 2)}</strong></div>
      <div><small>{t('VOO total return', 'VOO 累计收益')}</small><strong>{pct(review.benchmark_return, true, 2)}</strong></div>
      <div><small>{t('Max drawdown', '最大回撤')}</small><strong>{pct(review.max_drawdown)}</strong></div>
      <div><small>{t('Observed annualized volatility', '观察期年化波动率')}</small><strong>{pct(review.volatility)}</strong></div>
      <div><small>{t('Observed Sharpe', '观察期夏普比率')}</small><strong>{number(review.sharpe)}</strong></div>
      <div><small>{t('Annualized geometric return', '几何年化收益率')}</small><strong>{pct(review.annualized_return, true)}</strong></div>
    </div>
    <p>{t(`From ${review.start} to ${review.end}, the replay’s difference versus VOO was ${pct(review.difference, true, 2)}. ${review.best.ticker} had the highest individual return (${pct(review.best.return, true, 2)}), and ${review.worst.ticker} had the lowest (${pct(review.worst.return, true, 2)}).`, `从 ${review.start} 到 ${review.end}，模拟组合与 VOO 收益相差 ${pct(review.difference, true, 2)}。${review.best.ticker} 收益最高（${pct(review.best.return, true, 2)}），${review.worst.ticker} 收益最低（${pct(review.worst.return, true, 2)}）。`)}</p>
    <p className="muted">{t(`This replay held ${review.held_assets} positions. Its initial weight concentration (HHI) was ${number(review.hhi, 3)}. Comparing each holding’s dollar contribution shows how the mix shaped the total gain or loss.`, `回放持有 ${review.held_assets} 项资产，初始权重集中度（HHI）为 ${number(review.hhi, 3)}。对比各资产的美元盈亏贡献，可以了解配置如何影响总盈亏。`)}</p>
    <Notice variant={review.tolerance_exceeded ? 'warning' : 'neutral'}>{review.loss_tolerance === null ? t('Compare the observed drawdown with how you felt during the replay.', '可以将观察到的回撤与回放期间的实际感受进行比较。')
      : review.tolerance_exceeded ? t('The observed drawdown exceeded your stated loss tolerance. Review which positions contributed and whether your horizon gives you time to recover.', '观察到的回撤超过声明的亏损容忍度，可复核各资产贡献与投资期限是否留足恢复时间。')
      : t('The observed drawdown stayed within your stated tolerance in this window. Try a different market period to see how the portfolio behaves under other conditions.', '本观察期内的最大回撤在声明的容忍范围内。可换一个市场时期观察其他环境下的表现。')}</Notice>
    <div className="table-wrap"><table><thead><tr><th>{t('Holding', '持仓')}</th><th>{t('Holding return', '持仓收益率')}</th><th>{t('Dollar contribution', '美元盈亏贡献')}</th></tr></thead>
      <tbody>{review.contributors.map(row => <tr key={row.ticker}><td>{row.ticker}</td><td>{pct(row.return, true, 2)}</td><td>{row.pnl > 0 ? '+' : ''}{money(row.pnl)}</td></tr>)}</tbody></table></div>
    <p className="fine-print">{t('Volatility and Sharpe require at least 63 sessions. Annualized geometric return requires 252 sessions. A single replay can illustrate diversification but cannot establish long-run skill.', '波动率及夏普比率至少需要 63 个交易日，几何年化收益率至少需要 252 个交易日。单次回放可以说明分散化，但无法判断长期投资能力。')}</p>
  </div>
}

function InvestmentPreview({ onClose, onPortfolio }: { onClose: () => void; onPortfolio: (portfolio: Portfolio) => void }) {
  const { t, lang, profile, refresh } = useFin()
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [updated, setUpdated] = useState<Portfolio | null>(null)
  const [error, setError] = useState<unknown>(null)
  async function next() {
    if (step === 0) {
      setBusy(true)
      try {
        const result = await api<{ portfolio: Portfolio }>('/portfolio/recommend', { method: 'POST' })
        setUpdated(result.portfolio); onPortfolio(result.portfolio); await refresh()
      } catch (error) { setError(error); return }
      finally { setBusy(false) }
    }
    setStep(step + 1)
  }
  return <Modal title={t('Explore Real Investment', '了解真实投资')} onClose={() => { if (!busy) onClose() }}>
    <div className="stack">
      <Pill variant="gold">{t('Interactive prototype', '交互原型')}</Pill>
      {step === 0 && <><h3>{t('Review your risk profile and goal', '查看风险画像与投资目标')}</h3>
        <p>C{profile?.risk?.level} · {profile?.risk?.name[lang]} · {money(profile?.investment?.amount)}</p>
        <Link className="text-button" to="/advisor">{t('Revisit your investment goal', '重新查看投资目标')}</Link>
      </>}
      {step === 1 && <><h3>{t('Review the updated allocation and risks', '查看最新资产配置与风险')}</h3><p>{updated?.allocations.map(a => `${a.ticker} ${pct(a.weight)}`).join(' · ')}</p>
        <Notice variant="warning">{t('Markets can decline. Costs, taxes and execution prices can change the result of a live transaction.', '市场可能下跌。费用、税务及成交价格均会影响真实投资结果。')}</Notice>
        <label className="checkbox"><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} />{t('I reviewed the investment risks.', '我已阅读投资风险。')}</label>
      </>}
      {step === 2 && <><h3>{t('Hypothetical licensed brokerage', '假设的持牌券商对接')}</h3><p>{t('A future brokerage partner would handle identity checks, custody and order execution. Commercial release requires a licensed partner and regulatory review.', '未来将由合作券商负责身份验证、资金托管及订单执行。商业化需要持牌机构合作与监管评估。')}</p></>}
      {step === 3 && <Notice variant="success">{t('You’ve reached the end of the prototype. This prototype does not execute real securities transactions.', '已完成原型流程。此原型不会执行真实证券交易。')}</Notice>}
      <ErrorNotice error={error} />
      <div className="button-row">{step < 3 ? <button className="button primary" onClick={() => void next()} disabled={busy || (step === 1 && !accepted)}>
        {step === 0 ? t('Generate Updated Portfolio', '生成最新组合') : step === 1 ? t('View Brokerage Preview', '查看券商对接预览') : t('Finish Preview', '完成预览')}<ArrowRight size={16} /></button> : <button className="button primary" onClick={onClose}>{t('Back to Sandbox', '返回投资沙盒')}</button>}</div>
    </div>
  </Modal>
}
