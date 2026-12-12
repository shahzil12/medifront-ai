import React, { useState } from 'react'
import {
  Check,
  ChevronDown,
  Clock,
  FilePlus2,
  Pencil,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react'
import { formatRelativeTime } from '../../utils/analytics'
import { formatDateTime } from '../../utils/format'
import type {
  ClinicSettings,
  RagKnowledgeDoc,
  RagRetrieveResponse,
  SpecialtyItem,
} from '../../types'
import { SelectMenu } from '../SelectMenu'
import { StatusBadge } from '../StatusBadge'

interface AddKnowledgeTabProps {
  kbForm: {
    title: string
    category: string
    specialty_id: number | ''
    content: string
  }
  onKbFormChange: (
    updater: (prev: {
      title: string
      category: string
      specialty_id: number | ''
      content: string
    }) => {
      title: string
      category: string
      specialty_id: number | ''
      content: string
    }
  ) => void
  kbFile: File | null
  onKbFileChange: (file: File | null) => void
  specialties: SpecialtyItem[]
  creatingKb: boolean
  knowledgeCount: number
  onSubmit: (e: React.FormEvent) => void
  onNavigateView: () => void
}

export const AddKnowledgeTab: React.FC<AddKnowledgeTabProps> = ({
  kbForm,
  onKbFormChange,
  kbFile,
  onKbFileChange,
  specialties,
  creatingKb,
  knowledgeCount,
  onSubmit,
  onNavigateView,
}) => {
  return (
    <div className="rounded-[10px] border border-line bg-surface p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
        <div>
          <h2 className="text-base font-semibold text-ink">
            Add knowledge document
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Upload .pdf, .docx, or .txt files or enter text directly. Documents
            under &ldquo;Doctor Care-Guideline&rdquo; require physician approval
            before appearing to patients.
          </p>
        </div>
        <button
          type="button"
          onClick={onNavigateView}
          className="text-xs font-medium text-brand hover:underline decoration-accent underline-offset-4"
        >
          View knowledge ({knowledgeCount})
        </button>
      </div>

      <form onSubmit={onSubmit} className="mt-5 space-y-5">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="clinical-label">
              Upload file (.pdf, .docx, .txt) — Optional
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-2 rounded-[6px] border border-dashed border-line bg-tint-soft px-3.5 py-2.5 text-xs text-muted transition-colors duration-150 hover:border-accent">
              <span className="flex items-center gap-2 truncate">
                <Upload className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.5} />
                {kbFile ? kbFile.name : 'Choose PDF, DOCX, or TXT file...'}
              </span>
              {kbFile && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault()
                    onKbFileChange(null)
                  }}
                  className="rounded-[6px] px-2 py-0.5 text-xs font-medium text-status-danger transition-colors duration-150 hover:bg-status-danger hover:text-surface"
                >
                  Clear
                </button>
              )}
              <input
                type="file"
                accept=".pdf,.docx,.txt"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null
                  onKbFileChange(file)
                  if (file && !kbForm.title.trim()) {
                    onKbFormChange((prev) => ({
                      ...prev,
                      title: file.name.replace(/\.[^/.]+$/, ''),
                    }))
                  }
                }}
              />
            </label>
          </div>

          <div>
            <label className="clinical-label">
              Document title {!kbFile && <span className="text-status-danger">*</span>}
            </label>
            <input
              type="text"
              required={!kbFile}
              value={kbForm.title}
              onChange={(e) =>
                onKbFormChange((prev) => ({ ...prev, title: e.target.value }))
              }
              placeholder="Hypertension Post-Care Protocol"
              className="clinical-input"
            />
          </div>

          <div>
            <label className="clinical-label">
              Category <span className="text-status-danger">*</span>
            </label>
            <SelectMenu
              value={kbForm.category}
              onChange={(e) =>
                onKbFormChange((prev) => ({ ...prev, category: e.target.value }))
              }
              className="clinical-input"
            >
              <option value="Clinic FAQ">Clinic FAQ</option>
              <option value="Specialty Intake Protocol">
                Specialty Intake Protocol
              </option>
              <option value="Accepted Insurance">Accepted Insurance</option>
              <option value="Doctor Care-Guideline">Doctor Care-Guideline</option>
              <option value="Clinic Policy">Clinic Policy</option>
            </SelectMenu>
          </div>

          <div>
            <label className="clinical-label">Specialty scope</label>
            <SelectMenu
              value={kbForm.specialty_id}
              onChange={(e) =>
                onKbFormChange((prev) => ({
                  ...prev,
                  specialty_id: e.target.value ? Number(e.target.value) : '',
                }))
              }
              className="clinical-input"
            >
              <option value="">Clinic-Wide (General)</option>
              {specialties.map((spec) => (
                <option key={spec.id} value={spec.id}>
                  {spec.name}
                </option>
              ))}
            </SelectMenu>
          </div>
        </div>

        <div>
          <label className="clinical-label">
            Text / FAQ content {!kbFile && <span className="text-status-danger">*</span>}
          </label>
          <textarea
            rows={7}
            required={!kbFile}
            value={kbForm.content}
            onChange={(e) =>
              onKbFormChange((prev) => ({ ...prev, content: e.target.value }))
            }
            placeholder={
              kbFile
                ? 'Optional override text (leave empty to extract directly from uploaded file)...'
                : 'Enter clinic FAQs, intake protocols, accepted insurances, or care guidelines...'
            }
            className="clinical-input"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-xs text-muted">
            Indexed chunks become searchable immediately via the AI assistant
            (or after physician approval for care guidelines).
          </p>
          <button type="submit" disabled={creatingKb} className="btn-primary">
            <FilePlus2 className="h-4 w-4" strokeWidth={1.5} />
            {creatingKb
              ? 'Chunking & embedding...'
              : kbFile
                ? 'Upload & index document'
                : 'Submit & index document'}
          </button>
        </div>
      </form>
    </div>
  )
}

