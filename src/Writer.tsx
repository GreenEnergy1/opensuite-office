import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import { Extension, Mark, Node, mergeAttributes } from '@tiptap/core'
import type { JSONContent } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import { TableKit } from '@tiptap/extension-table'
import Image from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import UnderlineExtension from '@tiptap/extension-underline'
import { Button } from '@astryxdesign/core/Button'
import { Pagination } from 'tiptap-a4-pagination'
import 'tiptap-a4-pagination/styles.css'
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowLeft, Bold, Check,
  ChevronDown, Code, Download, FileUp, Highlighter, ImagePlus, Italic, Link2,
  List, ListOrdered, MoreHorizontal, Printer, FileText, Redo2, Save,
  Strikethrough, Table2, Underline, Undo2, Plus, FileDown, Search, MessageSquare,
  Share2, ZoomIn, ZoomOut, Scissors, Copy, Clipboard
} from 'lucide-react'

const STORAGE_KEY = 'opensuite.writer.document.v1'
const DEFAULT_TITLE = 'Untitled document'
type PaperSize = 'A3' | 'A4' | 'A5' | 'A6' | 'Letter' | 'Legal' | 'Tabloid' | 'Executive' | 'Custom'
type PageSettings = { size: PaperSize; orientation: 'portrait' | 'landscape'; width: number; height: number; marginTop: number; marginRight: number; marginBottom: number; marginLeft: number; pageColor: string; backgroundImage: string; watermark: string; watermarkOpacity: number; caption: string }
const PAGE_DIMENSIONS: Record<Exclude<PaperSize, 'Custom'>, [number, number]> = {
  A3: [297, 420], A4: [210, 297], A5: [148, 210], A6: [105, 148],
  Letter: [215.9, 279.4], Legal: [215.9, 355.6], Tabloid: [279.4, 431.8], Executive: [184.15, 266.7],
}
const DEFAULT_PAGE_SETTINGS: PageSettings = { size: 'Letter', orientation: 'portrait', width: 215.9, height: 279.4, marginTop: 25.4, marginRight: 25.4, marginBottom: 25.4, marginLeft: 25.4, pageColor: '#ffffff', backgroundImage: '', watermark: '', watermarkOpacity: 0.12, caption: '' }
function readPageSettings(): PageSettings {
  try { return { ...DEFAULT_PAGE_SETTINGS, ...JSON.parse(localStorage.getItem('opensuite.writer.page-settings.v1') || '{}') } }
  catch { return DEFAULT_PAGE_SETTINGS }
}

function escapeSvgText(value: string) {
  return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]!)
}

function escapeCssString(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]/g, ' ')
}

function pageSvgData(svg: string) {
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

function makePageLayout(settings: PageSettings) {
  const widthMm = settings.orientation === 'portrait' ? settings.width : settings.height
  const heightMm = settings.orientation === 'portrait' ? settings.height : settings.width
  const px = (mm: number) => Math.round(mm * 96 / 25.4)
  const top = px(settings.marginTop)
  const bottom = px(settings.marginBottom)
  const pageWidth = px(widthMm)
  const pageHeight = px(heightMm)
  return { contentHeight: px(heightMm - settings.marginTop - settings.marginBottom), marginTop: top, marginBottom: bottom, gap: 24, pageWidth, pageHeight }
}

const FontFamilyMark = Mark.create({
  name: 'fontFamily',
  addAttributes() { return { fontFamily: { default: null, parseHTML: element => element.style.fontFamily || null, renderHTML: attrs => attrs.fontFamily ? { style: `font-family: ${attrs.fontFamily}` } : {} } } },
  parseHTML() { return [{ tag: 'span[style*=font-family]' }] },
  renderHTML({ HTMLAttributes }) { return ['span', HTMLAttributes, 0] },
})
const FontSizeMark = Mark.create({
  name: 'fontSize',
  addAttributes() { return { fontSize: { default: null, parseHTML: element => element.style.fontSize || null, renderHTML: attrs => attrs.fontSize ? { style: `font-size: ${attrs.fontSize}` } : {} } } },
  parseHTML() { return [{ tag: 'span[style*=font-size]' }] },
  renderHTML({ HTMLAttributes }) { return ['span', HTMLAttributes, 0] },
})
const TextColorMark = Mark.create({
  name: 'textColor',
  addAttributes() { return { color: { default: null, parseHTML: element => element.style.color || null, renderHTML: attrs => attrs.color ? { style: `color: ${attrs.color}` } : {} } } },
  parseHTML() { return [{ tag: 'span[style*=color]' }] },
  renderHTML({ HTMLAttributes }) { return ['span', HTMLAttributes, 0] },
})
const ParagraphSpacing = Extension.create({
  name: 'paragraphSpacing',
  addGlobalAttributes() {
    return [{ types: ['paragraph', 'heading'], attributes: {
      paragraphSpacing: {
        default: '11pt',
        parseHTML: element => element.getAttribute('data-paragraph-spacing') || '11pt',
        renderHTML: attrs => ({ 'data-paragraph-spacing': attrs.paragraphSpacing, style: `margin-bottom: ${attrs.paragraphSpacing}` }),
      },
    } }]
  },
})
const ListStyleAttributes = Extension.create({
  name: 'writerListStyle',
  addGlobalAttributes() {
    return [{
      types: ['bulletList', 'orderedList'],
      attributes: {
        listStyleType: {
          default: null,
          parseHTML: element => element.getAttribute('data-list-style') || null,
          renderHTML: attrs => attrs.listStyleType
            ? { 'data-list-style': attrs.listStyleType, style: `list-style-type: ${attrs.listStyleType}` }
            : {},
        },
      },
    }]
  },
})

const PageBreak = Node.create({
  name: 'pageBreak', group: 'block', atom: true, selectable: true,
  parseHTML() { return [{ tag: 'div[data-writer-page-break]' }] },
  renderHTML() { return ['div', { 'data-writer-page-break': 'true', class: 'writer-page-break', contenteditable: 'false' }, ['span', {}, 'Page break']] },
})

const BookmarkNode = Node.create({
  name: 'writerBookmark', group: 'inline', inline: true, atom: true, selectable: true,
  addAttributes() { return { id: { default: null }, label: { default: 'Bookmark' } } },
  parseHTML() { return [{ tag: 'span[data-writer-bookmark]' }] },
  renderHTML({ HTMLAttributes }) { return ['span', { ...HTMLAttributes, 'data-writer-bookmark': 'true', class: 'writer-bookmark-anchor', contenteditable: 'false' }, `◆ ${HTMLAttributes.label || 'Bookmark'}`] },
})

const WriterImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: '100%',
        parseHTML: element => element.getAttribute('data-image-width') || element.getAttribute('width') || element.style.width || '100%',
        renderHTML: attrs => ({ 'data-image-width': attrs.width }),
      },
      alignment: {
        default: 'center',
        parseHTML: element => element.getAttribute('data-alignment') || 'center',
        renderHTML: attrs => ({ 'data-alignment': attrs.alignment }),
      },
      caption: {
        default: '',
        parseHTML: element => element.querySelector('figcaption')?.textContent || element.getAttribute('data-caption') || '',
        renderHTML: attrs => attrs.caption ? { 'data-caption': attrs.caption } : {},
      },
    }
  },
  parseHTML() {
    return [
      {
        tag: 'figure[data-writer-image]',
        getAttrs: element => {
          const figure = element as HTMLElement
          const image = figure.querySelector('img')
          if (!image) return false
          return {
            src: image.getAttribute('src'),
            alt: image.getAttribute('alt'),
            title: image.getAttribute('title'),
            width: figure.getAttribute('data-image-width') || figure.style.width || '100%',
            alignment: figure.getAttribute('data-alignment') || 'center',
            caption: figure.querySelector('figcaption')?.textContent || '',
          }
        },
      },
      ...(this.parent?.() || []),
    ]
  },
  renderHTML({ HTMLAttributes }) {
    const imageAttributes = { ...HTMLAttributes }
    const width = String(imageAttributes['data-image-width'] || '100%')
    const alignment = String(imageAttributes['data-alignment'] || 'center')
    const caption = String(imageAttributes['data-caption'] || '')
    delete imageAttributes['data-image-width']
    delete imageAttributes['data-alignment']
    delete imageAttributes['data-caption']
    const float = alignment === 'left' || alignment === 'right' ? alignment : 'none'
    const margin = alignment === 'center' ? '12px auto' : alignment === 'right' ? '8px 0 8px 12px' : '8px 12px 8px 0'
    return [
      'figure',
      {
        'data-writer-image': 'true',
        'data-image-width': width,
        'data-alignment': alignment,
        class: 'writer-image-figure',
        style: `width: ${width}; max-width: 100%; float: ${float}; margin: ${margin};`,
      },
      ['img', mergeAttributes(this.options.HTMLAttributes, imageAttributes, { style: 'display: block; width: 100%; height: auto;' })],
      ...(caption ? [['figcaption', {}, caption]] : []),
    ]
  },
})

