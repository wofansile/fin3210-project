import { ArrowLeft, ArrowRight, Check, Compass, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from './api'
import { experience, investmentPreferences, money, objectives, pct } from './i18n'
import { AllocationPanel, GoalPanel, PortfolioExplanation, PortfolioStats } from './portfolio-ui'
import { useFin } from './state'
import type { Goal, Investment, Portfolio, Question } from './types'
import { ErrorNotice, Notice, PageTitle, Pill, RouteButton, SectionTitle } from './ui'

const defaultInvestment: Investment = { amount: 10000, years: 5, objective: 'balanced', preference: 'balance', experience: 'new', target_amount: null, target_return: null }
const durationChoices = [['0.5', 'Less than 1 year', '不足 1 年'], ['2', '1–3 years', '1–3 年'], ['4', '3–5 years', '3–5 年'], ['5', '5–10 years', '5–10 年'], ['12', 'More than 10 years', '超过 10 年']] as const

export function Advisor() {
  const { t, lang, profile, refresh } = useFin()
  const [params, setParams] = useSearchParams()
  const initial = profile!.investment ?? defaultInvestment
  const [form, setForm] = useState({ ...initial, amount: String(initial.amount), years: String(initial.years) })
  const [duration, setDuration] = useState(durationChoices.some(([v]) => Number(v) === initial.years) ? String(initial.years) : 'custom')
  const [targetType, setTargetType] = useState(initial.target_amount != null ? 'amount' : initial.target_return != null ? 'return' : 'none')
  const [targetValue, setTargetValue] = useState(String(initial.target_amount ?? initial.target_return ?? ''))
  const [answers, setAnswers] = useState<Record<string, number>>(profile!.risk?.answers ?? {})
  const [questions, setQuestions] = useState<Question[]>([])
  const [index, setIndex] = useState(0)
  const workingPortfolio = profile!.portfolio?.kind === 'recommended' ? profile!.portfolio : null
  const [portfolio, setPortfolio] = useState<Portfolio | null>(workingPortfolio)
  const [goal, setGoal] = useState<Goal | null>(profile!.goal)
  const [step, setStep] = useState(params.get('retake') === '1' ? 0 : profile!.risk ? 2 : 0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const question = questions[index]
  const assessed = profile!.risk

  useEffect(() => {
    const stop = new AbortController()
    api<Question[]>('/risk/questions', { signal: stop.signal }).then(setQuestions).catch(e => { if (!stop.signal.aborted) setError(e) })
    return () => stop.abort()
  }, [])
  useEffect(() => {
    if (params.get('retake') === '1') return
    if (workingPortfolio || !profile?.risk) return
    api<Portfolio[]>('/portfolio/list').then(list => {
      const latest = list.find(item => item.kind === 'recommended' && item.risk.raw_score === profile.risk?.raw_score && item.investment.amount === profile.investment?.amount && item.risk.years === profile.risk?.years)
      if (latest) setPortfolio(latest)
    }).catch(() => {})
  }, [params, profile, workingPortfolio])

  function infoSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null); setIndex(0); setStep(1)
  }
  async function generate() {
    const result = await api<{ portfolio: Portfolio; goal: Goal }>('/portfolio/recommend', { method: 'POST' })
    setPortfolio(result.portfolio); setGoal(result.goal)
  }
  async function recalculate() {
    setError(null); setBusy(true)
    try { await generate(); await refresh() }
    catch (error) { setError(error) }
    finally { setBusy(false) }
  }
  async function nextQuestion() {
    if (index < questions.length - 1) { setIndex(index + 1); return }
    setBusy(true); setError(null)
    const investment: Investment = {
      amount: Number(form.amount), years: Number(form.years), objective: form.objective, preference: form.preference ?? "balance", experience: form.experience,
      target_amount: targetType === 'amount' ? Number(targetValue) : null,
      target_return: targetType === 'return' ? Number(targetValue) : null,
    }
    try {
      await api('/risk/assess', { body: { investment, answers } })
      setPortfolio(null); setGoal(null); setStep(2); setParams({}, { replace: true })
      await refresh()
      await generate()
      await refresh()
    } catch (error) { setError(error) }
    finally { setBusy(false) }
  }

  return <>
    <PageTitle eyebrow={t('PERSONALIZED GUIDANCE', '个性化指导')} title={t('AI Advisor', 'AI 投顾')} subtitle={t('Start with your goals and comfort with risk, then build an allocation you can explore.', '从投资目标与风险承受能力出发，构建可以练习的投资组合。')}
      action={step === 2 && <button className="button secondary" type="button" onClick={() => { setStep(0); setError(null) }}><RefreshCw size={16} />{t('Retake Risk Assessment', '重新风险评估')}</button>} />
    <ol className="stepper">{[[t('Investment details', '投资信息'), Compass], [t('Risk assessment', '风险评估'), ShieldCheck], [t('Recommendation', '投资建议'), Sparkles]].map(([label, Component], i) => {
      const Icon = Component as typeof Compass
      return <li key={String(label)} className={step === i ? 'current' : step > i ? 'finished' : ''} aria-current={step === i ? 'step' : undefined}><span>{step > i ? <Check size={16} /> : <Icon size={17} />}</span><strong>{String(label)}</strong></li>
    })}</ol>
    {step === 0 && <section className="card padded advisor-form">
      <SectionTitle title={t('Tell us what you’re investing for', '告诉我们你的投资计划')} text={t('Use investable savings and enter amounts in USD.', '请以美元填写可用于投资的闲置资金。')} />
      <form className="stack" onSubmit={infoSubmit}>
        <div className="form-grid">
          <label>{t('Investment amount (USD)', '投资金额（美元）')}<input type="number" min={1} max={1000000000} step="any" required value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} /></label>
          <label>{t('Investment horizon', '投资期限')}<select value={duration} onChange={e => { setDuration(e.target.value); if (e.target.value !== 'custom') setForm({ ...form, years: e.target.value }) }}>{durationChoices.map(([value, en, zh]) => <option key={value} value={value}>{t(en, zh)}</option>)}<option value="custom">{t('Custom duration', '自定义期限')}</option></select></label>
          {duration === 'custom' && <label>{t('Investment years', '投资年数')}<input type="number" min={.083334} max={40} step="any" required value={form.years} onChange={e => setForm({ ...form, years: e.target.value })} /></label>}
          <label>{t('Investment goal', '投资目标类型')}<select value={form.objective} onChange={e => setForm({ ...form, objective: e.target.value })}>{Object.entries(objectives).map(([key, label]) => <option key={key} value={key}>{t(...label)}</option>)}</select></label>
          <label>{t('Preferred investment objective', '偏好的投资侧重点')}<select value={form.preference ?? 'balance'} onChange={e => setForm({ ...form, preference: e.target.value })}>{Object.entries(investmentPreferences).map(([key, label]) => <option key={key} value={key}>{t(...label)}</option>)}</select></label>
          <label>{t('Investment experience', '投资经验')}<select value={form.experience} onChange={e => setForm({ ...form, experience: e.target.value })}>{Object.entries(experience).map(([key, label]) => <option key={key} value={key}>{t(...label)}</option>)}</select></label>
        </div>
        <div className="form-divider" />
        <div className="form-grid">
          <label>{t('Optional target', '可选投资目标')}<select value={targetType} onChange={e => { setTargetType(e.target.value); setTargetValue('') }}><option value="none">{t('Set a target later', '稍后设置目标')}</option><option value="amount">{t('Target amount (USD)', '目标金额（美元）')}</option><option value="return">{t('Target cumulative return (%)', '目标累计收益率（%）')}</option></select></label>
          {targetType !== 'none' && <label>{targetType === 'amount' ? t('Target amount (USD)', '目标金额（美元）') : t('Target cumulative return (%)', '目标累计收益率（%）')}<input type="number" step="any" min={targetType === 'amount' ? .01 : -99.99} max={targetType === 'amount' ? 1e12 : 10000} required value={targetValue} onChange={e => setTargetValue(e.target.value)} /></label>}
        </div>
        <ErrorNotice error={error} /><div className="button-row"><button className="button primary" disabled={!questions.length}>{t('Continue to Risk Assessment', '继续风险评估')}<ArrowRight size={16} /></button></div>
      </form>
    </section>}
    {step === 1 && question && <section className="card padded advisor-form">
      <div className="question-progress"><span>{t(`Question ${index + 1} of ${questions.length}`, `第 ${index + 1} 题，共 ${questions.length} 题`)}</span><progress value={index + 1} max={questions.length} /></div>
      <fieldset className="question"><legend>{question.text[lang]}</legend><div className="options">
        {question.options.map((option, i) => <label key={option.en} className={answers[question.id] === i ? 'selected' : ''}><input type="radio" name={question.id} value={i} checked={answers[question.id] === i} onChange={() => setAnswers({ ...answers, [question.id]: i })} /><span>{option[lang]}</span></label>)}
      </div></fieldset>
      <ErrorNotice error={error} />
      <div className="button-row spread">
        <button className="button secondary" disabled={busy} onClick={() => index === 0 ? setStep(0) : setIndex(index - 1)}><ArrowLeft size={16} />{t('Back', '返回')}</button>
        <button className="button primary" disabled={answers[question.id] == null || busy} onClick={() => void nextQuestion()}>{busy ? t('Running the model…', '正在运行模型…') : index === questions.length - 1 ? t('See My Results', '查看评估结果') : t('Next Question', '下一题')}<ArrowRight size={16} /></button>
      </div>
    </section>}
    {step === 2 && (assessed || busy) && <div className="stack">
      {assessed && <section className="card padded">
        <SectionTitle title={t('Your investor profile', '你的投资画像')} text={t('FinPilot educational risk rubric', 'FinPilot 教育用途风险评分')} action={<Pill variant="green"><ShieldCheck size={14} />C{assessed.level} · {assessed.name[lang]}</Pill>} />
        <div className="mini-stats risk-stats"><div><small>{t('Raw risk score', '原始风险评分')}</small><strong>{assessed.raw_score} / 100</strong></div><div><small>{t('Risk capacity', '风险承担能力')}</small><strong>{assessed.capacity} / 100</strong></div><div><small>{t('Risk tolerance', '风险容忍度')}</small><strong>{assessed.tolerance} / 100</strong></div><div><small>{t('Investment horizon', '投资期限')}</small><strong>{t(`${assessed.years} yr`, `${assessed.years} 年`)}</strong></div></div>
        <p className="muted">{money(profile!.investment?.amount)} · {profile!.investment && t(...objectives[profile!.investment.objective])} · {t('Stated loss tolerance', '声明的亏损容忍度')} {assessed.loss_tolerance == null ? t('over 20%', '超过 20%') : pct(assessed.loss_tolerance)}</p>
        <p className="fine-print">{t('Preferred objective', '投资侧重点')} · {t(...investmentPreferences[profile!.investment?.preference ?? 'balance'])}</p>
        {assessed.reasons.map(reason => <Notice key={reason.en} variant="warning">{reason[lang]}</Notice>)}
        <p className="fine-print">{t('These categories are for learning. Experience affects explanation depth and carries zero scoring weight. Formal financial suitability requires a separate professional assessment.', '这些分类用于学习。投资经验影响解释深度，评分权重为零。正式金融适当性需要独立的专业评估。')}</p>
      </section>}
      <ErrorNotice error={error} />
      {busy && !portfolio && <Notice>{t('Estimating returns, solving allocation constraints and checking your target…', '正在估计收益、求解配置约束并检查目标…')}</Notice>}
      {!portfolio && !busy && <div className="button-row"><button className="button primary" onClick={() => void recalculate()}>{t('Generate Recommendation', '生成投资建议')}<ArrowRight size={16} /></button></div>}
      {portfolio && <>
        <GoalPanel key={portfolio.id} goal={goal} investment={profile!.investment!} onUpdate={setGoal} />
        <PortfolioStats portfolio={portfolio} /><AllocationPanel portfolio={portfolio} /><PortfolioExplanation portfolio={portfolio} />
        <div className="button-row">
          <RouteButton to={`/analysis?portfolio=${portfolio.id}`}>{t('Analyze Portfolio', '分析投资组合')}</RouteButton>
          <RouteButton to={`/analysis?portfolio=${portfolio.id}&edit=1`} variant="secondary">{t('Adjust Allocation', '调整配置')}</RouteButton>
          <RouteButton to="/sandbox" variant="secondary">{t('Start Virtual Investment', '开始虚拟投资')}</RouteButton>
          <Link to={`/assistant?portfolio=${portfolio.id}`} className="button quiet"><Sparkles size={15} />{t('Ask AI About This Portfolio', '询问 AI 关于此组合')}</Link>
          <button className="button quiet" onClick={() => void recalculate()} disabled={busy}><RefreshCw size={15} />{t('Generate Updated Recommendation', '生成最新投资建议')}</button>
        </div>
      </>}
    </div>}
  </>
}
