import { Area, AreaChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { money, pct, prettyDate } from './i18n'
import { useFin } from './state'
import type { Allocation, BacktestPoint, HistoryPoint, Projection } from './types'

export const palette = ['#1a7757', '#88ab56', '#d2a756', '#708b87', '#8e7aa7', '#c4775a', '#547c9e', '#bf9d92', '#69775b', '#9cbf9d', '#878b91']
const compactMoney = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 })
const axis = { fill: 'var(--muted)', fontSize: 11 }
const tooltipStyle = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, color: 'var(--ink)' }

export function Donut({ allocations, compact = false }: { allocations: Allocation[]; compact?: boolean }) {
  const { t } = useFin()
  return <div className={`allocation-chart ${compact ? 'compact' : ''}`}>
    <div className="donut" aria-label={t('Portfolio allocation donut chart', '投资组合配置环形图')}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart><Pie data={allocations} dataKey="weight" nameKey="ticker" cx="50%" cy="50%" innerRadius="70%" outerRadius="96%" paddingAngle={2} stroke="none" isAnimationActive={false}>
          {allocations.map((a, i) => <Cell key={a.ticker} fill={palette[i % palette.length]} />)}
        </Pie><Tooltip contentStyle={tooltipStyle} formatter={value => pct(Number(value))} /></PieChart>
      </ResponsiveContainer>
      <div className="donut-center"><strong>{allocations.length}</strong><span>{t('Holdings', '资产')}</span></div>
    </div>
    <div className="legend-list">
      {allocations.map((a, index) => <div key={a.ticker}><span><i style={{ background: palette[index % palette.length] }} />{a.ticker}</span><strong>{pct(a.weight)}</strong></div>)}
    </div>
  </div>
}

export function HistoryChart({ data, kind }: { data: HistoryPoint[]; kind: 'value' | 'return' | 'drawdown' }) {
  const { t, lang } = useFin()
  const format = (value: number) => kind === 'value' ? compactMoney.format(value) : pct(value, false, 1)
  const formatTooltip = (value: number) => kind === 'value' ? money(value) : pct(value, true, 2)
  return <div className="chart-area" aria-label={t('Historical performance chart', '历史表现图表')}>
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 10, right: 18, left: 1, bottom: 0 }}>
        <CartesianGrid stroke="var(--line)" strokeDasharray="3 4" vertical={false} />
        <XAxis dataKey="date" tick={axis} tickLine={false} axisLine={false} tickFormatter={date => prettyDate(date, lang, true)} minTickGap={30} />
        <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={format} width={57} domain={['auto', 'auto']} />
        <Tooltip contentStyle={tooltipStyle} labelFormatter={date => prettyDate(String(date), lang)} formatter={value => formatTooltip(Number(value))} />
        <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        {kind === 'value' && <><Line dataKey="value" name={t('Your replay', '我的回放')} stroke="#228a64" strokeWidth={2.5} dot={data.length === 1} isAnimationActive={false} /><Line dataKey="benchmark" name={t('VOO benchmark', 'VOO 基准')} stroke="#af8a48" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} /></>}
        {kind === 'return' && <><ReferenceLine y={0} stroke="var(--line-strong)" /><Line dataKey="return" name={t('Your replay', '我的回放')} stroke="#228a64" strokeWidth={2.5} dot={data.length === 1} isAnimationActive={false} /><Line dataKey="benchmark_return" name={t('VOO benchmark', 'VOO 基准')} stroke="#af8a48" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} /></>}
        {kind === 'drawdown' && <><ReferenceLine y={0} stroke="var(--line-strong)" /><Line dataKey="drawdown" name={t('Drawdown', '回撤')} stroke="#b56952" strokeWidth={2.5} dot={data.length === 1} isAnimationActive={false} /></>}
      </LineChart>
    </ResponsiveContainer>
  </div>
}

export function BacktestChart({ data }: { data: BacktestPoint[] }) {
  const { t, lang } = useFin()
  return <div className="chart-area" aria-label={t('Out-of-sample growth chart', '样本外净值增长图')}>
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 10, right: 18, left: 1, bottom: 0 }}>
        <CartesianGrid stroke="var(--line)" strokeDasharray="3 4" vertical={false} />
        <XAxis dataKey="date" tick={axis} tickLine={false} axisLine={false} tickFormatter={date => prettyDate(date, lang, true)} minTickGap={34} />
        <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={value => compactMoney.format(Number(value))} width={64} domain={['auto', 'auto']} />
        <Tooltip contentStyle={tooltipStyle} labelFormatter={date => prettyDate(String(date), lang)} formatter={value => money(Number(value))} />
        <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        <Line dataKey="strategy" name={t('Validated strategy', '验证策略')} stroke="#228a64" strokeWidth={2.5} dot={false} isAnimationActive={false} />
        <Line dataKey="voo" name={t('VOO buy & hold', 'VOO 买入持有')} stroke="#af8a48" strokeWidth={2} strokeDasharray="5 4" dot={false} isAnimationActive={false} />
        <Line dataKey="balanced" name={t('60/40 benchmark', '60/40 基准')} stroke="#708b87" strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  </div>
}

export function FanChart({ projection }: { projection: Projection }) {
  const { t } = useFin()
  const data = projection.points.map(point => ({ ...point, band: [point.p10, point.p90] }))
  return <div className="chart-area" aria-label={t('Monte Carlo projected value fan chart', '蒙特卡洛市值扇形图')}>
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 10, right: 14, left: 2, bottom: 2 }}>
        <CartesianGrid stroke="var(--line)" strokeDasharray="3 4" vertical={false} />
        <XAxis dataKey="year" tick={axis} axisLine={false} tickLine={false} minTickGap={28} tickFormatter={year => t(`${Number(year.toFixed(1))}y`, `${Number(year.toFixed(1))}年`)} />
        <YAxis tick={axis} axisLine={false} tickLine={false} width={64} tickFormatter={v => compactMoney.format(v)} domain={['auto', 'auto']} />
        <Tooltip contentStyle={tooltipStyle} labelFormatter={n => t(`Year ${Number(n).toFixed(1)}`, `第 ${Number(n).toFixed(1)} 年`)} formatter={value => Array.isArray(value) ? (value as number[]).map(money).join(' – ') : money(Number(value))} />
        <Area dataKey="band" name={t('10th–90th percentile', '第 10–90 百分位')} fill="#5eb28b" fillOpacity={.27} stroke="#64a987" strokeWidth={1} isAnimationActive={false} />
        <Area dataKey="p50" name={t('Median', '中位数')} fill="transparent" stroke="#207854" strokeWidth={2.5} isAnimationActive={false} />
        {projection.target !== null && <ReferenceLine y={projection.target} stroke="#aa8141" strokeDasharray="5 4" />}
      </AreaChart>
    </ResponsiveContainer>
  </div>
}
