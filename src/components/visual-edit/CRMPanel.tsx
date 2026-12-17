'use client';

import { ArrowLeft, ExternalLink } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { CivicEventManager } from '@/components/admin/civic/CivicEventManager';
import { CivicLinkManager } from '@/components/admin/civic/CivicLinkManager';
import { CivicNewsletterManager } from '@/components/admin/civic/CivicNewsletterManager';
import { BulkUpdatePreflightDialog } from '@/components/admin/crm/BulkUpdatePreflightDialog';
import { CRMContactEditorModal } from '@/components/admin/crm/CRMContactEditorModal';
import { CRMTaskForm } from '@/components/admin/crm/CRMTaskForm';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { CRMPanelContactHeader } from '@/components/visual-edit/CRMPanelContactHeader';
import { CRMPanelContactList } from '@/components/visual-edit/CRMPanelContactList';
import { CRMPanelContactOverview } from '@/components/visual-edit/CRMPanelContactOverview';
import { CRMPanelContactTasks } from '@/components/visual-edit/CRMPanelContactTasks';
import { CRMPanelContactTimeline } from '@/components/visual-edit/CRMPanelContactTimeline';
import { CRMPanelHeader } from '@/components/visual-edit/CRMPanelHeader';
import { CRM_CONTACT_CONSENT_OPTIONS } from '@/lib/crm-contact-options';
import type { CRMContact } from '@/types/unified';
import { segmentSummary } from './crm-panel-query';
import { useCrmPanelBulk } from './useCrmPanelBulk';
import { useCrmPanelContactDetail } from './useCrmPanelContactDetail';
import { useCrmPanelDirectory } from './useCrmPanelDirectory';

interface CRMPanelProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'constituents' | 'events' | 'news' | 'links';
}

/**
 * The visual editor's CRM panel shell.
 *
 * Directory reads/filters/CSV and segment state live in
 * `useCrmPanelDirectory`; selected-contact detail, notes and contact mutations
 * live in `useCrmPanelContactDetail`; bulk selection, preflight and writes live
 * in `useCrmPanelBulk`. This component keeps the tab state, selected contact,
 * modal visibility, markup and wiring.
 */
