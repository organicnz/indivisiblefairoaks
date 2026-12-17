'use client';

import { useState } from 'react';
import { SECTION_TITLE } from '@/components/layout/PageMasthead';
import { MeetingReviewsPanel } from '@/components/ui/MeetingReviewsPanel';
import { MEETING_REVIEWS, type MeetingReview } from '@/components/ui/meeting-materials-data';
import { PrintableHandoutsPanel } from '@/components/ui/PrintableHandoutsPanel';

export function MeetingMaterials() {
  const [activeTab, setActiveTab] = useState<'reviews' | 'handouts'>('reviews');
  const [selectedReview, setSelectedReview] = useState<MeetingReview>(MEETING_REVIEWS[0]);

  return (
    <section aria-label="Meeting Materials and Archives">
      {/* Section Header & View Switcher */}
      <div className="civic-section-head civic-section-head--compact">
        <div>
          <p className="civic-section-index">Chapter records</p>
          <h2 className={`mt-2 ${SECTION_TITLE}`}>Meeting Reviews &amp; Printable Handouts</h2>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground dark:text-ink-on-dark">
            Official monthly meeting summaries, steering committee recaps, and downloadable
            materials distributed at chapter gatherings.
          </p>
        </div>

        {/* Tab Controls */}
        <div className="inline-flex shrink-0 border border-border bg-surface-muted p-1 md:col-span-2 lg:col-span-1 lg:col-start-2 lg:justify-self-end">
          <button
            type="button"
            onClick={() => setActiveTab('reviews')}
            className={`min-h-11 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.12em] transition-colors ${
              activeTab === 'reviews'
                ? 'bg-primary text-white'
                : 'text-muted-foreground dark:text-ink-on-dark hover:text-foreground'
            }`}
            aria-pressed={activeTab === 'reviews'}
          >
            Meeting Reviews
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('handouts')}
            className={`min-h-11 px-3 py-2 text-[11px] font-bold uppercase tracking-[0.12em] transition-colors ${
              activeTab === 'handouts'
                ? 'bg-primary text-white'
                : 'text-muted-foreground dark:text-ink-on-dark hover:text-foreground'
            }`}
            aria-pressed={activeTab === 'handouts'}
          >
            Printable Handouts
          </button>
        </div>
      </div>

      {activeTab === 'reviews' ? (
        <MeetingReviewsPanel selectedReview={selectedReview} onSelectReview={setSelectedReview} />
      ) : (
        <PrintableHandoutsPanel />
      )}
    </section>
  );
}
