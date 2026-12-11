import { useEffect, useRef, type ReactNode } from 'react'
import { AlertTriangle, ArrowRight, ArrowUpRight, Check, CircleHelp, X, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useFin } from './state'
import { displayError } from './i18n'

export function Brand() {
  return <Link to="/" className="brand"><img src={import.meta.env.BASE_URL + "finpilot.svg"} alt="" /><span>FinPilot <b>AI</b></span></Link>
}

export function PageTitle({ eyebrow, title, subtitle, action }: { eyebrow?: string; title: string; subtitle?: string; action?: ReactNode }) {
  return <header className="page-title"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{action}</header>
}
export function SectionTitle({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return <div className="section-title"><div><h2>{title}</h2>{text && <p>{text}</p>}</div>{action}</div>
}
export function Pill({ children, variant = 'neutral' }: { children: ReactNode; variant?: 'neutral' | 'green' | 'gold' | 'red' }) {
  return <span className={`pill pill-${variant}`}>{children}</span>
}
export function Stat({ label, value, detail, icon: Icon, trend }: { label: string; value: ReactNode; detail?: string; icon?: LucideIcon; trend?: number }) {
  return <div className="stat card"><div className="stat-label">{label}{Icon && <Icon size={17} aria-hidden />}</div><strong className={trend == null ? '' : trend < 0 ? 'negative' : trend > 0 ? 'positive' : ''}>{value}</strong>{detail && <small>{detail}</small>}</div>
}
export function RouteButton({ to, children, variant = 'primary' }: { to: string; children: ReactNode; variant?: 'primary' | 'secondary' | 'quiet' }) {
  return <Link className={`button ${variant}`} to={to}>{children}<ArrowRight size={16} aria-hidden /></Link>
}
export function Empty({ icon: Icon, title, text, to, action }: { icon: LucideIcon; title: string; text: string; to?: string; action?: string }) {
  return <section className="card empty"><div className="icon-tile"><Icon size={25} aria-hidden /></div><h2>{title}</h2><p>{text}</p>{to && action && <RouteButton to={to}>{action}</RouteButton>}</section>
}
export function Notice({ children, variant = 'neutral' }: { children: ReactNode; variant?: 'neutral' | 'warning' | 'success' }) {
  const Icon = variant === 'warning' ? AlertTriangle : variant === 'success' ? Check : CircleHelp
  return <div className={`notice notice-${variant}`} role={variant === 'warning' ? 'alert' : undefined}><Icon size={17} aria-hidden /><div>{children}</div></div>
}
export function ErrorNotice({ error }: { error: unknown }) {
  const { lang } = useFin()
  return error ? <Notice variant="warning">{displayError(error, lang)}</Notice> : null
}
export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const { t } = useFin()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current
    node?.showModal()
    return () => { if (node?.open) node.close() }
  }, [])
  return <dialog ref={dialog} className="modal" onCancel={event => { event.preventDefault(); onClose() }}
    onClick={event => { if (event.target === event.currentTarget) onClose() }} aria-label={title}>
    <div className="modal-inner">
      <div className="section-title"><h2>{title}</h2><button type="button" className="icon-button" aria-label={t('Close', '关闭')} onClick={onClose}><X size={19} /></button></div>
      {children}
    </div>
  </dialog>
}
export function FinePrint() {
  const { t } = useFin()
  return <p className="fine-print">{t('FinPilot AI is an educational investment prototype. Results depend on historical data and model assumptions. Future returns are uncertain.', 'FinPilot AI 是投资教育原型。结果取决于历史数据和模型假设，未来收益具有不确定性。')}</p>
}
export function QuickLink({ title, subtitle, icon: Icon, to }: { title: string; subtitle: string; icon: LucideIcon; to: string }) {
  return <Link to={to} className="quick-link card"><span className="icon-tile"><Icon size={19} /></span><span><strong>{title}</strong><small>{subtitle}</small></span><ArrowUpRight size={16} aria-hidden className="quick-arrow" /></Link>
}
