import { ArrowLeft, FileSpreadsheet, Plus } from 'lucide-react'

export default function Sheets({ onBack }: { onBack: () => void }) {
  return <div className="office-app-placeholder"><header><button onClick={onBack} aria-label="Back to workspace"><ArrowLeft size={17}/> Workspace</button><span className="mini-app-icon green"><FileSpreadsheet size={16}/></span><strong>Sheets</strong><span className="app-status">In development</span></header><main><div className="placeholder-icon green"><FileSpreadsheet size={28}/></div><h1>Sheets</h1><p>A lightweight spreadsheet workspace is being built as a standalone app module.</p><button className="apple-action-button" onClick={onBack}><Plus size={15}/> Back to workspace</button></main></div>
}