interface ViewKnowledgeTabProps {
  knowledgeDocs: RagKnowledgeDoc[]
  filteredKnowledgeDocs: RagKnowledgeDoc[]
  specialties: SpecialtyItem[]
  settings: ClinicSettings
  kbSearch: string
  onKbSearchChange: (val: string) => void
  kbCategoryFilter: string
  onKbCategoryFilterChange: (val: string) => void
  kbStatusFilter: string
  onKbStatusFilterChange: (val: string) => void
  editingDoc: {
    id: number
    title: string
    category: string
    specialty_id: number | ''
    content: string
  } | null
  onEditingDocChange: (
    doc: {
      id: number
      title: string
      category: string
      specialty_id: number | ''
      content: string
    } | null
  ) => void
  savingEditDoc: boolean
  busyDocId: number | null
  onUpdateKnowledge: (e: React.FormEvent) => void
  onRetryKnowledge: (docId: number) => void
  onDeleteKnowledge: (docId: number, title: string) => void
  onNavigateAdd: () => void
  // Similarity tester
  testQuery: string
  onTestQueryChange: (val: string) => void
  testScope: 'clinic_general_voice' | 'patient_post_care'
  onTestScopeChange: (val: 'clinic_general_voice' | 'patient_post_care') => void
  testSpecialtyId: number | ''
  onTestSpecialtyIdChange: (val: number | '') => void
  testingRetrieval: boolean
  retrieveResult: RagRetrieveResponse | null
  showExcludedChunks: boolean
  onToggleExcludedChunks: () => void
  onRetrievalTest: (e: React.FormEvent) => void
}

