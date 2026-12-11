import type { Lang } from './types'

export type Tr = (en: string, zh: string) => string
export const translator = (lang: Lang): Tr => (en, zh) => lang === 'zh' ? zh : en
const moneyFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
export const money = (value: number | null | undefined) => value == null ? '—' : moneyFormat.format(value)
export const number = (value: number | null | undefined, digits = 2) => value == null ? '—' : value.toFixed(digits)
export const pct = (value: number | null | undefined, signed = false, digits = 1) => value == null ? '—'
  : (signed && value > 0 ? '+' : '') + (value * 100).toFixed(digits) + '%'
export const prettyDate = (value: string | null | undefined, lang: Lang, short = false) =>
  value ? new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : 'en-US', {
    month: short ? 'short' : 'long', day: 'numeric', ...(short ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(new Date(value.length === 10 ? value + 'T00:00:00Z' : value)) : '—'

export const categories: Record<string, [string, string]> = {
  us_equity: ['US equities', '美国股票'], intl_equity: ['International equities', '国际股票'],
  core_bond: ['Core bonds', '核心债券'], duration_bond: ['Long-duration bonds', '长久期债券'],
  intermediate_bond: ['Intermediate Treasuries', '中期美国国债'],
  inflation_bond: ['Inflation-protected Treasuries', '通胀保值国债'],
  corporate_bond: ['Investment-grade corporate bonds', '投资级公司债'],
  short_bond: ['Short Treasuries', '短期美国国债'], gold: ['Gold', '黄金'],
  silver: ['Silver', '白银'], commodity: ['Commodity futures', '商品期货'],
  intl_bond: ['International bonds', '国际债券'], em_bond: ['Emerging-market bonds', '新兴市场债券'],
  high_yield_bond: ['High-yield bonds', '高收益债券'], mbs: ['Mortgage-backed securities', '抵押贷款支持证券'],
  defensive_equity: ['Defensive sector equities', '防御性行业股票'],
  real_estate: ['Listed real estate', '上市房地产'], cash: ['Cash', '现金'],
}
export const objectives: Record<string, [string, string]> = {
  preserve: ['Capital preservation', '保全本金'], stable: ['Stable growth', '稳定增长'], balanced: ['Balanced growth', '稳健增长'],
  wealth: ['Long-term wealth growth', '长期财富增长'], growth: ['Higher growth potential', '追求更高增长'],
}
export const investmentPreferences: Record<string, [string, string]> = {
  stability: ['Prioritize smaller swings', '优先减少波动'], balance: ['Balance stability and upside', '兼顾稳定性与上行空间'],
  upside: ['Prioritize growth potential', '优先考虑增长潜力'],
}
export const experience: Record<string, [string, string]> = {
  new: ['New to investing', '投资新手'], learning: ['Learning the basics', '了解投资基础'],
  practiced: ['Practiced virtually', '有虚拟投资经验'], invested: ['Invested before', '有真实投资经验'],
  experienced: ['Comfortable with portfolios', '熟悉投资组合'],
}
export const compatibility: Record<string, [string, string]> = {
  appropriate: ['Appropriate', '匹配'], review: ['Review suggested', '建议复核'], mismatch: ['High risk mismatch', '风险明显不匹配'],
}
export const goalLabels: Record<string, [string, string]> = {
  none: ['No target set', '未设置具体目标'], reasonable: ['Reasonable', '较为合理'],
  ambitious: ['Ambitious', '较有挑战'], inconsistent: ['Potentially inconsistent', '可能与风险偏好冲突'],
}

const errorTranslations: [RegExp, string][] = [
  [/market calendar|benchmark data|market history|market cache|available historical|available market/i, '可用历史行情不足。请选择更早的日期或刷新本地行情缓存。'],
  [/insufficient|too little historical|common daily|missing market sessions/i, '所选资产或日期缺少足够的历史数据。'],
  [/weights must add/i, '配置权重总和必须为 100%。'],
  [/weight|allocation of supported/i, '请输入有效的非负资产权重。'],
  [/cannot satisfy|optimizer/i, '当前行情覆盖无法满足该风险等级的优化约束。'],
  [/complete your risk|generate a recommendation/i, '请先完成风险评估并生成投资建议。'],
  [/did not match/i, '邮箱或密码不正确。'],
  [/already uses that email/i, '已有账户使用此邮箱。'],
  [/finish one before/i, '账户已达到活跃回放上限。请先完成一个回放。'],
  [/enough FinPoints/i, 'FinPoints 积分不足。'],
  [/daily assistant allowance/i, '今日助手额度已用完。请明天再试。'],
  [/at least|check the values|input|greater than|less than|valid email|required/i, '请检查填写的数值，格式或必填项。'],
  [/not found/i, '找不到所选项目。'],
  [/could not be saved/i, '无法保存本地数据，请重试。'],
]
export function displayError(error: unknown, lang: Lang) {
  const message = error instanceof Error ? error.message : 'Something went wrong. Try again.'
  if (lang === 'en') return message
  return errorTranslations.find(([pattern]) => pattern.test(message))?.[1] ?? '操作未完成，请确认本地服务已启动并重试。'
}
