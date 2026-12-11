import { ChartNoAxesCombined, Layers3, Shield, TrendingUp, Waves } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { api } from './api'
import { Donut, palette } from './charts'
import { categories, goalLabels, money, number, pct, prettyDate } from './i18n'
import { useFin } from './state'
import type { Goal, Investment, Portfolio } from './types'
import { ErrorNotice, Notice, Pill, SectionTitle, Stat } from './ui'

export function PortfolioStats({ portfolio }: { portfolio: Portfolio }) {
  const { t } = useFin()
  return <div className="stat-grid four">
    <Stat label={t('Estimated annual return', '预期年化收益')} value={pct(portfolio.expected_return, true)} detail={t('Arithmetic model estimate', '算术模型估计')} icon={TrendingUp} />
    <Stat label={t('Annualized volatility', '年化波动率')} value={pct(portfolio.volatility)} detail={t('Typical modeled price variability', '模型估计的收益波动幅度')} icon={Waves} />
    <Stat label={t('Historical Sharpe ratio', '历史夏普比率')} value={number(portfolio.sharpe)} detail={t('Risk-adjusted return · 0% cash rate', '风险调整后收益 · 现金收益率 0%')} icon={ChartNoAxesCombined} />
    <Stat label={t('Historical max drawdown', '历史最大回撤')} value={pct(portfolio.max_drawdown)} detail={t('Largest peak-to-trough decline', '从高点至低点的最大跌幅')} icon={Shield} />
  </div>
}

export function AllocationPanel({ portfolio }: { portfolio: Portfolio }) {
  const { t, lang } = useFin()
  return <section className="card padded">
    <SectionTitle title={t('Portfolio allocation', '投资组合配置')} text={t(`${money(portfolio.amount)} total allocation · Data through ${prettyDate(portfolio.as_of, lang)}`, `总配置 ${money(portfolio.amount)} · 行情截止 ${prettyDate(portfolio.as_of, lang)}`)} action={<Pill variant={portfolio.kind === 'adjusted' ? 'gold' : 'green'}><Layers3 size={13} />{portfolio.kind === 'adjusted' ? t('Manual allocation', '手动配置') : t('ETF & cash', 'ETF 与现金')}</Pill>} />
    <div className="allocation-layout">
      <Donut allocations={portfolio.allocations} />
      <div className="table-wrap"><table>
        <thead><tr><th>{t('Asset', '资产')}</th><th>{t('Allocation', '权重')}</th><th>{t('Amount', '金额')}</th></tr></thead>
        <tbody>{portfolio.allocations.map((asset, i) => <tr key={asset.ticker}>
          <td><div className="ticker-cell"><i style={{ background: palette[i % palette.length] }} /><div><b>{asset.ticker}</b><small>{lang === 'en' ? asset.name : asset.description.zh}</small><small>{t(...categories[asset.category])}</small></div></div></td>
          <td>{pct(asset.weight)}</td><td>{money(asset.amount)}</td>
        </tr>)}</tbody>
      </table></div>
    </div>
    {portfolio.fallback && <Notice variant="warning">{t('The optimizer used a validated policy benchmark because a feasible converged result was unavailable.', '优化未返回已收敛的可行解，因此使用了经过验证的策略基准。')}</Notice>}
    {!!portfolio.excluded.length && <p className="fine-print">{t('Excluded for insufficient available history', '因历史数据不足而排除')} · {portfolio.excluded.join(', ')}</p>}
  </section>
}

export function PortfolioExplanation({ portfolio }: { portfolio: Portfolio }) {
  const { t, lang } = useFin()
  const diag = portfolio.diagnostics
  const modeled = portfolio.kind !== 'adjusted'
  const leading = portfolio.allocations[0]
  return <section className="card padded">
    <SectionTitle title={t('Why this portfolio?', '为什么采用这个组合？')} text={t('Rule-based explanation using the calculated allocation', '根据实际计算配置生成的规则解释')} />
    <p>{modeled
      ? t(`The optimization used a C${portfolio.risk.level} profile and allocated ${pct(diag.equity)} to equity-like assets and ${pct(diag.bonds)} to bonds. The largest holding is ${leading.ticker} at ${pct(leading.weight)}.`, `优化以 C${portfolio.risk.level} 风险画像为依据，股票型资产占 ${pct(diag.equity)}，债券占 ${pct(diag.bonds)}；最大持仓为 ${leading.ticker}（${pct(leading.weight)}）。`)
      : t(`Your manual allocation puts ${pct(diag.equity)} in equity-like assets, with ${leading.ticker} representing ${pct(leading.weight)} of the portfolio.`, `手动配置中，股票型资产占 ${pct(diag.equity)}；最大持仓 ${leading.ticker} 占 ${pct(leading.weight)}。`)}</p>
    <ul className="plain-list">{portfolio.allocations.slice(0, 4).map(a => <li key={a.ticker}><b>{a.ticker}</b> · {a.description[lang]}</li>)}</ul>
    <p className="muted">{t('Market declines, changing interest rates and shifts in correlations can still reduce the portfolio’s value. ETFs without enough usable data are excluded from the optimizer.', '市场下跌、利率变化及相关性变化仍可能导致组合价值下降。历史数据不足的 ETF 不参与优化。')}</p>
    <details className="data-details">
      <summary>{t('Why FinPilot uses ETFs and cash', '为什么 FinPilot 使用 ETF 与现金')}</summary>
      <ul className="plain-list">
        <li>{t('Individual stocks require company research and carry company-specific concentration risk.', '个股需要研究具体公司，并具有公司特有的集中度风险。')}</li>
        <li>{t('Cryptocurrency adds high volatility, valuation uncertainty, custody and regulatory risks.', '加密资产具有较高波动率，也存在估值、托管和监管方面的不确定性。')}</li>
        <li>{t('Options and futures bring complex payoffs, leverage, expiration and possible margin calls. These products fall outside this beginner-focused platform’s scope.', '期权与期货涉及复杂收益结构、杠杆、到期和可能的追加保证金要求，超出当前新手平台的产品范围。')}</li>
      </ul>
    </details>
    <p className="fine-print">{t('Estimation window', '估计区间')} · {portfolio.data_start} – {portfolio.data_end} · {portfolio.observations} {t('daily observations', '日收益样本')}</p>
  </section>
}

