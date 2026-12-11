import { ArrowUp, MessageSquareText, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from './api'
import { useFin } from './state'
import type { ChatMessage } from './types'
import { ErrorNotice, Modal, PageTitle, Pill } from './ui'

const prompts = [
  ['Why did AI recommend this portfolio?', '为什么 AI 推荐这个投资组合？'],
  ['Why do I need bonds?', '为什么需要债券？'],
  ['What does maximum drawdown mean?', '最大回撤是什么意思？'],
  ['Is my investment goal realistic?', '我的投资目标是否合理？'],
  ['Why do VOO and QQQ overlap?', '为什么 VOO 和 QQQ 会重叠？'],
  ['How is replay different from real investing?', '历史回放与真实投资有什么区别？'],
] as const

export function AssistantPage() {
  const { t, lang, profile } = useFin()
  const [query] = useSearchParams()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [text, setText] = useState('')
  const [pending, setPending] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [clear, setClear] = useState(false)
  const [clearing, setClearing] = useState(false)
  const output = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const stop = new AbortController()
    api<ChatMessage[]>('/ai/history', { signal: stop.signal }).then(setMessages).catch(e => { if (!stop.signal.aborted) setError(e) })
    return () => stop.abort()
  }, [])
  useEffect(() => {
    if (output.current) output.current.scrollTop = output.current.scrollHeight
  }, [messages, pending])
  async function send(question: string) {
    const value = question.trim()
    if (!value || pending || clearing) return
    setText(''); setPending(value); setError(null)
    try {
      const result = await api<ChatMessage>('/ai/chat', { body: { text: value, language: lang,
        portfolio_id: query.get('portfolio'), simulation_id: query.get('simulation') } })
      setMessages(previous => [...previous, result])
    } catch (error) { setError(error); setText(value) }
    finally { setPending('') }
  }
  async function clearHistory() {
    setClearing(true); setError(null)
    try { await api('/ai/history', { method: 'DELETE' }); setMessages([]); setClear(false) }
    catch (error) { setError(error) }
    finally { setClearing(false) }
  }
  function submit(e: FormEvent) { e.preventDefault(); void send(text) }
  return <>
    <PageTitle eyebrow={t('INVESTING EDUCATION', '投资教育')} title={t('AI Assistant', 'AI 助手')} subtitle={t('Ask about your portfolio, risk, historical replay, or an investing term you want to understand.', '询问有关组合、风险、历史回放或投资术语的问题。')}
      action={<button className="button secondary" disabled={!!pending || !messages.length} onClick={() => setClear(true)}><Trash2 size={15} />{t('Clear Chat History', '清除聊天记录')}</button>} />
    <section className="card chat">
      <div className="chat-top"><span className="icon-tile"><Sparkles size={19} /></span><div><strong>{t('FinPilot Assistant', 'FinPilot 助手')}</strong><small>{t(`${profile!.membership.chat_limit} messages per UTC day on your plan`, `当前方案每日（UTC）支持 ${profile!.membership.chat_limit} 条消息`)}</small></div>
        {messages.at(-1) && <Pill variant={messages.at(-1)?.mode === 'llm' ? 'green' : 'neutral'}>{messages.at(-1)?.mode === 'llm' ? t('LLM-generated', '模型生成') : t('Rule-based Assistant', '规则助手')}</Pill>}
      </div>
      <div className="chat-output" ref={output} aria-live="polite">
        {!messages.length && !pending && <div className="chat-empty"><MessageSquareText size={27} /><h2>{t('What would you like to explore?', '你想了解什么？')}</h2><p>{t('Choose a question or write your own.', '选择一个问题，或输入自己的问题。')}</p></div>}
        {messages.map(message => <div className="chat-turn" key={message.id}>
          <div className="chat-user">{message.question}</div>
          <div className="chat-reply"><Sparkles size={16} /><div><small>{message.mode === 'llm' ? t('LLM-generated explanation', '模型生成的解释') : t('Rule-based explanation', '规则解释')}</small><p>{message.answer}</p></div></div>
        </div>)}
        {!!pending && <div className="chat-turn"><div className="chat-user">{pending}</div><p className="muted">{t('Preparing an explanation…', '正在生成解释…')}</p></div>}
      </div>
      <div className="chat-prompts">{prompts.map(([en, zh]) => <button className="suggestion" key={en} disabled={!!pending} onClick={() => void send(t(en, zh))}>{t(en, zh)}</button>)}</div>
      <ErrorNotice error={error} />
      <form onSubmit={submit} className="chat-form"><input maxLength={1800} placeholder={t('Ask about investing…', '询问投资问题…')} aria-label={t('Message', '消息')} value={text} onChange={e => setText(e.target.value)} /><button className="button primary" disabled={!text.trim() || !!pending} aria-label={t('Send message', '发送消息')}><ArrowUp size={19} /></button></form>
    </section>
    {clear && <Modal title={t('Clear chat history?', '清除聊天记录？')} onClose={() => { if (!clearing) setClear(false) }}><p>{t('This deletes the conversations saved on this local account.', '这将删除当前本地账户保存的对话。')}</p><div className="button-row"><button className="button secondary" disabled={clearing} onClick={() => setClear(false)}>{t('Cancel', '取消')}</button><button className="button primary" disabled={clearing} onClick={() => void clearHistory()}>{t('Confirm Clear', '确认清除')}</button></div></Modal>}
  </>
}
