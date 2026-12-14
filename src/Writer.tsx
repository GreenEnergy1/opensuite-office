import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import type { JSONContent } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import TableKit from '@tiptap/extension-table'
import Image from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import UnderlineExtension from '@tiptap/extension-underline'
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowLeft, Bold, Check,
  ChevronDown, Code, Download, FileUp, Highlighter, ImagePlus,
  Italic, Link2, List, ListOrdered, MoreHorizontal, Printer,
  Redo2, Save, Strikethrough, Table2, Underline, Undo2
} from 'lucide-react'

const STORAGE_KEY = 'opensuite.writer.document.v1'
const DEFAULT_TITLE = 'Untitled document'

type StoredDocument = { title: string; content: JSONContent; updatedAt: number }

const starterContent: JSONContent = {
  type: 'doc',
  content: [
    { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Welcome to Writer' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'A quiet place to think, write, and shape your ideas.' }] },
    { type: 'paragraph' },
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Make it yours' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Start typing here. Your work is saved automatically in this browser.' }] },
    { type: 'bulletList', content: [
      { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Use the toolbar to format your writing.' }] }] },
      { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Insert tables for structured information.' }] }] },
      { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Import and export Word documents.' }] }] },
    ] },
  ],
}

function readDocument(): StoredDocument {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw) as StoredDocument
  } catch {
    // A damaged local draft should never prevent the editor from opening.
  }
  return { title: DEFAULT_TITLE, content: starterContent, updatedAt: Date.now() }
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

function collectParagraphs(node: JSONContent, output: { node: JSONContent; style?: string }[] = [], style?: string) {
  if (node.type === 'heading') {
    output.push({ node, style: `heading${node.attrs?.level ?? 1}` })
    return output
  }
  if (node.type === 'paragraph') {
    output.push({ node, style })
    return output
  }
  if (node.type === 'listItem') {
    for (const child of node.content ?? []) collectParagraphs(child, output, 'list')
    return output
  }
  if (node.type === 'bulletList' || node.type === 'orderedList') {
    for (const child of node.content ?? []) collectParagraphs(child, output, 'list')
    return output
  }
  if (node.type === 'blockquote') {
    for (const child of node.content ?? []) collectParagraphs(child, output, 'quote')
    return output
  }
  for (const child of node.content ?? []) collectParagraphs(child, output, style)
  return output
}

function flattenText(node: JSONContent): string {
  if (node.type === 'text') return node.text ?? ''
  return (node.content ?? []).map(flattenText).join('')
}

async function exportDocx(content: JSONContent, title: string) {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel } = await import('docx')
  const blocks = collectParagraphs(content)
  const children = blocks.map(block => {
    const heading = block.style === 'heading1' ? HeadingLevel.HEADING_1
      : block.style === 'heading2' ? HeadingLevel.HEADING_2
      : block.style === 'heading3' ? HeadingLevel.HEADING_3 : undefined
    const runs = (block.node.content ?? []).map(part => {
      const marks = new Set((part.marks ?? []).map(mark => mark.type))
      return new TextRun({
        text: flattenText(part),
        bold: marks.has('bold'),
        italics: marks.has('italic'),
        underline: marks.has('underline') ? {} : undefined,
        strike: marks.has('strike'),
        highlight: marks.has('highlight') ? 'yellow' : undefined,
      })
    })
    return new Paragraph({
      heading,
      bullet: block.style === 'list' ? { level: 0 } : undefined,
      spacing: { after: heading ? 180 : 120, line: 300 },
      children: runs.length ? runs : [new TextRun({ text: '' })],
    })
  })
  const doc = new Document({ title, sections: [{ properties: {}, children }] })
  const blob = await Packer.toBlob(doc)
  downloadBlob(blob, `${safeFilename(title)}.docx`)
}

function safeFilename(value: string) {
  return value.trim().replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'document'
}

function ToolButton({ label, active, disabled, onClick, children }: {
  label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode
}) {
  return <button className={`tool-button ${active ? 'is-active' : ''}`} type="button" title={label} aria-label={label} aria-pressed={active} disabled={disabled} onClick={onClick}>{children}</button>
}

