import { useEffect, useState } from 'react'
import { ChartNoAxesCombined, Plus, RotateCcw, Sparkles, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from './api'
import { FanChart } from './charts'
import { categories, compatibility, money, number, pct } from './i18n'
import { AllocationPanel, PortfolioExplanation, PortfolioStats } from './portfolio-ui'
import { useFin } from './state'
import type { Asset, Portfolio, Projection } from './types'
import { Empty, ErrorNotice, Notice, PageTitle, Pill, RouteButton, SectionTitle } from './ui'

const percentageWeights = (portfolio: Portfolio) => Object.fromEntries(
  Object.entries(portfolio.weights).map(([symbol, weight]) => [symbol, Number((weight * 100).toFixed(7))]),
)

export function Analysis() {
  const { t, lang, profile, refresh } = useFin()
  const [params, setParams] = useSearchParams()
  const [list, setList] = useState<Portfolio[]>([])
  const [assets, setAssets] = useState<Asset[]>([])
  const [edit, setEdit] = useState(params.get('edit') === '1')
  const [error, setError] = useState<unknown>(null)
  const [pending, setPending] = useState(false)
  const chosen = list.find(item => item.id === params.get('portfolio')) ?? profile!.portfolio
  const chosenId = chosen?.id
  const [draft, setDraft] = useState<Record<string, number>>(() => chosen ? percentageWeights(chosen) : {})
  const [add, setAdd] = useState('')
  const available = assets.filter(asset => asset.available)
  const assetChoices = Object.entries(categories).flatMap(([category, label]) => {
    const options = available.filter(asset => asset.category === category && !(asset.ticker in draft))
    return options.length ? [{ category, label, options }] : []
  })
  const sum = Object.values(draft).reduce((a,b) => a + b, 0)
  const clean = Math.abs(sum - 100) < .00005
  function load() { return api<Portfolio[]>('/portfolio/list').then(setList) }
  useEffect(() => { void load().catch(setError); api<Asset[]>('/market/assets').then(setAssets).catch(setError) }, [])
  useEffect(() => { if (chosen) setDraft(percentageWeights(chosen)) }, [chosenId])
  async function save() {
    if (!chosen) return
    setError(null); setPending(true)
    try {
      const portfolio = await api<Portfolio>('/portfolio/adjust', { body: { portfolio_id: chosen.id,
        weights: Object.fromEntries(Object.entries(draft).map(([symbol, weight]) => [symbol, weight / 100])) } })
      await Promise.all([load(), refresh()])
      setParams({ portfolio: portfolio.id })
      setEdit(false)
    } catch (error) { setError(error) }
    finally { setPending(false) }
  }
  async function reset() {
    if (!chosen) return
    setError(null); setPending(true)
    try {
      const original = await api<Portfolio>(`/portfolio/${chosen.id}/reset-allocation`, { method: 'POST' })
      await refresh()
      setParams({ portfolio: original.id })
      setDraft(percentageWeights(original))
    } catch (error) { setError(error) }
    finally { setPending(false) }
  }
  return <>
    <PageTitle eyebrow={t('UNDERSTAND YOUR EXPOSURE', '理解投资敞口')} title={t('Portfolio Analysis', '投资组合分析')} subtitle={t('Inspect concentration, review how assets move together, and explore possible outcomes.', '检查集中度与资产联动关系，探索可能的未来结果。')}
      action={chosen && <button className={`button ${edit ? 'secondary' : 'primary'}`} onClick={() => setEdit(!edit)}>{edit ? t('Close Editor', '关闭编辑器') : t('Adjust Allocation', '调整配置')}</button>} />
    <ErrorNotice error={error} />
    {!chosen ? <Empty icon={ChartNoAxesCombined} title={t('A portfolio to analyze starts here', '先构建一个可分析的组合')} text={t('Complete your investor profile and generate an AI recommendation.', '完成投资画像并生成 AI 投资建议。')} to="/advisor" action={t('Open AI Advisor', '打开 AI 投顾')} /> : <>
      <div className="inline-toolbar"><label>{t('Saved portfolio', '已保存的组合')}<select value={chosen.id} onChange={e => { setParams({ portfolio: e.target.value }); setError(null) }}>
        {(list.length ? list : [chosen]).map(item => <option key={item.id} value={item.id}>{item.kind === 'adjusted' ? t('Manual allocation', '手动配置') : t('AI recommendation', 'AI 建议')} · {item.as_of} · {item.id.slice(-5)}</option>)}</select></label>
        <Link to={`/assistant?portfolio=${chosen.id}`} className="button quiet"><Sparkles size={15} />{t('Explain with AI Assistant', '用 AI 助手解释')}</Link>
      </div>
      {edit && <section className="card padded">
        <SectionTitle title={t('Adjust your allocation', '调整资产配置')} text={t('Test a custom mix using weights that add up to 100%. Your original AI proposal stays available.', '自定义组合权重总和须为 100%，原始 AI 组合可随时查看。')}
          action={<Pill variant={clean ? 'green' : 'gold'}>{t('Total', '总权重')} {sum.toFixed(2)}%</Pill>} />
        <div className="weight-list">
          {Object.entries(draft).map(([symbol, value]) => <div className="weight-row" key={symbol}>
            <b>{symbol}</b>
            <input type="range" min={0} max={100} step={.1} value={value} aria-label={t(`${symbol} weight slider`, `${symbol} 权重滑块`)} onChange={e => setDraft({ ...draft, [symbol]: Number(e.target.value) })} />
            <label className="weight-number"><input type="number" min={0} max={100} step="any" value={value} aria-label={t(`${symbol} weight percent`, `${symbol} 权重百分比`)} onChange={e => setDraft({ ...draft, [symbol]: Number(e.target.value) })} />%</label>
            <button className="icon-button" aria-label={t(`Remove ${symbol}`, `移除 ${symbol}`)} onClick={() => setDraft(Object.fromEntries(Object.entries(draft).filter(([key]) => key !== symbol)))}><X size={17} /></button>
          </div>)}
        </div>
        <div className="inline-form">
          <label>{t('Add a supported asset', '添加支持的资产')}<select value={add} onChange={e => setAdd(e.target.value)}>
            <option value="">{t('Select asset', '请选择资产')}</option>
            {assetChoices.map(group => <optgroup key={group.category} label={t(...group.label)}>
              {group.options.map(asset => <option key={asset.ticker} value={asset.ticker}>{asset.ticker} · {asset.description[lang]}{asset.manual_only ? ` · ${t('Manual only', '仅手动配置')}` : ''}</option>)}
            </optgroup>)}</select></label>
          <button className="button secondary" disabled={!add} onClick={() => { setDraft({ ...draft, [add]: 0 }); setAdd('') }}><Plus size={16} />{t('Add Asset', '添加资产')}</button>
        </div>
        <div className="button-row">
          <button className="button secondary" disabled={sum <= 0 || Object.values(draft).some(v => v < 0)} onClick={() => setDraft(Object.fromEntries(Object.entries(draft).map(([symbol, value]) => [symbol, Number((value / sum * 100).toFixed(7))])))}>{t('Normalize Weights', '归一化权重')}</button>
          <button className="button quiet" disabled={pending} onClick={() => void reset()}><RotateCcw size={15} />{t('Reset to AI Recommendation', '恢复 AI 建议')}</button>
          <button className="button primary" disabled={!clean || pending || Object.values(draft).some(v => v < 0 || v > 100)} onClick={() => void save()}>{t('Recalculate Portfolio', '重新计算组合')}</button>
        </div>
      </section>}
      <PortfolioStats portfolio={chosen} /><AllocationPanel portfolio={chosen} />
      {assets.some(asset => asset.facts) && <section className="card padded">
        <SectionTitle title={t('Fund facts', '基金资料')} />
        {assets.map(({ ticker, name, facts }) => facts && <details className="data-details" key={ticker}>
          <summary>{ticker} · {name}</summary>
          <p>{facts.issuer} · {facts.benchmark}</p>
          <p>{t('Annual expense ratio', '年费率')} {facts.expense_ratio_pct}% · {t('Fund inception', '成立日期')} {facts.inception} · {t('Facts as of', '资料日期')} {facts.as_of}</p>
          <p>{t('Three largest holdings', '前三大持仓')} · {facts.holdings_as_of}</p>
          <ul>{facts.top_holdings.map(([holding, weight]) => <li key={holding}>{holding} · {weight}%</li>)}</ul>
          <a href={facts.source} target="_blank" rel="noreferrer">{t('Issuer disclosure', '发行商披露')}</a>
        </details>)}
      </section>}
      <DiagnosticsPanel portfolio={chosen} />
      <ProjectionPanel key={chosen.id} portfolio={chosen} />
      <PortfolioExplanation portfolio={chosen} />
      <div className="button-row"><RouteButton to="/sandbox">{t('Try in the Investment Sandbox', '在投资沙盒中试用')}</RouteButton></div>
    </>}
  </>
}

function DiagnosticsPanel({ portfolio }: { portfolio: Portfolio }) {
  const { t } = useFin()
  const d = portfolio.diagnostics
  const geography = { US: t('US', '美国'), 'ex-US': t('Ex-US', '美国以外'), Emerging: t('Emerging', '新兴市场'), Global: t('Global', '全球'), Cash: t('Cash', '现金') }
  return <section className="card padded">
    <SectionTitle title={t('AI Diversification Check', 'AI 分散化检查')} text={t('Historical correlations, weight concentration and risk compatibility', '历史相关性、权重集中度与风险匹配度')}
      action={<Pill variant={d.compatibility === 'appropriate' ? 'green' : d.compatibility === 'mismatch' ? 'red' : 'gold'}>{t(...compatibility[d.compatibility])}</Pill>} />
    {!d.fits_policy && <Notice variant="warning">{t('This allocation is outside the assessed risk policy. Treat it as a virtual exploration.', '该配置超出了评估风险策略的范围，适用于虚拟探索。')}</Notice>}
    <div className="mini-stats risk-stats">
      <div><small>{t('Largest holding', '最大持仓')}</small><strong>{d.largest.ticker} {pct(d.largest.weight)}</strong></div>
      <div><small>{t('Top three combined', '前三大资产合计')}</small><strong>{pct(d.top_three)}</strong></div>
      <div><small>{t('Equity / bonds', '股票 / 债券')}</small><strong>{pct(d.equity, false, 0)} / {pct(d.bonds, false, 0)}</strong></div>
      <div><small>{t('Weight concentration (HHI)', '权重集中度（HHI）')}</small><strong>{number(d.hhi, 3)}</strong></div>
    </div>
    <div className="split-grid">
      <div className="stack">
        <div><h3>{t('Asset-class exposure', '资产类别敞口')}</h3><div className="metric-list compact-metrics">{Object.entries(d.classes).map(([key, value]) => <MetricPair key={key} label={t(...categories[key])} value={pct(value)} />)}</div></div>
        <div><h3>{t('Geographic exposure', '地理敞口')}</h3><div className="metric-list compact-metrics">{Object.entries(d.regions).map(([key, value]) => <MetricPair key={key} label={geography[key as keyof typeof geography] ?? key} value={pct(value)} />)}</div>
          <p className="fine-print">{t('Geography describes ETF mandates. Sector look-through is available only with verified constituent data.', '地理分布根据 ETF 投资范围分类。行业穿透分析需要经过验证的成分股数据。')}</p></div>
      </div>
      <div><h3>{t('Correlation Heatmap', '相关性热力图')}</h3>
        {d.correlation_assets.length ? <div className="table-wrap"><table className="heatmap">
          <thead><tr><th scope="col">{t('ETF', 'ETF')}</th>{d.correlation_assets.map(symbol => <th scope="col" key={symbol}>{symbol}</th>)}</tr></thead>
          <tbody>{d.correlation.map((row, i) => <tr key={d.correlation_assets[i]}><th scope="row">{d.correlation_assets[i]}</th>
            {row.map((value, j) => <td key={d.correlation_assets[j]} style={value == null ? undefined : { background: value >= 0 ? `color-mix(in srgb, var(--heat-positive) ${Math.round(12 + value * 53)}%, var(--card))` : `color-mix(in srgb, var(--heat-negative) ${Math.round(12 - value * 53)}%, var(--card))` }} title={`${d.correlation_assets[i]} / ${d.correlation_assets[j]}`}>{number(value)}</td>)}
          </tr>)}</tbody>
        </table></div> : <p className="muted">{t('Cash has zero modeled volatility. Correlation is undefined.', '现金的模型波动率为零，相关性无定义。')}</p>}
        <p className="fine-print">{t('Pearson correlations use aligned daily returns. Circulating cash is excluded from the matrix. HHI is the sum of squared portfolio weights.', '皮尔逊相关性使用对齐后的日收益率计算。现金不进入矩阵。HHI 等于各持仓权重平方之和。')}</p>
      </div>
    </div>
    <div className="form-divider" /><h3>{t('Overlap and next steps', '重叠与调整建议')}</h3>
    {d.overlap.length > 0 ? <Notice variant="warning">{t('Qualitative ETF holdings overlap', 'ETF 持仓定性重叠')} · {d.overlap.map(pair => pair.join(' / ')).join(', ')}. {t('Consider consolidating overlapping exposures. Constituent overlap percentages are unavailable.', '可考虑合并重叠敞口。暂无成分股重叠的精确比例。')}</Notice>
      : <p className="muted">{t('No predefined overlap pair was flagged among the selected ETFs.', '所选 ETF 未触发预定义重叠关系。')}</p>}
    {!!d.correlated_pairs.length && <ul className="plain-list">{d.correlated_pairs.map(pair => <li key={pair.assets.join()}>{pair.assets.join(' / ')} · {number(pair.correlation)} {t('historical correlation', '历史相关系数')}</li>)}</ul>}
    {d.largest.weight >= .4 && <p className="muted">{t(`${d.largest.ticker} represents ${pct(d.largest.weight)} of this portfolio. Consider how sensitive the overall result is to that position.`, `${d.largest.ticker} 占组合的 ${pct(d.largest.weight)}。可关注该持仓变化对组合的影响。`)}</p>}
  </section>
}

function MetricPair({ label, value }: { label: string; value: string }) {
  return <><span>{label}</span><strong>{value}</strong></>
}

function ProjectionPanel({ portfolio }: { portfolio: Portfolio }) {
  const { t, profile } = useFin()
  const [years, setYears] = useState(String(profile?.investment?.years ?? portfolio.risk.years))
  const [horizon, setHorizon] = useState(Number(years))
  const [projection, setProjection] = useState<Projection | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    const ctrl = new AbortController()
    setLoading(true); setError(null)
    api<Projection>('/projection/monte-carlo', { body: { portfolio_id: portfolio.id, years: horizon }, signal: ctrl.signal })
      .then(setProjection).catch(e => { if (!ctrl.signal.aborted) setError(e) }).finally(() => { if (!ctrl.signal.aborted) setLoading(false) })
    return () => ctrl.abort()
  }, [portfolio.id, horizon])
  const terminal = projection?.points.at(-1)
  return <section className="card padded">
    <SectionTitle title={t('Monte Carlo Projection', '蒙特卡洛模拟')} text={t('5,000 monthly-step paths using geometric Brownian motion', '使用几何布朗运动，按月步长模拟 5,000 条路径')} />
    <form className="inline-form" onSubmit={e => { e.preventDefault(); setHorizon(Number(years)) }}>
      <label>{t('Projection horizon (years)', '模拟期限（年）')}<input type="number" min={.083334} max={40} step="any" value={years} onChange={e => setYears(e.target.value)} required /></label>
      <button className="button secondary" type="submit" disabled={loading}>{t('Update Projection', '更新模拟')}</button>
    </form>
    <ErrorNotice error={error} />
    {loading && <p className="muted" role="status">{t('Running scenarios…', '正在模拟…')}</p>}
    {projection && terminal && <>
      <FanChart projection={projection} />
      <div className="mini-stats risk-stats"><div><small>{t('Pessimistic · 10th', '较悲观 · 第 10 百分位')}</small><strong>{money(terminal.p10)}</strong></div><div><small>{t('Median · 50th', '中位数 · 第 50 百分位')}</small><strong>{money(terminal.p50)}</strong></div><div><small>{t('Optimistic · 90th', '较乐观 · 第 90 百分位')}</small><strong>{money(terminal.p90)}</strong></div><div><small>{t('Chance of a loss', '亏损概率')}</small><strong>{pct(projection.loss_probability)}</strong></div>
        {projection.target_probability !== null && <div><small>{t('Chance of reaching target', '目标达成概率')}</small><strong>{pct(projection.target_probability)}</strong></div>}
      </div>
    </>}
    <p className="fine-print">{t('Hypothetical outcomes depend on estimated mean, volatility and model assumptions. The shaded band covers the middle 80% of modeled paths at each date.', '假设结果取决于估计均值、波动率与模型假设。阴影覆盖每个日期模型路径的中间 80%。')}</p>
  </section>
}
