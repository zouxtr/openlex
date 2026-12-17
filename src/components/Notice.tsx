import type { ReactNode } from 'react'

type NoticeTone = 'info' | 'warning' | 'error' | 'success'

interface NoticeProps {
  tone?: NoticeTone
  title: string
  children: ReactNode
  role?: 'status' | 'alert'
  className?: string
}

export function Notice({ tone = 'info', title, children, role, className }: NoticeProps) {
  const classes = ['notice', `notice--${tone}`, className].filter(Boolean).join(' ')
  return (
    <div className={classes} role={role}>
      <strong className="notice__title">{title}</strong>
      <div className="notice__body">{children}</div>
    </div>
  )
}