export default function Writer({ onBack }: { onBack: () => void }) {
  const initial = useMemo(readDocument, [])
  const [title, setTitle] = useState(initial.title)
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'unsaved'>('saved')
  const [wordCount, setWordCount] = useState(0)
  const titleRef = useRef(title)
  const [showInsert, setShowInsert] = useState(false)
  const importRef = useRef<HTMLInputElement>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false, underline: false }),
      Link.configure({ openOnClick: false }),
      UnderlineExtension,
      Image.configure({ allowBase64: true }),
      Placeholder.configure({ placeholder: 'Start writing your document…' }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Highlight,
      TableKit.configure({ table: { resizable: true } }),
    ],
    content: initial.content,
    editorProps: {
      attributes: {
        class: 'writer-prose',
        spellcheck: 'true',
        'aria-label': 'Document editor',
      },
    },
    onUpdate: ({ editor: current }) => {
      setSaveState('saving')
      setWordCount(current.getText().trim().split(/\s+/).filter(Boolean).length)
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify({ title: titleRef.current, content: current.getJSON(), updatedAt: Date.now() }))
          setSaveState('saved')
        } catch {
          setSaveState('unsaved')
        }
      }, 450)
    },
  })

  useEffect(() => {
    if (!editor) return
    setWordCount(editor.getText().trim().split(/\s+/).filter(Boolean).length)
  }, [editor])

  useEffect(() => { titleRef.current = title }, [title])

  useEffect(() => {
    if (!editor) return
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ title, content: editor.getJSON(), updatedAt: Date.now() }))
      } catch {
        setSaveState('unsaved')
      }
    }, 350)
    return () => clearTimeout(timer)
  }, [editor, title])

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
  }, [])

  const run = (action: () => void) => {
    if (editor) action()
  }

  const handleImport = async (file?: File) => {
    if (!file || !editor) return
    try {
      const mammoth = await import('mammoth')
      const convert = mammoth as unknown as { default?: { convertToHtml: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }> }; convertToHtml?: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }> }
      const converter = convert.default?.convertToHtml ?? convert.convertToHtml
      if (!converter) throw new Error('DOCX importer could not be loaded.')
      const result = await converter({ arrayBuffer: await file.arrayBuffer() })
      editor.commands.setContent(result.value)
      setTitle(file.name.replace(/\.docx$/i, '') || DEFAULT_TITLE)
      setSaveState('saved')
    } catch (error) {
      console.error(error)
      alert('Could not import this Word document. Try a standard .docx file.')
    }
    if (importRef.current) importRef.current.value = ''
  }

  const handleImage = (file?: File) => {
    if (!file || !editor) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') editor.chain().focus().setImage({ src: reader.result, alt: file.name }).run()
    }
    reader.readAsDataURL(file)
  }

  const handleTitle = (value: string) => {
    setTitle(value)
    setSaveState('saving')
  }

  if (!editor) return <div className="writer-loading">Opening Writer…</div>

  return (
    <div className="writer-shell">
      <header className="writer-topbar">
        <div className="writer-brand-group">
          <button className="writer-back" onClick={onBack} aria-label="Back to workspace"><ArrowLeft size={18} /></button>
          <span className="writer-brand-mark"><FileText size={17} /></span>
          <div className="writer-brand-copy"><strong>OpenSuite <span>Writer</span></strong><small>Document editor</small></div>
        </div>
        <div className="writer-document-title">
          <input aria-label="Document title" value={title} onChange={event => handleTitle(event.target.value)} onBlur={() => {
            try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ title, content: editor.getJSON(), updatedAt: Date.now() })) } catch { setSaveState('unsaved') }
          }} />
          <span className={`save-indicator ${saveState}`}>{saveState === 'saved' ? <Check size={12} /> : <Save size={12} />}{saveState === 'saved' ? 'Saved locally' : saveState === 'saving' ? 'Saving…' : 'Not saved'}</span>
        </div>
        <div className="writer-top-actions">
          <button className="writer-quiet-button" onClick={() => window.print()}><Printer size={15} /><span>Print</span></button>
          <button className="writer-export-button" onClick={() => exportDocx(editor.getJSON(), title).catch(error => { console.error(error); alert('DOCX export failed.') })}><Download size={15} /> Export DOCX</button>
        </div>
      </header>

      <div className="writer-menu-row">
        <button onClick={() => setShowInsert(false)} className="writer-menu-item">File <ChevronDown size={12} /></button>
        <button onClick={() => setShowInsert(false)} className="writer-menu-item">Edit</button>
        <button onClick={() => setShowInsert(!showInsert)} className={showInsert ? 'writer-menu-item active' : 'writer-menu-item'}>Insert <ChevronDown size={12} /></button>
        <button onClick={() => setShowInsert(false)} className="writer-menu-item">Format</button>
        <button onClick={() => setShowInsert(false)} className="writer-menu-item">View</button>
        {showInsert && <div className="insert-menu">
          <button onClick={() => { editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); setShowInsert(false) }}><Table2 size={15} /> Table (3 × 3)</button>
          <button onClick={() => { importRef.current?.click(); setShowInsert(false) }}><FileUp size={15} /> Import Word document</button>
          <button onClick={() => { document.getElementById('writer-image-input')?.click(); setShowInsert(false) }}><ImagePlus size={15} /> Insert image</button>
        </div>}
        <div className="writer-menu-spacer" />
        <span className="writer-mode-label">PAGE VIEW</span>
      </div>

      <div className="writer-toolbar" role="toolbar" aria-label="Text formatting">
        <ToolButton label="Undo" disabled={!editor.can().undo()} onClick={() => run(() => editor.chain().focus().undo().run())}><Undo2 size={16} /></ToolButton>
        <ToolButton label="Redo" disabled={!editor.can().redo()} onClick={() => run(() => editor.chain().focus().redo().run())}><Redo2 size={16} /></ToolButton>
        <span className="toolbar-divider" />
        <select className="format-select" aria-label="Text style" value={editor.isActive('heading', { level: 1 }) ? 'h1' : editor.isActive('heading', { level: 2 }) ? 'h2' : editor.isActive('heading', { level: 3 }) ? 'h3' : 'p'} onChange={event => {
          const value = event.target.value
          if (value === 'p') editor.chain().focus().setParagraph().run()
          else editor.chain().focus().toggleHeading({ level: Number(value.slice(1)) as 1 | 2 | 3 }).run()
        }}>
          <option value="p">Normal text</option><option value="h1">Heading 1</option><option value="h2">Heading 2</option><option value="h3">Heading 3</option>
        </select>
        <span className="toolbar-divider" />
        <ToolButton label="Bold" active={editor.isActive('bold')} onClick={() => run(() => editor.chain().focus().toggleBold().run())}><Bold size={16} /></ToolButton>
        <ToolButton label="Italic" active={editor.isActive('italic')} onClick={() => run(() => editor.chain().focus().toggleItalic().run())}><Italic size={16} /></ToolButton>
        <ToolButton label="Underline" active={editor.isActive('underline')} onClick={() => run(() => editor.chain().focus().toggleUnderline().run())}><Underline size={16} /></ToolButton>
        <ToolButton label="Strikethrough" active={editor.isActive('strike')} onClick={() => run(() => editor.chain().focus().toggleStrike().run())}><Strikethrough size={16} /></ToolButton>
        <ToolButton label="Highlight" active={editor.isActive('highlight')} onClick={() => run(() => editor.chain().focus().toggleHighlight().run())}><Highlighter size={16} /></ToolButton>
        <span className="toolbar-divider" />
        <ToolButton label="Align left" active={editor.isActive({ textAlign: 'left' })} onClick={() => run(() => editor.chain().focus().setTextAlign('left').run())}><AlignLeft size={16} /></ToolButton>
        <ToolButton label="Align center" active={editor.isActive({ textAlign: 'center' })} onClick={() => run(() => editor.chain().focus().setTextAlign('center').run())}><AlignCenter size={16} /></ToolButton>
        <ToolButton label="Align right" active={editor.isActive({ textAlign: 'right' })} onClick={() => run(() => editor.chain().focus().setTextAlign('right').run())}><AlignRight size={16} /></ToolButton>
        <ToolButton label="Justify" active={editor.isActive({ textAlign: 'justify' })} onClick={() => run(() => editor.chain().focus().setTextAlign('justify').run())}><AlignJustify size={16} /></ToolButton>
        <span className="toolbar-divider" />
        <ToolButton label="Bulleted list" active={editor.isActive('bulletList')} onClick={() => run(() => editor.chain().focus().toggleBulletList().run())}><List size={16} /></ToolButton>
        <ToolButton label="Numbered list" active={editor.isActive('orderedList')} onClick={() => run(() => editor.chain().focus().toggleOrderedList().run())}><ListOrdered size={16} /></ToolButton>
        <ToolButton label="Insert table" onClick={() => run(() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}><Table2 size={16} /></ToolButton>
        <ToolButton label="Add link" active={editor.isActive('link')} onClick={() => {
          const href = window.prompt('Enter a link URL')
          if (href) editor.chain().focus().setLink({ href }).run()
        }}><Link2 size={16} /></ToolButton>
        <ToolButton label="Clear formatting" onClick={() => run(() => editor.chain().focus().unsetAllMarks().clearNodes().run())}><Code size={16} /></ToolButton>
        <div className="toolbar-fill" />
        <button className="more-tools" title="More tools" onClick={() => setShowInsert(!showInsert)}><MoreHorizontal size={18} /></button>
      </div>

      <main className="writer-workspace">
        <div className="writer-ruler"><span>1 in</span><span>2 in</span><span>3 in</span><span>4 in</span><span>5 in</span><span>6 in</span></div>
        <div className="paper-wrap">
          <article className="document-page">
            <EditorContent editor={editor} />
          </article>
        </div>
      </main>

      <footer className="writer-statusbar">
        <span>{wordCount.toLocaleString()} words</span><span className="status-separator">·</span><span>English (US)</span><span className="status-spacer" /><span>100%</span><span className="status-separator">·</span><span>Page layout</span>
      </footer>

      <input ref={importRef} className="visually-hidden" type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={event => handleImport(event.target.files?.[0])} />
      <input id="writer-image-input" className="visually-hidden" type="file" accept="image/*" onChange={event => handleImage(event.target.files?.[0])} />
    </div>
  )
}