export const ViewKnowledgeTab: React.FC<ViewKnowledgeTabProps> = ({
  knowledgeDocs,
  filteredKnowledgeDocs,
  specialties,
  settings,
  kbSearch,
  onKbSearchChange,
  kbCategoryFilter,
  onKbCategoryFilterChange,
  kbStatusFilter,
  onKbStatusFilterChange,
  editingDoc,
  onEditingDocChange,
  savingEditDoc,
  busyDocId,
  onUpdateKnowledge,
  onRetryKnowledge,
  onDeleteKnowledge,
  onNavigateAdd,
  testQuery,
  onTestQueryChange,
  testScope,
  onTestScopeChange,
  testSpecialtyId,
  onTestSpecialtyIdChange,
  testingRetrieval,
  retrieveResult,
  showExcludedChunks,
  onToggleExcludedChunks,
  onRetrievalTest,
}) => {
  const [expandedDocIds, setExpandedDocIds] = useState<Record<number, boolean>>({})

  const toggleExpand = (id: number) => {
    setExpandedDocIds((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <div className="space-y-6">
      {/* Single Toolbar Row */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-icon"
              strokeWidth={1.5}
            />
            <input
              type="text"
              value={kbSearch}
              onChange={(e) => onKbSearchChange(e.target.value)}
              placeholder="Search documents by title, specialty, or text..."
              className="clinical-input pl-9"
            />
          </div>

          <SelectMenu
            value={kbCategoryFilter}
            onChange={(e) => onKbCategoryFilterChange(e.target.value)}
            aria-label="Filter documents by category"
            className="clinical-input !w-auto text-xs"
          >
            <option value="all">All categories</option>
            <option value="Clinic FAQ">Clinic FAQ</option>
            <option value="Specialty Intake Protocol">
              Specialty Intake Protocol
            </option>
            <option value="Accepted Insurance">Accepted Insurance</option>
            <option value="Doctor Care-Guideline">Doctor Care-Guideline</option>
            <option value="Clinic Policy">Clinic Policy</option>
          </SelectMenu>

          <SelectMenu
            value={kbStatusFilter}
            onChange={(e) => onKbStatusFilterChange(e.target.value)}
            aria-label="Filter documents by status"
            className="clinical-input !w-auto text-xs"
          >
            <option value="all">All statuses</option>
            <option value="Indexed">Indexed</option>
            <option value="approved">Approved</option>
            <option value="pending_approval">Not approved</option>
            <option value="Failed">Failed</option>
            <option value="Archived">Archived</option>
          </SelectMenu>

          <button
            type="button"
            onClick={onNavigateAdd}
            className="btn-primary !px-3.5 !py-2 text-xs shrink-0"
          >
            <FilePlus2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            Add knowledge
          </button>
        </div>

        <p className="text-xs text-muted">
          {filteredKnowledgeDocs.length} of {knowledgeDocs.length} documents
        </p>
      </div>

      {/* Inline Edit Panel (when active) */}
      {editingDoc && (
        <form
          onSubmit={onUpdateKnowledge}
          className="animate-notice-in space-y-3 rounded-[10px] border border-accent bg-tint p-5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-brand">
              Editing document #{editingDoc.id} (atomic re-index)
            </span>
            <button
              type="button"
              onClick={() => onEditingDocChange(null)}
              className="rounded-[6px] px-2 py-0.5 text-xs font-medium text-muted transition-colors duration-150 hover:bg-status-danger hover:text-surface"
            >
              Cancel
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              required
              value={editingDoc.title}
              onChange={(e) =>
                onEditingDocChange({ ...editingDoc, title: e.target.value })
              }
              className="clinical-input !py-2 text-xs"
            />
            <SelectMenu
              value={editingDoc.category}
              onChange={(e) =>
                onEditingDocChange({
                  ...editingDoc,
                  category: e.target.value,
                })
              }
              className="clinical-input !py-2 text-xs"
            >
              <option value="Clinic FAQ">Clinic FAQ</option>
              <option value="Specialty Intake Protocol">
                Specialty Intake Protocol
              </option>
              <option value="Accepted Insurance">Accepted Insurance</option>
              <option value="Doctor Care-Guideline">Doctor Care-Guideline</option>
              <option value="Clinic Policy">Clinic Policy</option>
            </SelectMenu>
            <SelectMenu
              value={editingDoc.specialty_id}
              onChange={(e) =>
                onEditingDocChange({
                  ...editingDoc,
                  specialty_id: e.target.value ? Number(e.target.value) : '',
                })
              }
              className="clinical-input !py-2 text-xs"
            >
              <option value="">Clinic-Wide (General)</option>
              {specialties.map((spec) => (
                <option key={spec.id} value={spec.id}>
                  {spec.name}
                </option>
              ))}
            </SelectMenu>
          </div>
          <textarea
            rows={4}
            required
            value={editingDoc.content}
            onChange={(e) =>
              onEditingDocChange({ ...editingDoc, content: e.target.value })
            }
            className="clinical-input text-xs"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingEditDoc}
              className="btn-primary !px-4 !py-2 text-xs"
            >
              <Save className="h-3.5 w-3.5" strokeWidth={1.5} />
              {savingEditDoc ? 'Re-indexing...' : 'Save & re-index'}
            </button>
          </div>
        </form>
      )}

      {/* Documents Table */}
      <div className="overflow-hidden rounded-[10px] border border-line bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-surface text-[11px] font-medium uppercase tracking-wider text-muted">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Title
                </th>
                <th scope="col" className="px-4 py-3">
                  Category
                </th>
                <th scope="col" className="px-4 py-3">
                  Specialty
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Chunks
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                <th scope="col" className="px-4 py-3">
                  Approval
                </th>
                <th scope="col" className="px-4 py-3">
                  Updated
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredKnowledgeDocs.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-xs text-muted"
                  >
                    {knowledgeDocs.length === 0
                      ? 'No documents found in the knowledge base yet.'
                      : 'No documents match your current search or filters.'}
                  </td>
                </tr>
              ) : (
                filteredKnowledgeDocs.map((doc, idx) => {
                  const docId = doc.doc_id ?? doc.id ?? 0
                  const lifecycle = doc.status || 'Indexed'
                  const busy = busyDocId === docId
                  const isOpen = Boolean(expandedDocIds[docId])
                  const updatedIso = doc.updated_at || doc.created_at

                  return (
                    <React.Fragment key={docId}>
                      <tr
                        onClick={() => toggleExpand(docId)}
                        className={`cursor-pointer transition-colors duration-150 hover:bg-tint ${
                          idx < 10 ? 'animate-row-in' : ''
                        }`}
                        style={
                          idx < 10
                            ? ({ '--row-delay': `${idx * 20}ms` } as React.CSSProperties)
                            : undefined
                        }
                      >
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <ChevronDown
                              className={`h-3.5 w-3.5 shrink-0 text-muted-icon transition-transform duration-150 ${
                                isOpen ? 'rotate-180' : ''
                              }`}
                              strokeWidth={1.5}
                            />
                            <span className="font-medium text-ink">
                              {doc.title}
                            </span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs text-muted">
                          {doc.category}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs text-ink">
                          {doc.specialty_name || 'Clinic-Wide'}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right text-xs text-muted tabular-nums">
                          {doc.chunk_count ?? 0}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <StatusBadge label={lifecycle} />
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs text-muted">
                          {doc.is_approved ? (
                            <span className="inline-flex items-center gap-1 text-ink">
                              <Check
                                className="h-3.5 w-3.5 text-brand"
                                strokeWidth={1.5}
                              />
                              Approved
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-muted">
                              <Clock
                                className="h-3.5 w-3.5 text-muted-icon"
                                strokeWidth={1.5}
                              />
                              Not approved
                            </span>
                          )}
                        </td>
                        <td
                          className="whitespace-nowrap px-4 py-3.5 text-xs text-muted"
                          title={formatDateTime(updatedIso)}
                        >
                          {formatRelativeTime(updatedIso)}
                        </td>
                        <td
                          className="whitespace-nowrap px-4 py-3.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            {(lifecycle === 'Failed' || lifecycle === 'Rejected') && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onRetryKnowledge(docId)}
                                aria-label={`Retry indexing ${doc.title}`}
                                className="rounded-[6px] border border-line bg-surface p-1.5 text-muted transition-colors hover:border-brand hover:text-brand"
                                title="Retry"
                              >
                                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                onEditingDocChange({
                                  id: docId,
                                  title: doc.title,
                                  category: doc.category,
                                  specialty_id: doc.specialty_id ?? '',
                                  content: doc.content,
                                })
                              }
                              aria-label={`Edit ${doc.title}`}
                              className="rounded-[6px] border border-line bg-surface p-1.5 text-muted transition-colors hover:border-brand hover:text-brand"
                              title="Edit"
                            >
                              <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onDeleteKnowledge(docId, doc.title)}
                              aria-label={`Archive ${doc.title}`}
                              className="rounded-[6px] border border-line bg-surface p-1.5 text-muted transition-colors duration-150 hover:border-status-danger hover:bg-status-danger hover:text-surface disabled:opacity-50"
                              title="Archive"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                            </button>
                          </div>
                        </td>
                      </tr>

                      <tr>
                        <td colSpan={8} className="p-0">
                          <div
                            className={`collapsible-grid ${
                              isOpen ? 'is-open border-t border-line bg-tint-soft' : ''
                            }`}
                          >
                            <div className="collapsible-inner">
                              <div className="space-y-2 px-6 py-4">
                                {doc.error_message && (
                                  <div className="rounded-[6px] border border-status-danger bg-status-danger px-3 py-2 text-xs font-medium text-surface">
                                    {doc.error_message}
                                  </div>
                                )}
                                <div className="text-xs font-medium text-muted">
                                  Document content
                                </div>
                                <p className="whitespace-pre-line text-sm leading-relaxed text-ink">
                                  {doc.content || 'No preview text available.'}
                                </p>
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    </React.Fragment>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Knowledge Search Tester */}
      <div className="rounded-[10px] border border-line bg-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Knowledge search tester
            </h3>
            <p className="text-xs text-muted">
              Test how patient questions match approved clinic documents (min score{' '}
              {settings.cosine_threshold})
            </p>
          </div>
          <span className="font-mono text-xs text-muted">
            threshold {settings.cosine_threshold}
          </span>
        </div>

        <form onSubmit={onRetrievalTest} className="grid gap-3 md:grid-cols-12">
          <input
            type="text"
            required
            value={testQuery}
            onChange={(e) => onTestQueryChange(e.target.value)}
            placeholder="Ask a test question (e.g., What are your clinic hours?)"
            className="clinical-input md:col-span-6"
          />
          <SelectMenu
            value={testScope}
            onChange={(e) =>
              onTestScopeChange(
                e.target.value as 'clinic_general_voice' | 'patient_post_care'
              )
            }
            className="clinical-input md:col-span-2"
          >
            <option value="clinic_general_voice">Clinic / voice</option>
            <option value="patient_post_care">Post-care</option>
          </SelectMenu>
          <SelectMenu
            value={testSpecialtyId}
            onChange={(e) =>
              onTestSpecialtyIdChange(
                e.target.value ? Number(e.target.value) : ''
              )
            }
            className="clinical-input md:col-span-2"
          >
            <option value="">All specialties</option>
            {specialties.map((spec) => (
              <option key={spec.id} value={spec.id}>
                {spec.name}
              </option>
            ))}
          </SelectMenu>
          <button
            type="submit"
            disabled={testingRetrieval}
            className="btn-primary md:col-span-2"
          >
            <Search className="h-4 w-4" strokeWidth={1.5} />
            {testingRetrieval ? 'Searching...' : 'Test retrieval'}
          </button>
        </form>

        {retrieveResult && (
          <div className="animate-notice-in space-y-3 pt-1">
            {retrieveResult.no_grounded_answer ? (
              <div className="rounded-[6px] border border-status-warning-border bg-status-warning-bg px-4 py-3 text-xs text-status-warning">
                No grounded answer: zero chunks met the {retrieveResult.threshold}{' '}
                similarity threshold under{' '}
                <span className="font-mono">{retrieveResult.scope}</span> scope.
              </div>
            ) : (
              <div className="divide-y divide-line rounded-[10px] border border-line">
                {retrieveResult.chunks.map((chunk) => (
                  <div key={chunk.chunk_id} className="p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-ink">
                        {chunk.title} · {chunk.category}
                        {chunk.specialty_name ? ` (${chunk.specialty_name})` : ''}
                      </span>
                      <span className="font-mono text-xs font-medium text-brand">
                        score {chunk.score.toFixed(2)}
                      </span>
                    </div>
                    <p className="mt-1.5 text-muted">{chunk.chunk_text}</p>
                  </div>
                ))}
              </div>
            )}

            {retrieveResult.excluded_chunks &&
              retrieveResult.excluded_chunks.length > 0 && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={onToggleExcludedChunks}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"
                    aria-expanded={showExcludedChunks}
                  >
                    <span>
                      Below threshold (&lt; {retrieveResult.threshold}) — excluded (
                      {retrieveResult.excluded_chunks.length})
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-150 ${
                        showExcludedChunks ? 'rotate-180' : ''
                      }`}
                      strokeWidth={1.5}
                    />
                  </button>
                  <div
                    className={`collapsible-grid ${
                      showExcludedChunks ? 'is-open' : ''
                    }`}
                  >
                    <div className="collapsible-inner space-y-2">
                      {retrieveResult.excluded_chunks.slice(0, 3).map((chunk) => (
                        <div
                          key={chunk.chunk_id}
                          className="rounded-[6px] border border-line bg-tint-soft p-3 text-xs text-muted"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-ink">
                              {chunk.title}
                            </span>
                            <span className="font-mono text-xs text-muted">
                              score {chunk.score.toFixed(2)}
                            </span>
                          </div>
                          <p className="mt-1 line-clamp-2">{chunk.chunk_text}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
          </div>
        )}
      </div>
    </div>
  )
}