const writerExtensions = [
  StarterKit.configure({ link: false, underline: false }),
  Link.configure({ openOnClick: false }),
  UnderlineExtension,
  WriterImage.configure({ allowBase64: true }),
  Placeholder.configure({ placeholder: 'Start writing your document…' }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  Highlight,
  FontFamilyMark, FontSizeMark, TextColorMark, ParagraphSpacing, ListStyleAttributes, PageBreak, BookmarkNode,
  TableKit.configure({ table: { resizable: true } }),
  Pagination.configure({ pageSelector: '.document-page' }),
]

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
  const [pageCount, setPageCount] = useState(1)
  const [pageSettings, setPageSettings] = useState<PageSettings>(readPageSettings)
  const [showNavigation, setShowNavigation] = useState(false)
  const [navigationTab, setNavigationTab] = useState<'outline' | 'bookmarks' | 'pages' | 'find'>('outline')
  const [findQuery, setFindQuery] = useState('')
  const [replaceQuery, setReplaceQuery] = useState('')
  const pageImageRef = useRef<HTMLInputElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef(title)
  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [selectionToolbar, setSelectionToolbar] = useState<{ top: number; left: number } | null>(null)
  const [formatPainter, setFormatPainter] = useState<Record<string, unknown> | null>(null)
  const [showTemplatePicker, setShowTemplatePicker] = useState(false)
  const [zoom, setZoom] = useState(100)
  const importRef = useRef<HTMLInputElement>(null)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const editor = useEditor({
    extensions: writerExtensions,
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

  useEffect(() => {
    if (!editor) return
    const updateSelectionToolbar = () => {
      const { from, to, empty } = editor.state.selection
      if (empty || !editor.isFocused) { setSelectionToolbar(null); return }
      const start = editor.view.coordsAtPos(from)
      const end = editor.view.coordsAtPos(to)
      setSelectionToolbar({ top: Math.max(8, start.top - 48), left: Math.max(8, (start.left + end.left) / 2) })
    }
    editor.on('selectionUpdate', updateSelectionToolbar)
    editor.on('focus', updateSelectionToolbar)
    editor.on('blur', () => setSelectionToolbar(null))
    return () => { editor.off('selectionUpdate', updateSelectionToolbar); editor.off('focus', updateSelectionToolbar) }
  }, [editor])

  const pageLayout = useMemo(() => makePageLayout(pageSettings), [pageSettings])

  const pageArtwork = useMemo(() => {
    const width = pageLayout.pageWidth
    const height = pageLayout.pageHeight
    const pitch = height + pageLayout.gap
    const layers: string[] = []
    const sizes: string[] = []

    if (pageSettings.caption.trim()) {
      const footerY = height - Math.max(12, pageSettings.marginBottom * 96 / 25.4 / 2)
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${pitch}" viewBox="0 0 ${width} ${pitch}"><path d="M ${pageSettings.marginLeft * 96 / 25.4} ${footerY - 13} H ${width - pageSettings.marginRight * 96 / 25.4}" stroke="#d8d8dc" stroke-width="1"/><text x="${width / 2}" y="${footerY + 3}" text-anchor="middle" font-family="Arial,sans-serif" font-size="10" fill="#777">${escapeSvgText(pageSettings.caption)}</text></svg>`
      layers.push(pageSvgData(svg))
      sizes.push(`${width}px ${pitch}px`)
    }

    if (pageSettings.watermark.trim()) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${pitch}" viewBox="0 0 ${width} ${pitch}"><text x="50%" y="${height / 2}" text-anchor="middle" dominant-baseline="middle" transform="rotate(-32 ${width / 2} ${height / 2})" font-family="Arial,sans-serif" font-size="${Math.min(92, width * 0.12)}" font-weight="700" letter-spacing="5" fill="#777" fill-opacity="${pageSettings.watermarkOpacity}">${escapeSvgText(pageSettings.watermark)}</text></svg>`
      layers.push(pageSvgData(svg))
      sizes.push(`${width}px ${pitch}px`)
    }

    if (pageSettings.backgroundImage) {
      layers.push(`url("${pageSettings.backgroundImage}")`)
      sizes.push(`100% ${pitch}px`)
    }

    return { image: layers.length ? layers.join(', ') : undefined, size: sizes.join(', ') }
  }, [pageLayout, pageSettings.caption, pageSettings.marginBottom, pageSettings.marginLeft, pageSettings.marginRight, pageSettings.watermark, pageSettings.watermarkOpacity, pageSettings.backgroundImage])

  useEffect(() => {
    if (!editor) return
    editor.commands.setPageLayout(pageLayout)
    const syncPageCount = () => setPageCount(editor.storage.pagination.pageCount)
    editor.on('transaction', syncPageCount)
    syncPageCount()
    return () => { editor.off('transaction', syncPageCount) }
  }, [editor, pageLayout])
  useEffect(() => {
    try { localStorage.setItem('opensuite.writer.page-settings.v1', JSON.stringify(pageSettings)) } catch { /* Settings remain active for this session. */ }
  }, [pageSettings])

  useEffect(() => { titleRef.current = title }, [title])

  useEffect(() => {
    if (!editor) return
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ title, content: editor.getJSON(), updatedAt: Date.now() }))
        setSaveState('saved')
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
      const mammothModule = await import('mammoth/mammoth.browser')
      const converter = mammothModule.default.convertToHtml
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

  const setSelectedImageLayout = (patch: { width?: string; alignment?: string }) => {
    if (editor.isActive('image')) editor.chain().focus().updateAttributes('image', patch).run()
  }

  const addImageCaption = () => {
    if (!editor.isActive('image')) { alert('Select an image first.'); return }
    const caption = window.prompt('Image caption')
    if (caption === null) return
    editor.chain().focus().updateAttributes('image', { caption: caption.trim() }).run()
  }

  const saveNow = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ title, content: editor?.getJSON(), updatedAt: Date.now() }))
      setSaveState('saved')
    } catch { setSaveState('unsaved') }
  }

  const createNewDocument = () => {
    if (!editor || !window.confirm('Start a new blank document? Export your current document first if you want to keep a separate copy.')) return
    editor.commands.setContent({ type: 'doc', content: [{ type: 'paragraph' }] })
    setTitle(DEFAULT_TITLE)
    setWordCount(0)
    setOpenMenu(null)
  }

  const updatePageSettings = (patch: Partial<PageSettings>) => setPageSettings(current => {
    const next = { ...current, ...patch }
    if (patch.size && patch.size !== 'Custom') { const [w, h] = PAGE_DIMENSIONS[patch.size]; next.width = w; next.height = h }
    return next
  })

  const handlePageBackground = (file?: File) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => { if (typeof reader.result === 'string') updatePageSettings({ backgroundImage: reader.result }) }
    reader.readAsDataURL(file)
  }

  const findInDocument = () => {
    if (!findQuery.trim()) return
    const query = findQuery.toLocaleLowerCase()
    const { to } = editor.state.selection
    const matches: { from: number; to: number }[] = []
    editor.state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return
      let offset = 0
      while (true) {
        const index = node.text.toLocaleLowerCase().indexOf(query, offset)
        if (index < 0) break
        matches.push({ from: pos + index, to: pos + index + query.length })
        offset = index + Math.max(1, query.length)
      }
    })
    const next = matches.find(match => match.from >= to) || matches[0]
    if (next) editor.chain().focus().setTextSelection(next).scrollIntoView().run()
    else alert('No match found in this document.')
  }

  const replaceCurrent = () => {
    if (!findQuery.trim()) return
    const { from, to } = editor.state.selection
    const selected = editor.state.doc.textBetween(from, to, '')
    if (selected.toLocaleLowerCase() !== findQuery.toLocaleLowerCase()) { findInDocument(); return }
    editor.chain().focus().insertContentAt({ from, to }, replaceQuery).run()
  }

  const replaceAll = () => {
    if (!findQuery.trim()) return
    const query = findQuery.toLocaleLowerCase()
    const replacements: { from: number; to: number }[] = []
    editor.state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return
      let offset = 0
      while (true) {
        const index = node.text.toLocaleLowerCase().indexOf(query, offset)
        if (index < 0) break
        replacements.push({ from: pos + index, to: pos + index + query.length })
        offset = index + Math.max(1, query.length)
      }
    })
    if (!replacements.length) { alert('No matches found in this document.'); return }
    const transaction = editor.state.tr
    for (const match of replacements.reverse()) transaction.insertText(replaceQuery, match.from, match.to)
    editor.view.dispatch(transaction)
  }

  const addBookmark = () => {
    const label = window.prompt('Name this bookmark', 'Bookmark')
    if (!label?.trim()) return
    editor.chain().focus().insertContent({ type: 'writerBookmark', attrs: { id: `bookmark-${Date.now()}`, label: label.trim() } }).run()
  }

  const getBookmarks = () => {
    const bookmarks: { id: string; label: string; pos: number }[] = []
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'writerBookmark') bookmarks.push({ id: String(node.attrs.id || pos), label: String(node.attrs.label || 'Bookmark'), pos })
    })
    return bookmarks
  }

  const copyTextFormat = () => {
    const { from } = editor.state.selection
    const marks = editor.state.doc.resolve(from).marks()
    const copied: Record<string, unknown> = {}
    for (const mark of marks) copied[mark.type.name] = { ...mark.attrs }
    setFormatPainter(copied)
  }

  const applyTextFormat = () => {
    const { empty } = editor.state.selection
    if (!formatPainter || empty) return
    let chain = editor.chain().focus()
    for (const [name, attrs] of Object.entries(formatPainter)) chain = chain.setMark(name, attrs as Record<string, unknown>)
    chain.run()
    setFormatPainter(null)
  }

  useEffect(() => {
    if (!editor) return
    const handleWriterShortcuts = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select')) return
      const mod = event.ctrlKey || event.metaKey
      if (!mod) return
      const key = event.key.toLowerCase()

      if (key === 'f' && !event.shiftKey && !event.altKey) {
        event.preventDefault()
        setShowNavigation(true)
        setNavigationTab('find')
      } else if (key === 'h' && !event.shiftKey && !event.altKey) {
        event.preventDefault()
        setShowNavigation(true)
        setNavigationTab('find')
      } else if (event.shiftKey && key === '7') {
        event.preventDefault()
        editor.chain().focus().toggleOrderedList().run()
      } else if (event.shiftKey && key === '8') {
        event.preventDefault()
        editor.chain().focus().toggleBulletList().run()
      } else if (event.altKey && !event.shiftKey && key === 'c') {
        event.preventDefault()
        copyTextFormat()
      } else if (event.altKey && !event.shiftKey && key === 'v') {
        event.preventDefault()
        applyTextFormat()
      } else if (event.shiftKey && key === 'l') {
        event.preventDefault()
        editor.chain().focus().setTextAlign('left').run()
      } else if (event.shiftKey && key === 'e') {
        event.preventDefault()
        editor.chain().focus().setTextAlign('center').run()
      } else if (event.shiftKey && key === 'r') {
        event.preventDefault()
        editor.chain().focus().setTextAlign('right').run()
      } else if (event.shiftKey && key === 'j') {
        event.preventDefault()
        editor.chain().focus().setTextAlign('justify').run()
      }
    }
    window.addEventListener('keydown', handleWriterShortcuts)
    return () => window.removeEventListener('keydown', handleWriterShortcuts)
  }, [editor, formatPainter])

  const insertTemplate = (choice?: string) => {
    if (!choice) {
      setShowTemplatePicker(true)
      setOpenMenu(null)
      return
    }
    const templates: Record<string, { title: string; content: JSONContent }> = {
      '1': { title: 'Letter', content: { type: 'doc', content: [
        { type: 'paragraph', content: [{ type: 'text', text: '[Your name]' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Your address] · [Email] · [Phone]' }] },
        { type: 'paragraph' },
        { type: 'paragraph', content: [{ type: 'text', text: '[Date]' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Recipient name]' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Recipient address]' }] },
        { type: 'paragraph' },
        { type: 'paragraph', content: [{ type: 'text', text: 'Dear [Recipient],' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Write your opening paragraph. State the purpose of this letter clearly.]' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Add supporting details in the next paragraph.]' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Yours sincerely,' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Your name]' }] },
      ] } },
      '2': { title: 'Report', content: { type: 'doc', content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: '[Report title]' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Prepared by: [Name]  ·  Date: [Date]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Executive summary' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Summarise the purpose, key findings and recommendations.]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Introduction' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Set out the background and objectives.]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Findings' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Present evidence, observations and analysis.]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Recommendations' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[List practical next steps.]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Conclusion' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Summarise the main message.]' }] },
      ] } },
      '3': { title: 'Essay', content: { type: 'doc', content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: '[Essay title]' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Name: [Your name]  ·  Class: [Class]  ·  Date: [Date]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Introduction' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Introduce the topic, provide context and state your thesis.]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Main argument' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Develop your first point with evidence and explanation.]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Further discussion' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Develop another point and consider other perspectives.]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Conclusion' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Bring the argument together and restate your central insight.]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'References' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Add sources using the required citation style.]' }] },
      ] } },
      '4': { title: 'CV', content: { type: 'doc', content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: '[Your full name]' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[City] · [Phone] · [Email] · [Portfolio / LinkedIn]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Profile' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[A concise summary of your skills, experience and goals.]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Education' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Institution] — [Qualification] — [Dates]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Experience' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Role / project] — [Organisation] — [Dates]' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Describe measurable achievements and responsibilities.]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Skills' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Technical skills] · [Communication] · [Languages]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Projects and achievements' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Relevant projects, awards, volunteering or certifications.]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'References' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Available on request.' }] },
      ] } },
      '5': { title: 'Meeting notes', content: { type: 'doc', content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Meeting notes' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Meeting: [Title]  ·  Date: [Date]  ·  Time: [Time]' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Attendees: [Names]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Agenda' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[List the topics to cover.]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Discussion' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Capture key points and decisions.]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Action items' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Task] — [Owner] — [Due date]' }] },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Next meeting' }] },
        { type: 'paragraph', content: [{ type: 'text', text: '[Date, time and location]' }] },
      ] } },
    }
    const selected = templates[choice.trim()]
    if (!selected) { alert('Choose a number from 1 to 5.'); return }
    if (!window.confirm('Replace the current document with the ' + selected.title + ' template? Export your current work first if you need a separate copy.')) return
    editor.commands.setContent(selected.content)
    setTitle(selected.title)
    setOpenMenu(null)
    setShowTemplatePicker(false)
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
          <button className="writer-quiet-button" title="Comments are planned for a future collaboration release" onClick={() => alert("Comments will arrive with cloud collaboration. This version saves locally in your browser.")}><MessageSquare size={15} /><span>Comments</span></button>
          <button className="writer-quiet-button" title="Sharing requires an account and cloud storage" onClick={() => alert("Online sharing is not connected yet. Your document is currently stored only in this browser.")}><Share2 size={15} /><span>Share</span></button>
          <button className="writer-quiet-button" onClick={() => window.print()}><Printer size={15} /><span>Print</span></button>
          <Button className="writer-export-button apple-export-button" label="Export DOCX" variant="primary" size="md" icon={<Download size={15} />} onClick={() => exportDocx(editor.getJSON(), title).catch(error => { console.error(error); alert('DOCX export failed.') })} />
        </div>
      </header>

      <div className="writer-menu-row">
        {[
          { name: 'File', items: [
            { label: 'New document', icon: Plus, action: createNewDocument },
            { label: 'Use a document template', icon: FileText, action: insertTemplate },
            { label: 'Import Word document', icon: FileUp, action: () => importRef.current?.click() },
            { label: 'Download as Word (.docx)', icon: FileDown, action: () => exportDocx(editor.getJSON(), title).catch(() => alert('DOCX export failed.')) },
            { label: 'Print', icon: Printer, action: () => window.print() },
            { label: 'Save now', icon: Save, action: saveNow },
          ] },
          { name: 'Edit', items: [
            { label: 'Undo', icon: Undo2, action: () => editor.chain().focus().undo().run() },
            { label: 'Redo', icon: Redo2, action: () => editor.chain().focus().redo().run() },
            { label: 'Cut', icon: Scissors, action: () => document.execCommand('cut') },
            { label: 'Copy', icon: Copy, action: () => document.execCommand('copy') },
            { label: 'Paste', icon: Clipboard, action: async () => { try { const value = await navigator.clipboard.readText(); editor.chain().focus().insertContent(value).run() } catch { alert('Clipboard access was blocked. Use Ctrl+V instead.') } } },
            { label: 'Select all', icon: Search, action: () => editor.chain().focus().selectAll().run() },
          ] },
          { name: 'Insert', items: [
            { label: 'Add bookmark', icon: Plus, action: addBookmark },
            { label: 'Table (3 × 3)', icon: Table2, action: () => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
            { label: 'Add row below', icon: Plus, action: () => editor.chain().focus().addRowAfter().run() },
            { label: 'Add column right', icon: Plus, action: () => editor.chain().focus().addColumnAfter().run() },
            { label: 'Delete table', icon: Table2, action: () => editor.chain().focus().deleteTable().run() },
            { label: 'Image', icon: ImagePlus, action: () => document.getElementById('writer-image-input')?.click() },
            { label: 'Import Word document', icon: FileUp, action: () => importRef.current?.click() },
            { label: 'Page break', icon: FileText, action: () => editor.chain().focus().insertContent({ type: 'pageBreak' }).run() },
            { label: 'Link', icon: Link2, action: () => { const href = window.prompt('Enter a link URL'); if (href) editor.chain().focus().setLink({ href }).run() } },
          ] },
          { name: 'Layout', items: [
            { label: 'Page setup and margins', icon: FileText, action: () => { setShowNavigation(true); setNavigationTab('pages') } },
            { label: 'Page background and watermark', icon: ImagePlus, action: () => { setShowNavigation(true); setNavigationTab('pages') } },
          ] },
          { name: 'Format', items: [
            { label: 'Normal text', icon: FileText, action: () => editor.chain().focus().setParagraph().run() },
            { label: 'Heading 1', icon: FileText, action: () => editor.chain().focus().toggleHeading({ level: 1 }).run() },
            { label: 'Heading 2', icon: FileText, action: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
            { label: 'Bulleted list', icon: List, action: () => editor.chain().focus().toggleBulletList().run() },
            { label: 'Numbered list', icon: ListOrdered, action: () => editor.chain().focus().toggleOrderedList().run() },
            { label: 'Clear formatting', icon: Code, action: () => editor.chain().focus().unsetAllMarks().clearNodes().run() },
          ] },
          { name: 'View', items: [
            { label: 'Zoom in', icon: ZoomIn, action: () => setZoom(value => Math.min(150, value + 10)) },
            { label: 'Zoom out', icon: ZoomOut, action: () => setZoom(value => Math.max(60, value - 10)) },
            { label: 'Reset zoom', icon: Search, action: () => setZoom(100) },
            { label: showNavigation ? 'Hide navigation pane' : 'Show navigation pane', icon: Search, action: () => setShowNavigation(value => !value) },
            { label: 'Page layout settings', icon: FileText, action: () => { setShowNavigation(true); setNavigationTab('pages') } },
          ] },
        ].map(menu => <div className="writer-menu-wrap" key={menu.name}>
          <button onClick={() => setOpenMenu(openMenu === menu.name ? null : menu.name)} className={openMenu === menu.name ? 'writer-menu-item active' : 'writer-menu-item'}>{menu.name}{menu.name !== 'Edit' && <ChevronDown size={12} />}</button>
          {openMenu === menu.name && <div className="writer-dropdown">
            {menu.items.map(item => <button key={item.label} onClick={() => { item.action(); setOpenMenu(null) }}><item.icon size={14} />{item.label}</button>)}
          </div>}
        </div>)}
        <div className="writer-menu-spacer" />
        <span className="writer-mode-label">{zoom}%</span>
      </div>

      {selectionToolbar && <div className="writer-selection-toolbar" style={{ top: selectionToolbar.top, left: selectionToolbar.left }} onMouseDown={event => event.preventDefault()} role="toolbar" aria-label="Selection formatting">
        <button title="Bold" onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={14}/></button>
        <button title="Italic" onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={14}/></button>
        <button title="Underline" onClick={() => editor.chain().focus().toggleUnderline().run()}><Underline size={14}/></button>
        <button title="Highlight" onClick={() => editor.chain().focus().toggleHighlight().run()}><Highlighter size={14}/></button>
        <span/>
        <button title={formatPainter ? 'Apply copied formatting to selection' : 'Copy text formatting'} className={formatPainter ? 'is-active' : ''} onClick={formatPainter ? applyTextFormat : copyTextFormat}><Clipboard size={14}/></button>
      </div>}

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
        <select className="format-select font-family-select" aria-label="Font family" defaultValue="Arial" onChange={event => editor.chain().focus().setMark('fontFamily', { fontFamily: event.target.value }).run()}>
          <option value="Arial">Arial</option><option value="Georgia">Georgia</option><option value="Times New Roman">Times New Roman</option><option value="Verdana">Verdana</option><option value="Courier New">Courier New</option><option value="Trebuchet MS">Trebuchet MS</option>
        </select>
        <select className="format-select font-size-select" aria-label="Font size" defaultValue="11pt" onChange={event => editor.chain().focus().setMark('fontSize', { fontSize: event.target.value }).run()}>
          {['8pt','9pt','10pt','11pt','12pt','14pt','16pt','18pt','20pt','24pt','28pt','32pt','36pt','48pt','72pt'].map(size => <option key={size} value={size}>{size}</option>)}
        </select>
        <label className="color-control" title="Text colour"><span>A</span><input aria-label="Text colour" type="color" defaultValue="#202124" onChange={event => editor.chain().focus().setMark('textColor', { color: event.target.value }).run()} /></label>
        <select className="format-select spacing-select" aria-label="Paragraph spacing" defaultValue="11pt" onChange={event => editor.chain().focus().updateAttributes(editor.isActive('heading') ? 'heading' : 'paragraph', { paragraphSpacing: event.target.value }).run()}>
          <option value="4pt">Tight spacing</option><option value="8pt">Compact spacing</option><option value="11pt">Normal spacing</option><option value="18pt">Relaxed spacing</option><option value="24pt">Wide spacing</option>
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
        <select
          className="format-select spacing-select"
          aria-label="List marker style"
          title="List marker style"
          disabled={!editor.isActive('bulletList') && !editor.isActive('orderedList')}
          value={editor.isActive('bulletList')
            ? (editor.getAttributes('bulletList').listStyleType || 'disc')
            : (editor.getAttributes('orderedList').listStyleType || 'decimal')}
          onChange={event => {
            const listType = editor.isActive('bulletList') ? 'bulletList' : 'orderedList'
            editor.chain().focus().updateAttributes(listType, { listStyleType: event.target.value }).run()
          }}
        >
          <option value="disc">• Bullets</option><option value="circle">○ Bullets</option><option value="square">▪ Bullets</option>
          <option value="decimal">1, 2, 3</option><option value="lower-alpha">a, b, c</option><option value="upper-alpha">A, B, C</option>
          <option value="lower-roman">i, ii, iii</option><option value="upper-roman">I, II, III</option>
        </select>
        <ToolButton label="Decrease list indent" disabled={!editor.isActive('listItem')} onClick={() => run(() => editor.chain().focus().liftListItem('listItem').run())}><ChevronDown size={16} /></ToolButton>
        <ToolButton label="Increase list indent" disabled={!editor.isActive('listItem')} onClick={() => run(() => editor.chain().focus().sinkListItem('listItem').run())}><ChevronDown size={16} style={{ transform: 'rotate(-90deg)' }} /></ToolButton>
        <ToolButton label="Insert page break" onClick={() => run(() => editor.chain().focus().insertContent({ type: "pageBreak" }).run())}><FileText size={16} /></ToolButton>
        <ToolButton label="Insert table" onClick={() => run(() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}><Table2 size={16} /></ToolButton>
        <ToolButton label="Add table row" disabled={!editor.isActive('table')} onClick={() => run(() => editor.chain().focus().addRowAfter().run())}><Plus size={15}/></ToolButton>
        <ToolButton label="Add table column" disabled={!editor.isActive('table')} onClick={() => run(() => editor.chain().focus().addColumnAfter().run())}><Plus size={15} /></ToolButton>
        <ToolButton label="Delete table" disabled={!editor.isActive('table')} onClick={() => run(() => editor.chain().focus().deleteTable().run())}><Table2 size={15}/></ToolButton>
        <ToolButton label="Delete row" disabled={!editor.isActive('table')} onClick={() => run(() => editor.chain().focus().deleteRow().run())}><Table2 size={15}/></ToolButton>
        <ToolButton label="Delete column" disabled={!editor.isActive('table')} onClick={() => run(() => editor.chain().focus().deleteColumn().run())}><Table2 size={15}/></ToolButton>
        <ToolButton label="Merge cells" disabled={!editor.isActive('table')} onClick={() => run(() => editor.chain().focus().mergeCells().run())}><Table2 size={15}/></ToolButton>
        <ToolButton label="Split cell" disabled={!editor.isActive('table')} onClick={() => run(() => editor.chain().focus().splitCell().run())}><Table2 size={15}/></ToolButton>
        <ToolButton label="Toggle header row" disabled={!editor.isActive('table')} onClick={() => run(() => editor.chain().focus().toggleHeaderRow().run())}><Table2 size={15}/></ToolButton>
        <span className="toolbar-divider" />
        <select className="format-select" aria-label="Selected image width" disabled={!editor.isActive('image')} value={editor.getAttributes('image').width || '100%'} onChange={event => setSelectedImageLayout({ width: event.target.value })}><option value="25%">Image 25%</option><option value="50%">Image 50%</option><option value="75%">Image 75%</option><option value="100%">Image 100%</option></select>
        <select className="format-select" aria-label="Image alignment" disabled={!editor.isActive('image')} value={editor.getAttributes('image').alignment || 'center'} onChange={event => setSelectedImageLayout({ alignment: event.target.value })}><option value="left">Float left</option><option value="center">Center</option><option value="right">Float right</option></select>
        <ToolButton label="Add image caption" disabled={!editor.isActive('image')} onClick={addImageCaption}><FileText size={15}/></ToolButton>
        <ToolButton label="Add link" active={editor.isActive('link')} onClick={() => {
          const href = window.prompt('Enter a link URL')
          if (href) editor.chain().focus().setLink({ href }).run()
        }}><Link2 size={16} /></ToolButton>
        <ToolButton label="Clear formatting" onClick={() => run(() => editor.chain().focus().unsetAllMarks().clearNodes().run())}><Code size={16} /></ToolButton>
        <div className="toolbar-fill" />
        <button className="more-tools" title="More tools" onClick={() => setOpenMenu(openMenu === "Insert" ? null : "Insert")}><MoreHorizontal size={18} /></button>
      </div>

      <main className="writer-workspace">
        {showNavigation && <aside className="writer-navigation">
          <div className="writer-nav-head"><strong>Navigation</strong><button onClick={() => setShowNavigation(false)} aria-label="Close navigation">×</button></div>
          <div className="writer-nav-tabs">
            <button className={navigationTab === 'outline' ? 'active' : ''} onClick={() => setNavigationTab('outline')}>Outline</button>
            <button className={navigationTab === 'bookmarks' ? 'active' : ''} onClick={() => setNavigationTab('bookmarks')}>Marks</button>
            <button className={navigationTab === 'pages' ? 'active' : ''} onClick={() => setNavigationTab('pages')}>Page setup</button>
            <button className={navigationTab === 'find' ? 'active' : ''} onClick={() => setNavigationTab('find')}>Find</button>
          </div>
          {navigationTab === 'outline' && <div className="writer-nav-content">
            {(() => { const headings: { text: string; level: number; pos: number }[] = []; editor.state.doc.descendants((node, pos) => { if (node.type.name === 'heading') headings.push({ text: node.textContent || 'Untitled heading', level: Number(node.attrs.level || 1), pos }) }); return headings.length ? headings.map((item, index) => <button className="writer-outline-link" key={index} style={{ paddingLeft: 10 + (item.level - 1) * 13 }} onClick={() => editor.chain().focus().setTextSelection(Math.min(item.pos + 1, editor.state.doc.content.size)).run()}>{item.text}</button>) : <p className="writer-nav-empty">Add headings to build your document outline.</p> })()}
          </div>}
          {navigationTab === 'bookmarks' && <div className="writer-nav-content">{getBookmarks().map(item => <button className="writer-outline-link" key={item.id} onClick={() => editor.chain().focus().setTextSelection(Math.min(item.pos + 1, editor.state.doc.content.size)).scrollIntoView().run()}>{item.label}</button>)}{getBookmarks().length === 0 && <p className="writer-nav-empty">Add bookmarks from Insert → Add bookmark to jump back to important places.</p>}</div>}
          {navigationTab === 'pages' && <div className="writer-nav-content writer-page-settings">
            <label>Paper size<select value={pageSettings.size} onChange={e => updatePageSettings({ size: e.target.value as PaperSize })}>{Object.keys(PAGE_DIMENSIONS).map(size => <option key={size}>{size}</option>)}<option value="Custom">Custom</option></select></label>
            {pageSettings.size === 'Custom' && <div className="writer-setting-grid"><label>Width (mm)<input type="number" min="50" max="1000" value={pageSettings.width} onChange={e => updatePageSettings({ width: Number(e.target.value) || 50 })}/></label><label>Height (mm)<input type="number" min="50" max="1000" value={pageSettings.height} onChange={e => updatePageSettings({ height: Number(e.target.value) || 50 })}/></label></div>}
            <label>Orientation<select value={pageSettings.orientation} onChange={e => updatePageSettings({ orientation: e.target.value as PageSettings['orientation'] })}><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
            <strong className="writer-setting-heading">Pages</strong>
            <div className="writer-page-thumbnails">{Array.from({length:pageCount},(_,index)=><button key={index} onClick={()=>{const canvas=canvasRef.current;const rulerHeight=canvas?.querySelector('.writer-ruler')?.getBoundingClientRect().height??0;canvas?.scrollTo({top:rulerHeight+9+index*(pageLayout.pageHeight+pageLayout.gap)*zoom/100,behavior:'smooth'})}}><span className="writer-page-thumb"/><small>Page {index+1}</small></button>)}</div>
            <strong className="writer-setting-heading">Margins (mm)</strong>
            <div className="writer-setting-grid">{(['marginTop','marginRight','marginBottom','marginLeft'] as const).map(key => <label key={key}>{({marginTop:'Top',marginRight:'Right',marginBottom:'Bottom',marginLeft:'Left'})[key]}<input type="number" min="0" max="100" step="0.5" value={pageSettings[key]} onChange={e => updatePageSettings({ [key]: Math.max(0, Number(e.target.value) || 0) })}/></label>)}</div>
            <div className="writer-margin-presets"><button onClick={() => updatePageSettings({marginTop:25.4,marginRight:25.4,marginBottom:25.4,marginLeft:25.4})}>Normal</button><button onClick={() => updatePageSettings({marginTop:12.7,marginRight:12.7,marginBottom:12.7,marginLeft:12.7})}>Narrow</button><button onClick={() => updatePageSettings({marginTop:25.4,marginRight:50.8,marginBottom:25.4,marginLeft:50.8})}>Wide</button></div>
            <strong className="writer-setting-heading">Page appearance</strong>
            <label>Page colour<input type="color" value={pageSettings.pageColor} onChange={e => updatePageSettings({pageColor:e.target.value})}/></label>
            <button className="writer-setting-button" onClick={() => pageImageRef.current?.click()}>{pageSettings.backgroundImage ? 'Change background image' : 'Add background image'}</button>
            {pageSettings.backgroundImage && <button className="writer-setting-button subtle" onClick={() => updatePageSettings({backgroundImage:''})}>Remove background image</button>}
            <label>Watermark text<input type="text" placeholder="e.g. DRAFT" value={pageSettings.watermark} onChange={e => updatePageSettings({watermark:e.target.value})}/></label>
            <label>Watermark opacity<input type="range" min="0.03" max="0.4" step="0.01" value={pageSettings.watermarkOpacity} onChange={e => updatePageSettings({watermarkOpacity:Number(e.target.value)})}/></label>
            <label>Page caption / footer<input type="text" placeholder="Optional document caption" value={pageSettings.caption} onChange={e => updatePageSettings({caption:e.target.value})}/></label>
          </div>}
          {navigationTab === 'find' && <div className="writer-nav-content"><label className="writer-find-label">Find in document<input value={findQuery} onChange={e => setFindQuery(e.target.value)} onKeyDown={e => { if(e.key === 'Enter') findInDocument() }} placeholder="Search text…"/></label><label className="writer-find-label">Replace with<input value={replaceQuery} onChange={e => setReplaceQuery(e.target.value)} onKeyDown={e => { if(e.key === 'Enter') replaceCurrent() }} placeholder="Replacement text…"/></label><button className="writer-setting-button" onClick={findInDocument}>Find next</button><div className="writer-find-actions"><button className="writer-setting-button" onClick={replaceCurrent}>Replace</button><button className="writer-setting-button" onClick={replaceAll}>Replace all</button></div></div>}
        </aside>}
        <div className="writer-canvas" ref={canvasRef}>
          <div className="writer-ruler" style={{ width: pageLayout.pageWidth, maxWidth: '100%' }}>
            <div className="writer-ruler-scale"><span>0</span>{Array.from({length: Math.max(2, Math.floor((pageLayout.pageWidth / 96) / 1))}, (_, i) => <span key={i}>{i + 1}″</span>)}</div>
            <div className="writer-ruler-margins" style={{ left: (pageSettings.marginLeft / (pageSettings.orientation === 'portrait' ? pageSettings.width : pageSettings.height)) * 100 + '%', right: (pageSettings.marginRight / (pageSettings.orientation === 'portrait' ? pageSettings.width : pageSettings.height)) * 100 + '%' }} />
          </div>
          <div className="paper-wrap">
            <style>{`@page { size: ${pageSettings.orientation === "portrait" ? pageSettings.width : pageSettings.height}mm ${pageSettings.orientation === "portrait" ? pageSettings.height : pageSettings.width}mm; margin: ${pageSettings.marginTop}mm ${pageSettings.marginRight}mm ${pageSettings.marginBottom}mm ${pageSettings.marginLeft}mm; @bottom-center { content: "${escapeCssString(pageSettings.caption)}"; font: 9pt Arial, sans-serif; color: #777; } @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 9pt Arial, sans-serif; color: #777; } } @media print { .document-page { background-size: 100% ${pageLayout.pageHeight}px !important; } .page-break-spacer { display: none !important; height: 0 !important; } .page-break-spacer + * { break-before: page !important; page-break-before: always !important; } .page-break-gap { display: none !important; } }`}</style>
            <article className="document-page" style={{ width: pageLayout.pageWidth, minHeight: pageCount * (pageLayout.pageHeight + pageLayout.gap) - pageLayout.gap, padding: `${pageLayout.marginTop}px ${pageSettings.marginRight * 96 / 25.4}px ${pageLayout.marginBottom}px ${pageSettings.marginLeft * 96 / 25.4}px`, backgroundColor: pageSettings.pageColor, backgroundImage: pageArtwork.image, backgroundSize: pageArtwork.size || undefined, backgroundRepeat: 'repeat-y', backgroundPosition: 'top center', transform: "scale(" + (zoom / 100) + ")", transformOrigin: "top center" }}>
              <EditorContent editor={editor} />
            </article>
          </div>
        </div>
      </main>

      {showTemplatePicker && <div className="writer-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setShowTemplatePicker(false) }}>
        <section className="writer-template-dialog" role="dialog" aria-modal="true" aria-labelledby="writer-template-title">
          <div className="writer-template-heading">
            <div><strong id="writer-template-title">Start with a template</strong><p>Choose a structure and make it your own.</p></div>
            <button type="button" aria-label="Close templates" onClick={() => setShowTemplatePicker(false)}>×</button>
          </div>
          <div className="writer-template-grid">
            <button type="button" className="writer-template-card" onClick={() => insertTemplate('1')}><span className="writer-template-icon"><FileText size={19}/></span><strong>Letter</strong><small>Formal and personal correspondence</small></button>
            <button type="button" className="writer-template-card" onClick={() => insertTemplate('2')}><span className="writer-template-icon"><FileText size={19}/></span><strong>Report</strong><small>Summary, findings and recommendations</small></button>
            <button type="button" className="writer-template-card" onClick={() => insertTemplate('3')}><span className="writer-template-icon"><FileText size={19}/></span><strong>Essay</strong><small>Academic structure with references</small></button>
            <button type="button" className="writer-template-card" onClick={() => insertTemplate('4')}><span className="writer-template-icon"><FileText size={19}/></span><strong>CV / Résumé</strong><small>Profile, education, experience and skills</small></button>
            <button type="button" className="writer-template-card" onClick={() => insertTemplate('5')}><span className="writer-template-icon"><FileText size={19}/></span><strong>Meeting notes</strong><small>Agenda, decisions and action items</small></button>
          </div>
          <p className="writer-template-footnote">Choosing a template replaces the current document. Export your work first if you need to keep a separate copy.</p>
        </section>
      </div>}

      <footer className="writer-statusbar">
        <span>{wordCount.toLocaleString()} words</span><span className="status-separator">·</span><span>{pageCount} {pageCount === 1 ? 'page' : 'pages'}</span><span className="status-separator">·</span><span>English (US)</span><span className="status-spacer" /><span>{zoom}%</span><span className="status-separator">·</span><span>Page layout</span>
      </footer>

      <input ref={importRef} className="visually-hidden" type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={event => handleImport(event.target.files?.[0])} />
      <input id="writer-image-input" className="visually-hidden" type="file" accept="image/*" onChange={event => handleImage(event.target.files?.[0])} />
      <input ref={pageImageRef} className="visually-hidden" type="file" accept="image/*" onChange={event => handlePageBackground(event.target.files?.[0])} />
    </div>
  )
}