const reasonText: Record<string, [string, string]> = {
  above_model: ['The required return is above the portfolio’s modeled growth rate.', '所需收益率高于组合的模型增长率。'],
  short_tight: ['A short investment horizon and limited loss tolerance reduce room for recovery.', '投资期限较短且亏损承受能力有限，留给市场恢复的时间较少。'],
  low_probability: ['A minority of the simulated paths reached this target.', '仅有少数模拟路径达成该目标。'],
  loss_conflict: ['Historical drawdown exceeded your stated loss tolerance.', '历史最大回撤超过你声明的亏损容忍度。'],
  extreme: ['The implied annualized return exceeds the model’s numeric reporting range.', '隐含年化收益率超出模型可展示范围。'],
}

export function GoalPanel({ goal, investment, onUpdate }: { goal: Goal | null; investment: Investment; onUpdate: (goal: Goal) => void }) {
  const { t, refresh } = useFin()
  const [targetType, setTargetType] = useState(investment.target_return != null ? 'return' : investment.target_amount != null ? 'amount' : 'none')
  const [targetValue, setTargetValue] = useState(String(investment.target_amount ?? investment.target_return ?? ''))
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  async function recalc(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError(null)
    try {
      const result = await api<Goal>('/goals/check', { body: {
        target_amount: targetType === 'amount' ? Number(targetValue) : null,
        target_return: targetType === 'return' ? Number(targetValue) : null,
      } })
      onUpdate(result)
      await refresh()
    } catch (error) { setError(error) }
    finally { setBusy(false) }
  }
  return <section className="card padded goal-panel">
    <SectionTitle title={t('AI Investment Goal Check', 'AI 投资目标检查')} text={t('A model check against your horizon and loss tolerance', '根据投资期限及亏损容忍度进行模型检查')}
      action={goal && <Pill variant={goal.status === 'reasonable' ? 'green' : goal.status === 'inconsistent' ? 'red' : goal.status === 'ambitious' ? 'gold' : 'neutral'}>{t(...goalLabels[goal.status])}</Pill>} />
    {goal && goal.status !== 'none' ? <>
      <div className="mini-stats"><div><small>{t('Target amount', '目标金额')}</small><strong>{money(goal.target)}</strong></div><div><small>{t('Required annual return', '所需年化收益')}</small><strong>{pct(goal.required_return, true)}</strong></div><div><small>{t('Modeled goal probability', '模型达标概率')}</small><strong>{pct(goal.probability)}</strong></div></div>
      {!!goal.reasons.length && <ul className="plain-list">{goal.reasons.map(reason => <li key={reason}>{t(...reasonText[reason])}</li>)}</ul>}
      {goal.status !== 'reasonable' && <Notice>{t('Try a lower target or revisit the investment horizon. Your recommendation stays within your assessed risk policy.', '可以尝试降低目标或调整投资期限。投资建议仍遵守已评估的风险策略。')}</Notice>}
    </> : <p className="muted">{t('Add an optional target to estimate the return required and the chance of reaching it.', '填写可选的投资目标，估计所需收益率和目标达成概率。')}</p>}
    <form className="inline-form" onSubmit={recalc}>
      <label>{t('Target type', '目标类型')}<select value={targetType} onChange={e => { setTargetType(e.target.value); setTargetValue('') }}><option value="none">{t('No target', '无目标')}</option><option value="amount">{t('Target amount (USD)', '目标金额（美元）')}</option><option value="return">{t('Target cumulative return (%)', '目标累计收益率（%）')}</option></select></label>
      {targetType !== 'none' && <label>{targetType === 'amount' ? t('Target amount (USD)', '目标金额（美元）') : t('Target cumulative return (%)', '目标累计收益率（%）')}<input aria-label={targetType === 'amount' ? t('Target amount', '目标金额') : t('Target cumulative return', '目标累计收益率')} type="number" step="any" min={targetType === 'amount' ? .01 : -99.99} value={targetValue} onChange={e => setTargetValue(e.target.value)} required /></label>}
      <button className="button secondary" type="submit" disabled={busy}>{t('Recheck Goal', '重新检查目标')}</button>
    </form>
    <ErrorNotice error={error} />
  </section>
}
