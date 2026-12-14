'use client'

import type { ClientChoice, ProjectChoice } from './options'

const selectClass =
  'w-full px-3 py-2.5 rounded-lg text-sm bg-surface border border-line text-ink outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand/30 disabled:opacity-50'

/**
 * Choix du client et du projet d'un paiement. Choisir un projet propose son
 * client ; les deux restent facultatifs (paiement libre).
 */
export default function AttachFields({
  projects,
  clients,
  projectId,
  clientId,
  onChange,
  disabled,
}: {
  projects: ProjectChoice[]
  clients: ClientChoice[]
  projectId: string
  clientId: string
  onChange: (next: { projectId: string; clientId: string }) => void
  disabled?: boolean
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label className="mb-1.5 block text-sm font-medium text-dim">Projet</label>
        <select
          value={projectId}
          disabled={disabled}
          onChange={(e) => {
            const id = e.target.value
            const project = projects.find((p) => p.id === id)
            // Le client du projet vient avec, sauf si un client est déjà choisi.
            onChange({ projectId: id, clientId: clientId || project?.client_id || '' })
          }}
          className={selectClass}
        >
          <option value="">Aucun projet</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="mb-1.5 block text-sm font-medium text-dim">Client</label>
        <select
          value={clientId}
          disabled={disabled}
          onChange={(e) => onChange({ projectId, clientId: e.target.value })}
          className={selectClass}
        >
          <option value="">Aucun client</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
