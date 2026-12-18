import { lazy, Suspense } from 'react'

const markdownImport = () => import('./MarkdownView')
const MarkdownView = lazy(markdownImport)

export function preloadMarkdown(): void {
  void markdownImport()
}

export function LazyMarkdown({ content, maxChars }: { content: string; maxChars: number }) {
  return (
    <Suspense
      fallback={
        <p className="muted center">
          <span className="spinner-s" />
          正在渲染内容…
        </p>
      }
    >
      <MarkdownView content={content} maxChars={maxChars} />
    </Suspense>
  )
}
