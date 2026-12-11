import { ArrowRight, BadgeCheck, FlaskConical, Scale, ShieldCheck, TrendingUp } from 'lucide-react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { BacktestChart, Donut } from './charts'
import { money, number, pct } from './i18n'
import { useFin } from './state'
import type { Allocation, Backtest } from './types'
import { Empty, ErrorNotice, Notice, PageTitle, Pill, SectionTitle, Stat } from './ui'

function defaultStart(end: string | null | undefined) {
  if (!end) return '2018-01-01'
  const date = new Date(end + 'T00:00:00Z')
  date.setUTCFullYear(date.getUTCFullYear() - 8)
  return date.toISOString().slice(0, 10)
}

export function Validation() {
  const { t, profile, market } = useFin()
  const [level, setLevel] = useState(String(profile?.risk?.level ?? 3))
  const [start, setStart] = useState(() => defaultStart(market?.end))
  const [end, setEnd] = useState(market?.end ?? '')
  const [train, setTrain] = useState('3')
  const [rebalance, setRebalance] = useState('6')
  const [cost, setCost] = useState('10')
  const [result, setResult] = useState<Backtest | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const started = useRef(false)

  useEffect(() => {
    if (!market?.end) return
    if (!end) setEnd(market.end)
    if (!started.current) {
      started.current = true
      void execute(defaultStart(market.end))
    }
  }, [market?.end])

  async function execute(startValue = start) {
    setBusy(true); setError(null)
    try {
      const body = {
        risk_level: Number(level),
        start: startValue || null,
        end: end || null,
        train_years: Number(train),
        rebalance_months: Number(rebalance),
        cost_bps: Number(cost),
      }
      setResult(await api<Backtest>('/backtest/run', { body }))
    } catch (error) { setError(error) }
    finally { setBusy(false) }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void execute()
  }

  const allocations: Allocation[] = result ? Object.entries(result.latest.weights)
    .sort((a, b) => b[1] - a[1])
    .map(([ticker, weight]) => ({
      ticker, name: ticker, category: '', description: { en: '', zh: '' },
      weight, amount: result.initial * weight,
    })) : []
  const s = result?.metrics.strategy
  const latestHoldings = result?.rebalances.slice(-8).reverse() ?? []

  return <>
    <PageTitle eyebrow={t('PROVE THE STRATEGY', '验证策略有效性')} title={t('Out-of-Sample Validation', '样本外策略验证')} />
    <ErrorNotice error={error} />
    {!market?.end ? <Empty icon={FlaskConical} title={t('Market cache is not ready', '行情缓存尚未就绪')} text={t('Start the local service so FinPilot can load its ETF history.', '请启动本地服务，让 FinPilot 加载 ETF 历史数据。')} /> : <>
      <section className="card padded">
        <SectionTitle title={t('Set the walk-forward test', '设置滚动回测')}
          text={t('The first rebalance fits only on sessions before the test start. Later rebalances use only data available at that date.', '首次调仓仅使用测试开始日之前的交易日；后续调仓也只使用当日之前可获取的数据。')} />
        <form className="stack" onSubmit={submit}>
          <div className="form-grid">
            <label>{t('Risk band', '风险等级')}<select value={level} onChange={e => setLevel(e.target.value)}>
              {[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>C{value}</option>)}
            </select></label>
            <label>{t('Test start', '测试开始日')}<input type="date" required value={start} min="2015-01-01" max={market.end} onChange={e => setStart(e.target.value)} /></label>
            <label>{t('Test end', '测试结束日')}<input type="date" value={end} min="2015-01-01" max={market.end} onChange={e => setEnd(e.target.value)} /></label>
            <label>{t('Training window', '训练窗口')}<select value={train} onChange={e => setTrain(e.target.value)}>
              {[2, 3, 5].map(value => <option key={value} value={value}>{t(value + ' years', value + ' 年')}</option>)}
            </select></label>
            <label>{t('Rebalance every', '调仓频率')}<select value={rebalance} onChange={e => setRebalance(e.target.value)}>
              {[3, 6, 12].map(value => <option key={value} value={value}>{t(value + ' months', value + ' 个月')}</option>)}
            </select></label>
            <label>{t('Trading cost (bps)', '交易成本（基点）')}<input type="number" min={0} max={200} step={1} value={cost} onChange={e => setCost(e.target.value)} /></label>
          </div>
          <Notice>{t('This is a walk-forward test, not a fitted historical chart. Weights are frozen at each rebalance and then applied forward. The VOO and 60/40 benchmarks use the same dates and cost assumption.', '这是滚动样本外检验，而不是对历史数据做拟合展示。每次调仓后权重冻结并向前应用。VOO 与 60/40 基准使用相同日期和交易成本假设。')}</Notice>
          <div className="button-row"><button className="button primary" type="submit" disabled={busy || !market.end}>
            {busy ? t('Running walk-forward test…', '正在运行滚动回测…') : t('Run Validation', '运行验证')}<ArrowRight size={16} />
          </button></div>
        </form>
      </section>

      {result && s && <>
        <div className="stat-grid four">
          <Stat icon={TrendingUp} label={t('Annualized return', '年化收益率')} value={pct(s.annualized_return, true, 2)} trend={s.annualized_return} detail={t(result.coverage.rebalances + ' rebalances · ' + result.coverage.assets + ' holdings at the last fit', result.coverage.rebalances + ' 次调仓 · 最近一次拟合持有 ' + result.coverage.assets + ' 项资产')} />
          <Stat icon={ShieldCheck} label={t('Maximum drawdown', '最大回撤')} value={pct(s.max_drawdown)} detail={t('Peak-to-trough in the test window', '测试窗口内的峰谷跌幅')} />
          <Stat icon={Scale} label={t('Sharpe ratio', '夏普比率')} value={number(s.sharpe)} detail={t('Zero risk-free rate, daily returns', '无风险利率设为零，按日收益计算')} />
          <Stat icon={BadgeCheck} label={t('Annualized excess vs VOO', '相对 VOO 的年化超额')} value={pct(s.excess_vs_voo, true, 2)} trend={s.excess_vs_voo} detail={t('Risk-controlled strategy vs 100% US equity', '风险受控策略对比 100% 美股')} />
        </div>

        <section className="card padded">
          <SectionTitle title={t('Growth of the test portfolio', '测试组合净值增长')}
            text={t(result.start + ' to ' + result.end + ' · $' + result.initial.toLocaleString() + ' initial · ' + pct(s.total_return, true, 2) + ' total return', result.start + ' 至 ' + result.end + ' · 初始 $' + result.initial.toLocaleString() + ' · 累计收益 ' + pct(s.total_return, true, 2))}
            action={<Pill variant={s.excess_vs_voo >= 0 ? 'green' : 'gold'}>{t('Out-of-sample', '样本外')}</Pill>} />
          <BacktestChart data={result.curve} />
          <div className="mini-stats risk-stats">
            <div><small>{t('Strategy total return', '策略累计收益')}</small><strong>{pct(s.total_return, true, 2)}</strong></div>
            <div><small>{t('VOO total return', 'VOO 累计收益')}</small><strong>{pct(result.metrics.voo.total_return, true, 2)}</strong></div>
            <div><small>{t('60/40 total return', '60/40 累计收益')}</small><strong>{pct(result.metrics.balanced.total_return, true, 2)}</strong></div>
            <div><small>{t('Strategy volatility', '策略波动率')}</small><strong>{pct(s.volatility)}</strong></div>
            <div><small>{t('Strategy max drawdown', '策略最大回撤')}</small><strong>{pct(s.max_drawdown)}</strong></div>
            <div><small>{t('Final value', '期末价值')}</small><strong>{money(result.initial * s.wealth_multiple)}</strong></div>
          </div>
        </section>

        <div className="split-grid">
          <section className="card padded">
            <SectionTitle title={t('Latest validated allocation', '最近一次验证配置')} text={t('Fitted on ' + result.latest.cutoff + ', applied from ' + result.latest.date + '.', '使用 ' + result.latest.cutoff + ' 之前的数据拟合，自 ' + result.latest.date + ' 起应用。')} />
            <Donut allocations={allocations} compact />
          </section>
          <section className="card padded">
            <SectionTitle title={t('Risk and return comparison', '风险收益对比')} text={t('All figures are calculated on the same out-of-sample window.', '所有指标均在同一个样本外窗口计算。')} />
            <div className="table-wrap"><table><thead><tr><th>{t('Metric', '指标')}</th><th>{t('Strategy', '策略')}</th><th>VOO</th><th>60/40</th></tr></thead>
              <tbody>
                <tr><td>{t('Annualized return', '年化收益')}</td><td>{pct(s.annualized_return, true, 2)}</td><td>{pct(result.metrics.voo.annualized_return, true, 2)}</td><td>{pct(result.metrics.balanced.annualized_return, true, 2)}</td></tr>
                <tr><td>{t('Volatility', '波动率')}</td><td>{pct(s.volatility)}</td><td>{pct(result.metrics.voo.volatility)}</td><td>{pct(result.metrics.balanced.volatility)}</td></tr>
                <tr><td>{t('Sharpe', '夏普')}</td><td>{number(s.sharpe)}</td><td>{number(result.metrics.voo.sharpe)}</td><td>{number(result.metrics.balanced.sharpe)}</td></tr>
                <tr><td>{t('Max drawdown', '最大回撤')}</td><td>{pct(s.max_drawdown)}</td><td>{pct(result.metrics.voo.max_drawdown)}</td><td>{pct(result.metrics.balanced.max_drawdown)}</td></tr>
                <tr><td>{t('Wealth multiple', '财富倍数')}</td><td>{number(s.wealth_multiple, 2)}x</td><td>{number(result.metrics.voo.wealth_multiple, 2)}x</td><td>{number(result.metrics.balanced.wealth_multiple, 2)}x</td></tr>
              </tbody></table></div>
          </section>
        </div>

        <section className="card padded">
          <SectionTitle title={t('Calendar-year returns', '分年度收益')} text={t('The first and last years are partial test windows.', '首尾年份为不完整的测试窗口。')} />
          <div className="table-wrap"><table><thead><tr><th>{t('Year', '年份')}</th><th>{t('Strategy', '策略')}</th><th>VOO</th><th>60/40</th></tr></thead>
            <tbody>{result.yearly.map(row => <tr key={row.year}><td><b>{row.year}</b></td>
              <td className={row.strategy != null && row.strategy < 0 ? 'negative' : 'positive'}>{pct(row.strategy, true, 2)}</td>
              <td className={row.voo != null && row.voo < 0 ? 'negative' : 'positive'}>{pct(row.voo, true, 2)}</td>
              <td className={row.balanced != null && row.balanced < 0 ? 'negative' : 'positive'}>{pct(row.balanced, true, 2)}</td></tr>)}</tbody></table></div>
        </section>

        <section className="card padded">
          <SectionTitle title={t('Rebalance history', '调仓历史')} text={t('Turnover is charged at the stated cost before positions are reset.', '调仓前按设定成本扣除换手费用，再重置持仓。')} />
          <div className="table-wrap"><table><thead><tr><th>{t('Rebalance', '调仓日')}</th><th>{t('Training cutoff', '训练截止')}</th><th>{t('Turnover', '换手率')}</th><th>{t('Top weights', '主要权重')}</th><th>{t('Assets', '资产数')}</th></tr></thead>
            <tbody>{latestHoldings.map(row => <tr key={row.date}><td>{row.date}</td><td>{row.cutoff}</td><td>{pct(row.turnover, false, 1)}</td>
              <td>{row.top.map(item => item.ticker + ' ' + pct(item.weight)).join(' · ')}</td><td>{row.holdings}</td></tr>)}</tbody></table></div>
          {result.coverage.missing_return_days > 0 && <p className="fine-print">{t(result.coverage.missing_return_days + ' missing asset-day returns were treated as zero. Review the data coverage before presenting this run.', result.coverage.missing_return_days + ' 个资产-交易日缺少收益，已按零收益处理。展示前请检查数据覆盖。')}</p>}
          <p className="fine-print">{t('The training window, rebalance frequency and cost are explicit. Changing them changes the result; that sensitivity is part of the evidence, not a bug.', '训练窗口、调仓频率与成本均为显式参数。改变参数会改变结果，这种敏感性本身就是证据的一部分。')}</p>
        </section>

        <Notice variant="neutral">{t('Method: fitted on ' + result.training_years + ' years of daily total-return data, rebalanced every ' + result.rebalance_months + ' months, ' + result.cost_bps + ' bps one-way turnover cost. The model never sees prices after each rebalance date.', '方法：使用 ' + result.training_years + ' 年日度总收益数据拟合，每 ' + result.rebalance_months + ' 个月调仓，单边换手成本 ' + result.cost_bps + ' 个基点。模型不会看到每次调仓日之后的价格。')}</Notice>
      </>}
    </>}
  </>
}
