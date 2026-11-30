import { Locator, Page, expect } from '@playwright/test';

export class PatientDocumentsPage {
  private readonly page: Page;

  private readonly selectors = {
    sideNavLink: 'a:has-text("Patient Documents")',
    documentsTable: 'table[aria-label="Patient Documents"]',
    viewAttachmentLink: 'View attachment/s',
    // Standalone /bahmni-v2/patient-documents/{uuid} page
    patientName: '[data-testid="patient-name"]',
    patientIdentifierRow: 'p:has([aria-label="id-card"])',
    patientGenderRow: 'p:has([aria-label="gender"])',
    patientAgeRow: 'p:has([aria-label="age"])',
    documentsSection: 'section[aria-label="Documents"]',
    visitAccordionItem: '.cds--accordion__item',
    visitAccordionHeading: '.cds--accordion__heading',
    visitAccordionTitle: '.cds--accordion__title',
    // One entry per document in a visit: a Document type dropdown, an Upload button (opens the file
    // chooser) and an optional note. "Add more" appends another entry.
    documentEntry: '[data-testid^="document-entry-"]',
    addMoreButton: '[data-testid="document-upload-add-more"]',
    // Files staged for upload each get a "Remove - <file name>" button until Saved or removed.
    saveDocumentsButton: '[data-testid="save-documents"]',
    backToSearchButton: '[data-testid="back-to-search"]',
    unsavedDocumentsModal: '[data-testid="unsaved-documents-modal"]',
    toastNotification: '.cds--toast-notification',
    // Legacy /bahmni/document-upload/...#/search page (reached via the Patient Documents
    // home tile) — the Active Patients list here filters live as you type.
    activePatientSearchInput: '#patientIdentifier',
    activePatientListItem: 'li.active-patient',
  } as const;

  constructor(page: Page) {
    this.page = page;
  }

  async navigateToDocumentsSection() {
    await this.page.locator(this.selectors.sideNavLink).click();
  }

  async verifyDocumentDisplayed(identifier: string, documentType: string) {
    await this.navigateToDocumentsSection();
    const table = this.page.locator(this.selectors.documentsTable);
    await table.waitFor({ state: 'visible', timeout: 10000 });
    const row = table.locator('tbody tr').filter({ hasText: identifier });
    await expect(row).toBeVisible();
    await expect(row.locator('td').nth(1)).toHaveText(documentType);
  }

  async openAttachment(identifier: string) {
    const table = this.page.locator(this.selectors.documentsTable);
    const row = table.locator('tbody tr').filter({ hasText: identifier });
    await row.getByText(this.selectors.viewAttachmentLink).click();
  }

  // ---- Clinical dashboard: Patient Documents section ----
  getDocumentRows() {
    return this.page.locator(this.selectors.documentsTable).locator('tbody tr');
  }

  async openAttachmentInRow(rowIndex: number) {
    await this.getDocumentRows().nth(rowIndex).getByText(this.selectors.viewAttachmentLink).click();
  }

  // The attachment viewer shows an image in an <img src> and a PDF in an <iframe>
  async getViewerContentType(): Promise<'image' | 'pdf'> {
    const dialog = this.page.getByRole('dialog');
    await dialog.waitFor({ state: 'visible', timeout: 10000 });
    const content = dialog.locator('img[src], iframe').first();
    await content.waitFor({ state: 'attached', timeout: 15000 });
    return (await content.evaluate((element) => element.tagName)) === 'IFRAME' ? 'pdf' : 'image';
  }

  async verifyAllAttachmentsDisplayed(totalDocuments: number) {
    const dialog = this.page.getByRole('dialog');
    await expect(dialog).toBeVisible({ timeout: 10000 });
    await expect(dialog.getByRole('heading', { level: 2 })).toBeVisible();

    for (let i = 1; i <= totalDocuments; i++) {
      await expect(dialog.getByText(`Attachment ${i} of ${totalDocuments}`)).toBeVisible();
    }
  }

