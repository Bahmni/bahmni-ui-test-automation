import { Page, Locator, Download, expect } from '@playwright/test';
import { config } from '../../../config/env.config';

/**
 * AdminCsvUploadPage for the Admin > CSV Upload screen.
 * URL: ${BASE_URL}/bahmni-v2/admin/csv (also reachable from the CSV Upload tile on the Admin page)
 */
export class AdminCsvUploadPage {
  private readonly page: Page;

  readonly FILE_TYPES = {
    CONCEPT: 'Concept',
    CONCEPT_SET: 'Concept Set',
    PROGRAM: 'Program',
    PATIENT: 'Patient',
    ENCOUNTER: 'Encounter',
    FORM2_ENCOUNTER: 'Form2 Encounter (With Validations)',
    DRUG: 'Drug',
    LAB_RESULTS: 'Lab Results',
    REFERENCE_TERMS: 'Reference Terms',
    NEW_REFERENCE_TERMS: 'Add new Reference Terms to Existing Concepts',
    RELATIONSHIP: 'Relationship Information',
  } as const;

  constructor(page: Page) {
    this.page = page;
  }

  async goto() {
    await this.page.goto(`${config.baseUrl}/bahmni-v2/admin/csv`);
  }

  getPageContainer(): Locator {
    return this.page.getByTestId('admin-csv-upload-page-test-id');
  }

  getFileTypeDropdown(): Locator {
    return this.page.getByRole('combobox', { name: 'File Type' });
  }

  getUploadButton(): Locator {
    return this.page.getByTestId('admin-csv-upload-button');
  }

  // ---- Uploaded files table ----
  getUploadedFilesTable(): Locator {
    return this.page.getByRole('table', { name: 'Uploaded Files' });
  }

  getUploadedFileRows(): Locator {
    return this.getUploadedFilesTable().locator('tbody tr');
  }

  // Fallback: rows carry numeric test ids, so find a row by the file name in its first cell
  getUploadedFileRow(fileName: string): Locator {
    return this.getUploadedFileRows().filter({ hasText: fileName });
  }

  // The table lists every upload on the instance, so other tests running in parallel keep adding
  // rows to it. Names matching `pattern` currently shown, used as a baseline to spot a new one.
  async getUploadedFileNames(pattern: RegExp): Promise<Set<string>> {
    const rowTexts = await this.getUploadedFileRows().allInnerTexts();
    const names = rowTexts.map((text) => text.match(pattern)?.[0]).filter((name): name is string => !!name);
    return new Set(names);
  }

  /**
   * Waits for a file matching `pattern` that was not in `existingNames` to appear, and returns its
   * name. Identifying the row this way, instead of by position or by the table's total row count,
   * keeps the check correct while other parallel tests are adding their own rows to the same table.
   */
  async waitForNewUploadedFile(pattern: RegExp, existingNames: Set<string>): Promise<string> {
    let newName: string | undefined;
    await expect(async () => {
      const currentNames = await this.getUploadedFileNames(pattern);
      newName = [...currentNames].find((name) => !existingNames.has(name));
      expect(newName, `a new file matching ${pattern} to appear in the Uploaded Files table`).toBeDefined();
    }).toPass({ timeout: 20_000 });
    return newName as string;
  }

  getRowStatus(fileName: string): Locator {
    return this.getUploadedFileRow(fileName).locator('[data-testid$="-status"]');
  }

  getRowErrorMessage(fileName: string): Locator {
    return this.getUploadedFileRow(fileName).locator('[data-testid$="-errorMessage"]');
  }

  getRowErrorFileLink(fileName: string): Locator {
    return this.getUploadedFileRow(fileName).getByRole('link', { name: 'Error File' });
  }

  // The error file downloads on this page (no popup)
  async downloadErrorFile(fileName: string): Promise<Download> {
    const downloadPromise = this.page.waitForEvent('download');
    await this.getRowErrorFileLink(fileName).click();
    return downloadPromise;
  }

  // The uploaded files list does not update on its own while an import is processing, so reload to see its status
  async reloadUploadedFiles() {
    await this.page.reload();
    await this.getUploadedFileRows().first().waitFor({ state: 'visible', timeout: 20000 });
  }

  async selectFileType(fileType: string) {
    await this.getFileTypeDropdown().click();
    await this.page.getByRole('option', { name: fileType, exact: true }).click();
  }

  // Enabled once a file type is selected. Clicking it opens the native file chooser and the
  // chosen files are uploaded immediately, so there is no separate "submit" step.
  async uploadFiles(filePaths: string | string[]) {
    const fileChooserPromise = this.page.waitForEvent('filechooser');
    await this.getUploadButton().click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(filePaths);
  }
}
