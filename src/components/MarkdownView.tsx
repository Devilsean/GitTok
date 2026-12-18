import { useMemo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { cleanReadme, truncate } from '../utils/format'

export default function MarkdownView({ content, maxChars }: { content: string; maxChars: number }) {
  const text = useMemo(() => truncate(cleanReadme(content), maxChars), [content, maxChars])
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]}>
      {text}
    </ReactMarkdown>
  )
}
