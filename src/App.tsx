import { useState } from 'react'
import {
  ArrowUpRight, Bell, ChevronDown, Clock3, Command, FileSpreadsheet,
  FileText, Folder, HelpCircle, LayoutGrid, Plus, Presentation,
  Search, Settings2, Sparkles, Star, UploadCloud
} from 'lucide-react'

type AppKind = 'writer' | 'sheets' | 'slides'

const apps: { id: AppKind; name: string; description: string; color: string; icon: typeof FileText }[] = [
  { id: 'writer', name: 'Writer', description: 'Documents and writing', color: 'blue', icon: FileText },
  { id: 'sheets', name: 'Sheets', description: 'Spreadsheets and data', color: 'green', icon: FileSpreadsheet },
  { id: 'slides', name: 'Slides', description: 'Presentations and stories', color: 'orange', icon: Presentation },
]

function App() {
  const [active, setActive] = useState<'home' | AppKind>('home')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')

  const launch = (kind: AppKind) => {
    setActive(kind)
    setNotice(`${apps.find(app => app.id === kind)?.name} workspace is being prepared.`)
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#home" onClick={() => setActive('home')}>
          <span className="brand-mark"><Command size={19} strokeWidth={2.4} /></span>
          <span>open<span className="brand-light">suite</span></span>
        </a>

        <button className="workspace-switcher">
          <span className="workspace-avatar">O</span>
          <span className="workspace-label"><strong>My workspace</strong><small>Personal space</small></span>
          <ChevronDown size={15} />
        </button>

        <div className="nav-label">WORKSPACE</div>
        <nav className="main-nav">
          <button className={active === 'home' ? 'nav-item selected' : 'nav-item'} onClick={() => setActive('home')}>
            <LayoutGrid size={17} /> Overview
          </button>
          <button className="nav-item" onClick={() => setNotice('Your files will appear here when local document storage is added.')}>
            <Folder size={17} /> My files
          </button>
          <button className="nav-item" onClick={() => setNotice('Starred documents will appear here.')}>
            <Star size={17} /> Starred
          </button>
          <button className="nav-item" onClick={() => setNotice('Recent documents will appear here.')}>
            <Clock3 size={17} /> Recent
          </button>
        </nav>

        <div className="nav-label apps-label">YOUR APPS</div>
        <nav className="main-nav">
          {apps.map(({ id, name, icon: Icon, color }) => (
            <button key={id} className={active === id ? 'nav-item selected' : 'nav-item'} onClick={() => launch(id)}>
              <span className={`mini-app-icon ${color}`}><Icon size={14} /></span>{name}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => setNotice('Settings are coming in a later milestone.')}><Settings2 size={17} /> Settings</button>
          <button className="nav-item" onClick={() => setNotice('Help and documentation are coming soon.')}><HelpCircle size={17} /> Help & feedback</button>
          <div className="local-note"><span className="status-dot" /> Local-first workspace <small>Your work stays in your browser</small></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>Workspace</span><span className="crumb-slash">/</span><strong>{active === 'home' ? 'Overview' : apps.find(app => app.id === active)?.name}</strong></div>
          <div className="top-actions">
            <label className="search-box"><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search workspace" /><kbd>⌘ K</kbd></label>
            <button className="icon-button" aria-label="Notifications" onClick={() => setNotice('You’re all caught up.')}><Bell size={17} /></button>
            <button className="profile-button">J</button>
          </div>
        </header>

        <div className="page-content">
          {active === 'home' ? (
            <>
              <section className="welcome-row">
                <div><div className="eyebrow">YOUR CREATIVE WORKSPACE</div><h1>Good to have you here.</h1><p>Everything you need to write, calculate and present — in one place.</p></div>
                <div className="date-chip"><Sparkles size={15} /> A little room to think.</div>
              </section>

              <section className="section-block">
                <div className="section-heading"><div><h2>Create something</h2><p>Choose an app to get started.</p></div></div>
                <div className="app-grid">
                  {apps.map(({ id, name, description, color, icon: Icon }) => (
                    <button className="app-card" key={id} onClick={() => launch(id)}>
                      <span className={`app-icon ${color}`}><Icon size={23} strokeWidth={1.8} /></span>
                      <span className="app-card-copy"><strong>{name}</strong><small>{description}</small></span>
                      <span className="app-arrow"><ArrowUpRight size={17} /></span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="section-block recent-section">
                <div className="section-heading"><div><h2>Pick up where you left off</h2><p>Your recent documents will live here.</p></div><button className="text-button" onClick={() => setNotice('There are no documents yet.')}>View all <ArrowUpRight size={14} /></button></div>
                <div className="empty-state">
                  <div className="empty-illustration"><Folder size={27} strokeWidth={1.4} /><span><Plus size={13} /></span></div>
                  <strong>No documents yet</strong>
                  <p>Create your first document, spreadsheet or presentation.</p>
                  <button className="secondary-button" onClick={() => launch('writer')}><Plus size={15} /> Create a document</button>
                </div>
              </section>

              <section className="quick-tip"><div className="tip-icon"><UploadCloud size={17} /></div><div><strong>Bring your work with you</strong><p>Office file import and export are planned for the first editor releases.</p></div><span className="tip-tag">COMING SOON</span></section>
            </>
          ) : (
            <section className="app-coming">
              <button className="back-link" onClick={() => setActive('home')}>← Back to overview</button>
              <div className={`app-icon large ${apps.find(app => app.id === active)?.color}`}>
                {active === 'writer' ? <FileText size={30} /> : active === 'sheets' ? <FileSpreadsheet size={30} /> : <Presentation size={30} />}
              </div>
              <div className="eyebrow">OPENSUITE OFFICE</div>
              <h1>{apps.find(app => app.id === active)?.name}</h1>
              <p className="coming-copy">The workspace is being built. This is where the editor, tools and document canvas will live.</p>
              <div className="coming-panel"><Sparkles size={18} /><span><strong>Coming together, one piece at a time.</strong><small>We're starting with the shared workspace foundation.</small></span></div>
              <button className="primary-button" onClick={() => setActive('home')}>Back to workspace</button>
            </section>
          )}
        </div>
        <footer className="footer"><span>OpenSuite Office <span className="footer-dot">·</span> Early access</span><span>Made for the browser. Designed to stay light.</span></footer>
      </main>

      {notice && <div className="toast" role="status"><span>{notice}</span><button onClick={() => setNotice('')}>Dismiss</button></div>}
    </div>
  )
}

export default App