export const CRMPanel: React.FC<CRMPanelProps> = ({
  isOpen,
  onClose,
  initialTab = 'constituents',
}) => {
  const [activeTab, setActiveTab] = useState<'constituents' | 'events' | 'news' | 'links'>(
    initialTab
  );

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  const [selectedContact, setSelectedContact] = useState<CRMContact | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [isTaskFormOpen, setIsTaskFormOpen] = useState(false);
  const clearSelectedContact = useCallback(() => setSelectedContact(null), []);

  const directory = useCrmPanelDirectory({ isOpen, clearSelectedContact });
  const detail = useCrmPanelContactDetail({
    selectedContact,
    setSelectedContact,
    loadContacts: directory.loadContacts,
    loadTags: directory.loadTags,
  });
  const bulk = useCrmPanelBulk({
    selectedContact,
    clearSelectedContact,
    loadContacts: directory.loadContacts,
    loadTags: directory.loadTags,
    contactFilterKey: directory.contactFilterKey,
  });

  const editorModal = isEditorOpen ? (
    <CRMContactEditorModal
      contact={selectedContact ?? undefined}
      isOpen={isEditorOpen}
      onClose={() => setIsEditorOpen(false)}
      onSaved={() => {
        directory.loadContacts();
        if (selectedContact) {
          detail.loadActivities(selectedContact.id);
        }
      }}
    />
  ) : null;

  const taskFormModal =
    isTaskFormOpen && selectedContact ? (
      <Dialog open={isTaskFormOpen} onOpenChange={() => setIsTaskFormOpen(false)}>
        <DialogContent className="max-w-md bg-surface-card text-foreground p-6 rounded-3xl">
          <DialogHeader>
            <DialogTitle>Add Follow-up</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Create a follow-up task for {selectedContact.first_name} {selectedContact.last_name}
            </DialogDescription>
          </DialogHeader>
          <CRMTaskForm
            contactId={selectedContact.id}
            contactName={`${selectedContact.first_name} ${selectedContact.last_name}`}
            onDone={() => {
              setIsTaskFormOpen(false);
              detail.loadTasks(selectedContact.id);
            }}
          />
        </DialogContent>
      </Dialog>
    ) : null;

  return (
    <>
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent className="max-w-4xl max-h-[85vh] bg-surface-card text-foreground p-0 overscroll-contain">
          <DialogHeader className="p-4 border-b border-border bg-surface-muted/30">
            <CRMPanelHeader
              activeTab={activeTab}
              onTabChange={setActiveTab}
              showSegments={directory.showSegments}
              onToggleSegments={() => directory.setShowSegments(!directory.showSegments)}
              onExportCsv={() => void directory.handleExportCSV()}
              isExporting={directory.isExporting}
              totalCount={directory.totalCount}
              onAddContact={() => {
                setSelectedContact(null);
                setIsEditorOpen(true);
              }}
              onClose={onClose}
            />
          </DialogHeader>

          {activeTab === 'events' ? (
            <div className="p-5 h-[calc(85vh-80px)] overflow-hidden">
              <CivicEventManager />
            </div>
          ) : activeTab === 'news' ? (
            <div className="p-5 h-[calc(85vh-80px)] overflow-hidden">
              <CivicNewsletterManager newsLinkTarget="_blank" />
            </div>
          ) : activeTab === 'links' ? (
            <div className="p-5 h-[calc(85vh-80px)] overflow-hidden">
              <CivicLinkManager />
            </div>
          ) : (
            <div className="flex h-[calc(85vh-80px)] overflow-hidden">
              <CRMPanelContactList
                searchInputRef={directory.searchInputRef}
                searchQuery={directory.searchQuery}
                onSearchChange={directory.handleSearchChange}
                consentFilter={directory.consentFilter}
                onConsentChange={directory.handleConsentChange}
                statusFilter={directory.statusFilter}
                onStatusChange={directory.handleStatusChange}
                selectedTag={directory.selectedTag}
                onTagChange={directory.handleTagChange}
                districtFilter={directory.districtFilter}
                onDistrictChange={directory.handleDistrictChange}
                availableTags={directory.availableTags}
                appliedSegment={directory.appliedSegment}
                hasActiveFilters={directory.hasActiveFilters}
                onClearSegment={directory.handleClearSegment}
                onResetFilters={directory.handleResetFilters}
                contacts={directory.contacts}
                selectedContact={selectedContact}
                onSelectContact={(contact) => setSelectedContact(contact)}
                showSegments={directory.showSegments}
                loading={directory.loading}
                totalCount={directory.totalCount}
                page={directory.page}
                onPageChange={(next) => directory.setPage(next)}
                selectedContactIds={bulk.selectedContactIds}
                onSelectedContactIdsChange={bulk.setSelectedContactIds}
                isBulkUpdating={bulk.isBulkUpdating || bulk.bulkPreflight.loading}
                bulkTagInput={bulk.bulkTagInput}
                onBulkTagInputChange={(value) => bulk.setBulkTagInput(value)}
                bulkDistrictInput={bulk.bulkDistrictInput}
                onBulkDistrictInputChange={(value) => bulk.setBulkDistrictInput(value)}
                onBulkStatus={bulk.beginBulkStatus}
                onBulkConsent={bulk.beginBulkConsent}
                onBulkAddTag={bulk.beginBulkTag}
                onBulkDistrict={bulk.beginBulkDistrict}
                onBulkDelete={() => void bulk.handleBulkDelete()}
              />

              {/* Detail / Editor Panel */}
              <div
                className={`flex-1 flex flex-col bg-background overflow-hidden ${
                  !selectedContact && !directory.showSegments ? 'hidden md:flex' : 'flex'
                }`}
              >
                {directory.showSegments ? (
                  <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => directory.setShowSegments(false)}
                          className="md:hidden inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border bg-muted/50 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
                          aria-label="Back to constituents"
                        >
                          <ArrowLeft size={13} />
                          <span>Back</span>
                        </button>
                        <h3 className="font-black uppercase tracking-tight text-lg">Segments</h3>
                      </div>
                      <a
                        href="/admin/crm/segments"
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-bold text-primary hover:underline inline-flex items-center gap-1"
                      >
                        <span>Manage segments</span>
                        <ExternalLink size={12} />
                      </a>
                    </div>
                    {directory.segments.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No segments yet. Create segments in the admin CRM.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {directory.segments.map((segment) => {
                          const isApplied = directory.appliedSegment?.id === segment.id;
                          return (
                            <button
                              key={segment.id}
                              type="button"
                              onClick={() => directory.handleApplySegment(segment)}
                              className={`w-full text-left p-3 rounded-xl border transition-[border-color,background-color] duration-150 ${
                                isApplied
                                  ? 'border-primary bg-primary/10 shadow-xs ring-1 ring-primary'
                                  : 'border-border bg-background hover:border-primary/40 hover:bg-muted/40'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <h4 className="font-bold text-sm text-foreground flex items-center gap-1.5">
                                  <span>{segment.name}</span>
                                  {isApplied && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary text-white uppercase tracking-wider">
                                      Active
                                    </span>
                                  )}
                                </h4>
                                <span className="text-xs text-muted-foreground">
                                  Filter: {segmentSummary(segment)}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : selectedContact ? (
                  <>
                    <CRMPanelContactHeader
                      selectedContact={selectedContact}
                      copiedField={detail.copiedField}
                      onCopy={detail.handleCopy}
                      onBack={() => setSelectedContact(null)}
                      onSetStatus={(status) => void detail.handleSetStatus(status)}
                      onEdit={() => setIsEditorOpen(true)}
                      onDelete={(id) => void detail.handleDeleteContact(id)}
                    />

                    <CRMPanelContactOverview
                      selectedContact={selectedContact}
                      copiedField={detail.copiedField}
                      handleCopy={detail.handleCopy}
                      setSelectedContact={setSelectedContact}
                      onFilterByDistrict={directory.handleDistrictChange}
                      onFilterByTag={directory.handleTagChange}
                      consentOptions={CRM_CONTACT_CONSENT_OPTIONS}
                      handleSetConsent={(id, consent) => void detail.handleSetConsent(id, consent)}
                      loading={directory.loading}
                      isAddingTag={detail.isAddingTag}
                      setIsAddingTag={detail.setIsAddingTag}
                      newTagInput={detail.newTagInput}
                      setNewTagInput={detail.setNewTagInput}
                      handleAddTag={(tag) => void detail.handleAddTag(tag)}
                      handleRemoveTag={(tag) => void detail.handleRemoveTag(tag)}
                    >
                      <CRMPanelContactTasks
                        contactId={selectedContact?.id ?? null}
                        tasks={detail.tasks}
                        tasksLoading={detail.tasksLoading}
                        taskFilter={detail.taskFilter}
                        setTaskFilter={detail.setTaskFilter}
                        filteredTasks={detail.filteredTasks}
                        setIsTaskFormOpen={setIsTaskFormOpen}
                        loadTasks={detail.loadTasks}
                      />

                      <CRMPanelContactTimeline
                        selectedContact={selectedContact}
                        activities={detail.activities}
                        activitiesLoading={detail.activitiesLoading}
                        activityFilter={detail.activityFilter}
                        setActivityFilter={detail.setActivityFilter}
                        filteredActivities={detail.filteredActivities}
                        notesCount={detail.notesCount}
                        systemCount={detail.systemCount}
                        editingNoteId={detail.editingNoteId}
                        setEditingNoteId={detail.setEditingNoteId}
                        editingNoteTitle={detail.editingNoteTitle}
                        setEditingNoteTitle={detail.setEditingNoteTitle}
                        editingNoteDesc={detail.editingNoteDesc}
                        setEditingNoteDesc={detail.setEditingNoteDesc}
                        handleUpdateNote={(id) => void detail.handleUpdateNote(id)}
                        newNoteTitle={detail.newNoteTitle}
                        setNewNoteTitle={detail.setNewNoteTitle}
                        newNoteDesc={detail.newNoteDesc}
                        setNewNoteDesc={detail.setNewNoteDesc}
                        isAddingNote={detail.isAddingNote}
                        handleAddNote={(e) => void detail.handleAddNote(e)}
                        newNoteInputRef={detail.newNoteInputRef}
                        loadActivities={detail.loadActivities}
                      />
                    </CRMPanelContactOverview>
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-muted-foreground">
                    <p className="text-center">Select a constituent to view details</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <BulkUpdatePreflightDialog
        open={bulk.bulkPreflight.plan !== null}
        preview={bulk.bulkPreflight.preview}
        loading={bulk.bulkPreflight.loading}
        error={bulk.bulkPreflight.error}
        busy={bulk.isBulkUpdating}
        onCancel={bulk.bulkPreflight.close}
        onConfirm={bulk.confirmBulkPreflight}
      />

      {/* Contact Editor Modal */}
      {editorModal}

      {/* Task Form Modal */}
      {taskFormModal}
    </>
  );
};

export default CRMPanel;
