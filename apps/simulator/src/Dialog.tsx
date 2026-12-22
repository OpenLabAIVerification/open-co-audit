import { type ReactNode, useEffect, useRef } from 'react'

export function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    if (!el.open) el.showModal()
  }, [])
  return (
    <dialog ref={ref} aria-label={title} onClose={close} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div className="sheet">
        <header><h2>{title}</h2><button className="button" onClick={() => ref.current!.close()}>Close</button></header>
        {children}
      </div>
    </dialog>
  )
}
