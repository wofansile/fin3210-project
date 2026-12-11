export type Lang = 'en' | 'zh'
export type Bilingual = Record<Lang, string>
export type Theme = 'light' | 'dark'
export type Preferences = { language: Lang; theme: Theme }
export type User = { id: string; name: string; email: string | null }
export type Membership = { tier: 'Free' | 'Pro'; pro_until: string | null; trial_claimed: boolean; simulation_limit: number; chat_limit: number }
export type Investment = { amount: number; years: number; objective: string; preference?: string; experience: string; target_amount: number | null; target_return: number | null }
export type Risk = { level: number; raw_score: number; raw_level: number; name: Bilingual; capacity: number; tolerance: number; years: number; experience: number; loss_tolerance: number | null; reasons: Bilingual[]; answers: Record<string, number> }
export type Goal = { status: 'none' | 'reasonable' | 'ambitious' | 'inconsistent'; required_return: number | null; target: number | null; probability: number | null; reasons: string[] }
export type Question = { id: string; weight: number; text: Bilingual; options: Bilingual[] }
export type FundFacts = {
  issuer: string; benchmark: string; expense_ratio_pct: number; inception: string; as_of: string
  holdings_as_of: string; top_holdings: [string, number][]; source: string
}
export type Asset = { ticker: string; name: string; category: string; region: string; description: Bilingual; available: boolean; manual_only: boolean; facts?: FundFacts | null }
export type Allocation = Pick<Asset, 'ticker' | 'name' | 'category' | 'description'> & { weight: number; amount: number }
export type Diagnostics = { largest: { ticker: string; weight: number }; top_three: number; equity: number; bonds: number; hhi: number; classes: Record<string, number>; regions: Record<string, number>; correlation: (number | null)[][]; correlation_assets: string[]; correlated_pairs: { assets: string[]; correlation: number }[]; overlap: string[][]; compatibility: 'appropriate' | 'review' | 'mismatch'; fits_policy: boolean }
export type Portfolio = { id: string; original_id: string | null; kind: 'recommended' | 'adjusted'; created: string; risk: Risk; investment: Investment; status?: string; weights: Record<string, number>; amount: number; allocations: Allocation[]; expected_return: number; volatility: number; sharpe: number | null; max_drawdown: number; diagnostics: Diagnostics; as_of: string; data_start: string; data_end: string; observations: number; excluded: string[]; fallback: string | null }
export type HistoryPoint = { date: string; value: number; benchmark: number; return: number; benchmark_return: number; drawdown: number }
export type Holding = { ticker: string; initial: number; value: number; units: number; pnl: number; return: number }
export type SimSummary = { id: string; start: string; complete: boolean; progress: number; current: HistoryPoint; amount: number }
export type Simulation = { id: string; revision: number; reviewed: boolean; amount: number; months: number; start: string; requested_start: string; scheduled_end: string; portfolio: Portfolio; source: string; risk: Risk; history: HistoryPoint[]; holdings: Holding[]; current: HistoryPoint; cursor: number; total_sessions: number; complete: boolean; profit_loss: number; max_drawdown: number; annualized_return: number | null; volatility: number | null; sharpe: number | null; original_reference: { id: string; as_of: string; weights: Record<string, number> } | null }
export type Review = { return: number; annualized_return: number | null; volatility: number | null; sharpe: number | null; max_drawdown: number; benchmark_return: number; difference: number; best: Holding; worst: Holding; contributors: Holding[]; risk_fit: string; loss_tolerance: number | null; tolerance_exceeded: boolean; hhi: number; held_assets: number; start: string; end: string }
export type Projection = { points: { year: number; p10: number; p50: number; p90: number }[]; median: number; loss_probability: number; target_probability: number | null; paths: number; years: number; target: number | null }
export type Market = { source: string | null; end: string | null; downloaded_at: string | null; stale: boolean; missing: string[]; recommendation_etfs: number; assets: Record<string, { start: string; end: string; rows: number }> }
export type Profile = { user: User; reset_allowed: boolean; investment: Investment | null; risk: Risk | null; goal: Goal | null; preferences: Preferences; membership: Membership; points: number; portfolio: Portfolio | null; simulations: SimSummary[] }
export type ChatMessage = { id: number; question: string; answer: string; mode: 'llm' | 'rules' }
export type BacktestMetrics = {
  total_return: number; annualized_return: number; volatility: number; sharpe: number | null
  max_drawdown: number; wealth_multiple: number; excess_vs_voo: number; excess_vs_balanced?: number
}
export type BacktestYear = { year: number; strategy: number | null; voo: number | null; balanced: number | null }
export type BacktestPoint = { date: string; strategy: number; voo: number; balanced: number }
export type BacktestRebalance = {
  date: string; cutoff: string; turnover: number; cost_bps: number; weights: Record<string, number>
  top: { ticker: string; weight: number }[]; holdings: number; assets_available: number; fallback: string | null
}
export type Backtest = {
  risk_level: number; risk_name: Bilingual; start: string; end: string; requested_start: string; requested_end: string
  training_years: number; rebalance_months: number; cost_bps: number; initial: number; sessions: number
  coverage: { assets: number; available_at_last_fit: number; rebalances: number; missing_return_days: number; first: string; last: string }
  metrics: { strategy: BacktestMetrics; voo: BacktestMetrics; balanced: BacktestMetrics }
  yearly: BacktestYear[]; curve: BacktestPoint[]; rebalances: BacktestRebalance[]
  latest: { date: string; cutoff: string; weights: Record<string, number>; fallback: string | null }
  notes: string[]
}
