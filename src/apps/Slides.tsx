import { ArrowLeft, Plus, Presentation } from 'lucide-react'

export default function Slides({ onBack }: { onBack: () => void }) {
  return <div className="office-app-placeholder"><header><button onClick={onBack} aria-label="Back to workspace"><ArrowLeft size={17}/> Workspace</button><span className="mini-app-icon orange"><Presentation size={16}/></span><strong>Slides</strong><span className="app-status">In development</span></header><main><div className="placeholder-icon orange"><Presentation size={28}/></div><h1>Slides</h1><p>A lightweight presentation workspace is being built as a standalone app module.</p><button className="apple-action-button" onClick={onBack}><Plus size={15}/> Back to workspace</button></main></div>
}
