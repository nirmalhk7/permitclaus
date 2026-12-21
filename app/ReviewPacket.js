import { renderPacket } from './projects/packet.mjs'

export function downloadFile(content, type, name) {
  const url = URL.createObjectURL(new Blob([content], {type}))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function ReviewPacket({project,evidence,onExport}) {
  return <section aria-label="Review packet" className="project-section">
    <h3>Review packet</h3>
    <p>Download a printable copy of saved revision {project.revision}. The packet includes saved project facts, source links and open questions.</p>
    <button type="button" onClick={() => {
      const createdAt = new Date().toISOString()
      const content = renderPacket(project,{createdAt,evidence})
      if (onExport && !onExport(createdAt)) return
      downloadFile(content,'text/html;charset=utf-8','permit-claus-brief-'+project.number+'-revision-'+project.revision+'.html')
    }}>Download review packet</button>
  </section>
}
