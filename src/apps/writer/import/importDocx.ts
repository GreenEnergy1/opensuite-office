import { renderAsync } from 'docx-preview'

export type DocxImportResult = {
  html: string
  warnings: string[]
  images: number
  tables: number
}

/**
 * Render the Word package first so document styles, numbering, tables and
 * embedded images are resolved before the result enters the editable schema.
 */
export async function importDocx(file: File): Promise<DocxImportResult> {
  const body = document.createElement('div')
  const styles = document.createElement('div')

  await renderAsync(await file.arrayBuffer(), body, styles, {
    className: 'opensuite-docx-preview',
    inWrapper: false,
    ignoreWidth: true,
    ignoreHeight: true,
    ignoreFonts: false,
    breakPages: false,
    renderHeaders: true,
    renderFooters: true,
    renderFootnotes: true,
    renderEndnotes: true,
    useBase64URL: true,
    experimental: true,
  })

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

  // docx-preview emits class-based styles. Temporarily mount its stylesheet and
  // render tree so those values can be copied into inline styles for Tiptap.
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-100000px;top:0;width:1200px;visibility:hidden;pointer-events:none'
  const styleNodes = Array.from(styles.querySelectorAll('style'))
  styleNodes.forEach(style => document.head.appendChild(style))
  host.appendChild(body)
  document.body.appendChild(host)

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

    const computed = window.getComputedStyle(node)
    let outputTag = node.tagName.toLowerCase()
    if (node.tagName === 'P') {
      const heading = node.className.toLowerCase().match(/heading[_-]?([1-6])/)
      if (heading) outputTag = 'h' + heading[1]
    }
    const element = document.createElement(outputTag)
    const computedProperties = new Set(safeStyles)
    if (!['TABLE', 'TD', 'TH'].includes(node.tagName)) {
      computedProperties.delete('width')
      computedProperties.delete('height')
    }
    for (const property of computedProperties) {
      const value = computed.getPropertyValue(property)
      if (value && value !== 'normal' && value !== 'none' && value !== 'auto' && value !== 'rgba(0, 0, 0, 0)') {
        element.style.setProperty(property, value)
      }
    }

    if (node.tagName === 'UL' || node.tagName === 'OL') {
      const listStyle = computed.getPropertyValue('list-style-type')
      if (listStyle && listStyle !== 'disc' && listStyle !== 'decimal') element.setAttribute('data-list-style', listStyle)
    }
    if (node.tagName === 'P' || /^H[1-6]$/.test(node.tagName)) {
      const spacing = computed.getPropertyValue('margin-bottom')
      if (spacing && spacing !== '0px') element.setAttribute('data-paragraph-spacing', spacing)
    }
    for (const attribute of Array.from(node.attributes)) {
      const name = attribute.name.toLowerCase()
      if (name === 'style') {
        for (const property of Array.from(node.style)) {
          if (safeStyles.has(property)) element.style.setProperty(property, node.style.getPropertyValue(property))
        }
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
  const html = content.innerHTML
  host.remove()
  styleNodes.forEach(style => style.remove())

  if (!html.trim()) throw new Error('No editable document content was found in this DOCX file.')

  return {
    html,
    warnings: [],
    images,
    tables,
  }
}