  async searchAndSelectPatient(patientId: string): Promise<void> {
    await this.page.locator(this.selectors.activePatientSearchInput).fill(patientId);
    const result = this.page.locator(this.selectors.activePatientListItem).filter({ hasText: patientId }).first();
    await result.waitFor({ state: 'visible', timeout: 10000 });
    await result.click();
  }

  private getVisitAccordionItem(visitLabel: string) {
    return this.page.locator(this.selectors.visitAccordionItem).filter({ hasText: visitLabel });
  }

  async getPatientName(): Promise<string> {
    return (await this.page.locator(this.selectors.patientName).textContent())?.trim() ?? '';
  }

  async getPatientIdentifier(): Promise<string> {
    return (
      (await this.page.locator(this.selectors.patientIdentifierRow).locator('span').last().textContent())?.trim() ?? ''
    );
  }

  async getPatientGender(): Promise<string> {
    return (
      (await this.page.locator(this.selectors.patientGenderRow).locator('span').last().textContent())?.trim() ?? ''
    );
  }

  async getPatientAge(): Promise<string> {
    return (await this.page.locator(this.selectors.patientAgeRow).locator('span').last().textContent())?.trim() ?? '';
  }

  async getVisitLabels(): Promise<string[]> {
    const titles = this.page.locator(this.selectors.visitAccordionTitle);
    // allTextContents() doesn't auto-wait — the standalone page's visit accordion
    // renders after its own data fetch, which can still be in flight past networkidle.
    await titles.first().waitFor({ state: 'visible', timeout: 10000 });
    return titles.allTextContents();
  }

  async expandVisit(visitLabel: string) {
    const heading = this.getVisitAccordionItem(visitLabel).locator(this.selectors.visitAccordionHeading);
    if ((await heading.getAttribute('aria-expanded')) !== 'true') {
      await heading.click();
    }
  }

  // Saved documents are listed under "Uploaded files" as a "Preview <type> (<n> attachment/s)" button.
  private getSavedDocumentPreviewButtons(visitLabel: string) {
    return this.getVisitAccordionItem(visitLabel).getByRole('button', { name: /^Preview .+ \(\d+ attachment\/s\)$/ });
  }

  async getDocumentTypesForVisit(visitLabel: string): Promise<string[]> {
    const buttons = this.getSavedDocumentPreviewButtons(visitLabel);
    await buttons.first().waitFor({ state: 'visible', timeout: 10000 });
    const names = await buttons.evaluateAll((els) =>
      els.map((e) => e.getAttribute('aria-label') ?? e.textContent ?? '')
    );
    return names.map((name) =>
      name
        .replace(/^Preview /, '')
        .replace(/ \(\d+ attachment\/s\)$/, '')
        .trim()
    );
  }

  async openDocument(visitLabel: string, documentType: string) {
    const button = this.getVisitAccordionItem(visitLabel)
      .getByRole('button', { name: new RegExp(`^Preview ${documentType} \\(\\d+ attachment/s\\)$`) })
      .first();
    await button.waitFor({ state: 'visible', timeout: 10000 });
    await button.click();
  }

  async getViewerImageSrc(): Promise<string | null> {
    const dialog = this.page.getByRole('dialog');
    await dialog.waitFor({ state: 'visible', timeout: 10000 });
    // The viewer sometimes wraps the image in a `region` and sometimes puts it straight in the dialog, so do not
    // depend on the wrapper. The image is the only <img> with a src: the Close icon is an svg.
    return dialog.locator('img[src]').first().getAttribute('src');
  }

  async closeViewer() {
    const dialog = this.page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Close' }).click();
    await dialog.waitFor({ state: 'hidden', timeout: 10000 });
  }

  private getDocumentEntries(visitLabel: string) {
    return this.getVisitAccordionItem(visitLabel).locator(this.selectors.documentEntry);
  }

  private getPendingFileRemoveButtons(visitLabel: string) {
    return this.getVisitAccordionItem(visitLabel).getByRole('button', { name: /^Remove - / });
  }

