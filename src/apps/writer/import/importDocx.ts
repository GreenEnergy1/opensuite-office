import { renderAsync } from 'docx-preview'

export type DocxImportResult = {
  html: string
  warnings: string[]
  images: number
  tables: number
}

/**
 * Render the DOCX package with its Word styles before converting the rendered
 * document into editable HTML. This is deliberately not a byte-for-byte Word
 * clone: unsupported Word features are reported rather than silently promised.
 */
export async function importDocx(file: File): Promise<DocxImportResult> {
  const body = document.createElement('div')
  const styles = document.createElement('div')

  await renderAsync(await file.arrayBuffer(), body, styles, {
    className: 'opensuite-docx-preview',
    inWrapper: false,
    ignoreWidth: false,
    ignoreHeight: false,
    ignoreFonts: false,
    breakPages: false,
    renderHeaders: true,
    renderFooters: true,
    renderFootnotes: true,
    renderEndnotes: true,
    useBase64URL: true,
    experimental: true,
  })

  const warnings: string[] = []
  const unsupported = ['w:commentRangeStart', 'w:ins', 'w:del', 'w:txbxContent', 'w:oleObject']
  const source = new TextDecoder().decode(await file.arrayBuffer())
  for (const token of unsupported) {
    if (source.includes(token)) {
      warnings.push('This document contains tracked changes, comments, text boxes, or embedded objects that cannot be fully edited here.')
      break
    }
  }

  const allowed = new Set([
    'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'STRONG', 'B', 'EM', 'I',
    'U', 'S', 'DEL', 'SUP', 'SUB', 'SPAN', 'BR', 'HR', 'UL', 'OL', 'LI',
    'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'IMG', 'A',
    'BLOCKQUOTE', 'FIGURE', 'FIGCAPTION',
  ])
  const safeStyles = new Set([
    'font-family', 'font-size', 'font-weight', 'font-style', 'text-decoration',
    'color', 'background-color', 'text-align', 'vertical-align', 'width',
    'height', 'margin-left', 'margin-right', 'margin-top', 'margin-bottom',
    'padding-left', 'padding-right', 'padding-top', 'padding-bottom',
    'border', 'border-top', 'border-right', 'border-bottom', 'border-left',
    'line-height', 'letter-spacing', 'list-style-type',
  ])

  const clean = (node: Node): Node | null => {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent || '')
    if (!(node instanceof HTMLElement)) return null
    if (!allowed.has(node.tagName)) {
      const fragment = document.createDocumentFragment()
      node.childNodes.forEach(child => {
        const safe = clean(child)
        if (safe) fragment.appendChild(safe)
      })
      return fragment
    }

    const element = document.createElement(node.tagName.toLowerCase())
    for (const attribute of Array.from(node.attributes)) {
      const name = attribute.name.toLowerCase()
      if (name === 'style') {
        const declarations = Array.from(node.style)
          .filter(property => safeStyles.has(property))
          .map(property => property + ': ' + node.style.getPropertyValue(property))
        if (declarations.length) element.setAttribute('style', declarations.join(';'))
      } else if (node.tagName === 'IMG' && ['src', 'alt', 'width', 'height'].includes(name)) {
        if (name !== 'src' || attribute.value.startsWith('data:image/')) element.setAttribute(name, attribute.value)
      } else if (node.tagName === 'A' && name === 'href') {
        try {
          const url = new URL(attribute.value, window.location.href)
          if (url.protocol === 'https:' || url.protocol === 'http:' || url.protocol === 'mailto:') element.setAttribute('href', url.href)
        } catch { /* Drop invalid links. */ }
      } else if (name === 'colspan' || name === 'rowspan') {
        if (/^\\d{1,2}$/.test(attribute.value)) element.setAttribute(name, attribute.value)
      }
    }
    node.childNodes.forEach(child => {
      const safe = clean(child)
      if (safe) element.appendChild(safe)
    })
    return element
  }

  const content = document.createElement('div')
  body.childNodes.forEach(child => {
    const safe = clean(child)
    if (safe) content.appendChild(safe)
  })

  const images = content.querySelectorAll('img').length
  const tables = content.querySelectorAll('table').length
  if (body.querySelectorAll('table').length !== tables) warnings.push('Some table structures could not be converted.')
  if (body.querySelectorAll('img').length > images) warnings.push('Some embedded images could not be converted.')
  if (!content.innerHTML.trim()) throw new Error('No editable document content was found in this DOCX file.')

  return { html: content.innerHTML, warnings: [...new Set(warnings)], images, tables }
}
