import React, { useMemo, useState } from 'react'
import { CountUpNumber } from '../Reveal'
import {
  buildActivityTimeSeries,
  buildCallbacksTimeSeries,
  buildKnowledgeHealth,
  buildResolutionStats,
  buildRiskBreakdown,
  type RangeDays,
} from '../../utils/analytics'
import type {
  AdminOverview,
  AuditLogEntry,
  EscalationItem,
  RagKnowledgeDoc,
} from '../../types'
import { ActivityLineChart } from './charts/ActivityLineChart'
import { CallbacksTrendChart } from './charts/CallbacksTrendChart'
import { KnowledgeHealthBar } from './charts/KnowledgeHealthBar'
import { ResolutionTimePanel } from './charts/ResolutionTimePanel'
import { RiskLevelBars } from './charts/RiskLevelBars'

interface OverviewTabProps {
  overview: AdminOverview
  escalations: EscalationItem[]
  auditLogs: AuditLogEntry[]
  knowledgeDocs: RagKnowledgeDoc[]
  isInitialLoading: boolean
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  overview,
  escalations,
  auditLogs,
  knowledgeDocs,
  isInitialLoading,
}) => {
  const [rangeDays, setRangeDays] = useState<RangeDays>(14)

  const callbacksSeries = useMemo(
    () => buildCallbacksTimeSeries(escalations, rangeDays),
    [escalations, rangeDays]
  )
  const activitySeries = useMemo(
    () => buildActivityTimeSeries(auditLogs, rangeDays),
    [auditLogs, rangeDays]
  )
  const knowledgeHealth = useMemo(
    () => buildKnowledgeHealth(knowledgeDocs, overview.indexed_chunks),
    [knowledgeDocs, overview.indexed_chunks]
  )
  const riskBreakdown = useMemo(
    () => buildRiskBreakdown(escalations),
    [escalations]
  )
  const resolutionStats = useMemo(
    () => buildResolutionStats(escalations),
    [escalations]
  )

  const openCallbacks = overview.open_escalations

  if (isInitialLoading) {
    return (
      <div className="space-y-6">
        <div className="animate-skeleton-tint h-24 rounded-[10px]" />
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="animate-skeleton-tint h-64 rounded-[10px] lg:col-span-7" />
          <div className="animate-skeleton-tint h-64 rounded-[10px] lg:col-span-5" />
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="animate-skeleton-tint h-40 rounded-[10px]" />
          <div className="animate-skeleton-tint h-40 rounded-[10px]" />
          <div className="animate-skeleton-tint h-40 rounded-[10px]" />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* 1. 5 Individual KPI Cards with gap spacing */}
      <section
        aria-label="Clinic summary metrics"
        className="animate-fade-up grid gap-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <div className="rounded-[10px] border border-line bg-tint p-5 transition-colors duration-150 hover:border-accent">
          <div className="text-[13px] font-medium text-muted">Patients</div>
          <div className="mt-1.5 text-[28px] font-semibold leading-tight tracking-[-0.02em] text-brand">
            <CountUpNumber value={overview.total_patients} />
          </div>
          <div className="mt-1 text-xs text-muted">Registered MRNs</div>
        </div>

        <div className="rounded-[10px] border border-line bg-tint p-5 transition-colors duration-150 hover:border-accent">
          <div className="text-[13px] font-medium text-muted">Physicians</div>
          <div className="mt-1.5 text-[28px] font-semibold leading-tight tracking-[-0.02em] text-brand">
            <CountUpNumber value={overview.total_doctors} />
          </div>
          <div className="mt-1 text-xs text-muted">Clinic roster</div>
        </div>

        <div className="rounded-[10px] border border-line bg-tint p-5 transition-colors duration-150 hover:border-accent">
          <div className="text-[13px] font-medium text-muted">
            Today&apos;s visits
          </div>
          <div className="mt-1.5 text-[28px] font-semibold leading-tight tracking-[-0.02em] text-brand">
            <CountUpNumber value={overview.today_appointments} />
          </div>
          <div className="mt-1 text-xs text-muted">Scheduled today</div>
        </div>

        <div className="rounded-[10px] border border-line bg-tint p-5 transition-colors duration-150 hover:border-accent">
          <div className="text-[13px] font-medium text-muted">
            Published guides
          </div>
          <div className="mt-1.5 text-[28px] font-semibold leading-tight tracking-[-0.02em] text-brand">
            <CountUpNumber value={overview.indexed_knowledge_docs} />
          </div>
          <div className="mt-1 text-xs text-muted">Active care resources</div>
        </div>

        <div className="rounded-[10px] border border-line bg-tint p-5 transition-colors duration-150 hover:border-accent">
          <div className="text-[13px] font-medium text-muted">
            Open callbacks
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-[28px] font-semibold leading-tight tracking-[-0.02em] text-brand">
            <CountUpNumber value={openCallbacks} />
            {openCallbacks > 0 && (
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-brand"
              />
            )}
          </div>
          <div className="mt-1 text-xs text-muted">
            Awaiting staff follow-up
          </div>
        </div>
      </section>

      {/* 2. Primary Charts Row (60 / 40 split) */}
      <section className="animate-fade-up-1 grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <CallbacksTrendChart
            buckets={callbacksSeries.buckets}
            totalOpened={callbacksSeries.totalOpened}
            totalResolved={callbacksSeries.totalResolved}
            takeaway={callbacksSeries.takeaway}
            rangeDays={rangeDays}
            onRangeChange={setRangeDays}
          />
        </div>
        <div className="lg:col-span-5">
          <ActivityLineChart
            buckets={activitySeries.buckets}
            totalEvents={activitySeries.totalEvents}
            takeaway={activitySeries.takeaway}
            rangeDays={rangeDays}
            onRangeChange={setRangeDays}
          />
        </div>
      </section>

      {/* 3. Secondary Charts Row (3 columns) */}
      <section className="animate-fade-up-2 grid gap-6 lg:grid-cols-3">
        <KnowledgeHealthBar summary={knowledgeHealth} />
        <RiskLevelBars
          buckets={riskBreakdown.buckets}
          total={riskBreakdown.total}
        />
        <ResolutionTimePanel stats={resolutionStats} />
      </section>
    </div>
  )
}