  /** Appends another document entry to the visit via the "Add more" button. */
  async addMoreDocument(visitLabel: string) {
    const entries = this.getDocumentEntries(visitLabel);
    const before = await entries.count();
    await this.getVisitAccordionItem(visitLabel).locator(this.selectors.addMoreButton).click();
    await expect(entries).toHaveCount(before + 1);
  }

  // Clicks the entry's Upload button and hands the files to the native file chooser. The button can
  // be clicked before the freshly expanded visit has wired its handler, so retry until a chooser opens.
  private async chooseFilesInEntry(entry: Locator, filePaths: string[]) {
    const uploadButton = entry.getByRole('button', { name: 'Upload', exact: true }).first();
    await expect(async () => {
      const [chooser] = await Promise.all([
        this.page.waitForEvent('filechooser', { timeout: 3000 }),
        uploadButton.click(),
      ]);
      await chooser.setFiles(filePaths);
    }).toPass({ timeout: 20000 });
  }

  /**
   * Stages each file as its own document: the first goes in the entry that is already on the page,
   * every further one in a new entry added with "Add more". Files the app rejects (unsupported type,
   * too large) leave their entry empty, and the next file reuses it.
   */
  async selectFilesForVisit(visitLabel: string, filePaths: string[]) {
    const entries = this.getDocumentEntries(visitLabel);
    for (const filePath of filePaths) {
      let target = entries.last();
      if ((await target.getByRole('button', { name: /^Remove - / }).count()) > 0) {
        await this.addMoreDocument(visitLabel);
        target = entries.last();
      }
      await this.chooseFilesInEntry(target, [filePath]);
    }
  }

  async getPendingDocumentCount(visitLabel: string): Promise<number> {
    return this.getPendingFileRemoveButtons(visitLabel).count();
  }

  async discardPendingDocument(visitLabel: string, index: number) {
    await this.getPendingFileRemoveButtons(visitLabel).nth(index).click();
  }

  async selectDocumentTypeForPendingFile(visitLabel: string, index: number, documentType: string) {
    const entry = this.getDocumentEntries(visitLabel).nth(index);
    await entry.getByRole('combobox', { name: 'Document type' }).click();
    await this.page.getByRole('option', { name: documentType, exact: true }).click();
  }

  // Saving is page-level, not per-visit: one "Save" button commits every visit's
  // pending files in a single click.
  async saveDocuments() {
    const saveButton = this.page.locator(this.selectors.saveDocumentsButton);
    await saveButton.waitFor({ state: 'visible', timeout: 10000 });
    await saveButton.click();
  }

  async clickBackToSearch() {
    await this.page.locator(this.selectors.backToSearchButton).click();
  }

  getUnsavedDocumentsModal() {
    return this.page.locator(this.selectors.unsavedDocumentsModal);
  }

  async stayOnUnsavedDocuments() {
    const modal = this.getUnsavedDocumentsModal();
    await modal.getByRole('button', { name: 'Stay' }).click();
    await modal.waitFor({ state: 'hidden', timeout: 10000 });
  }

  async leaveUnsavedDocuments() {
    await this.getUnsavedDocumentsModal().getByRole('button', { name: 'Leave' }).click();
  }

  async verifyToastVisible(title: string, message?: string, timeout = 15000) {
    const toast = this.page.locator(this.selectors.toastNotification).filter({ hasText: title }).first();
    await toast.waitFor({ state: 'visible', timeout });
    if (message) {
      await expect(toast).toContainText(message);
    }
  }

  async uploadDocument(visitLabel: string, filePath: string, documentType?: string) {
    await this.selectFilesForVisit(visitLabel, [filePath]);
    if (documentType) {
      await this.selectDocumentTypeForPendingFile(visitLabel, 0, documentType);
    }
    await this.saveDocuments();
    // Saving is async ("Saving..." spinner); wait until the staged files have been committed.
    await expect(this.getPendingFileRemoveButtons(visitLabel)).toHaveCount(0, { timeout: 30000 });
  }
}
