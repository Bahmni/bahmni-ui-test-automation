import { Page, Locator, Download, expect } from '@playwright/test';
import { config } from '../../../config/env.config';

export interface UploadStatusEntry {
  id: number;
  fileName: string;
  status: string;
  errorMessage: string | null;
}

interface RawUploadStatus {
  id: string;
  originalFileName: string;
  status: string;
  errorMessage: string | null;
}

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

  // ---- Upload status API — the table's data source, and a far more reliable way to track a
  // specific upload than scraping the rendered table, which lists every upload on the instance and
  // whose generated filenames carry nothing tying them back to a specific test or request. ----

  async getUploadStatuses(): Promise<UploadStatusEntry[]> {
    const response = await this.page.request.get(`${config.baseUrl}/openmrs/ws/rest/v1/bahmnicore/admin/upload/status`);
    const data = (await response.json()) as RawUploadStatus[];
    return data.map((d) => ({
      id: Number(d.id),
      fileName: d.originalFileName,
      status: d.status,
      errorMessage: d.errorMessage,
    }));
  }

  async getMaxUploadId(): Promise<number> {
    const entries = await this.getUploadStatuses();
    return entries.reduce((max, e) => Math.max(max, e.id), 0);
  }

  /**
   * Waits for an upload with id greater than `baselineMaxId` to appear and returns it. The upload
   * endpoint only acknowledges receipt (it doesn't echo back the generated filename), so the
   * server-assigned, strictly-increasing id is the one thing that reliably identifies "this test's
   * own upload" rather than a filename guessed/matched out of the shared, instance-wide list.
   */
  async waitForNewUpload(baselineMaxId: number, timeout = 20_000): Promise<UploadStatusEntry> {
    let found: UploadStatusEntry | undefined;
    await expect(async () => {
      const entries = await this.getUploadStatuses();
      found = entries.filter((e) => e.id > baselineMaxId).sort((a, b) => a.id - b.id)[0];
      expect(found, `an upload with id > ${baselineMaxId} to appear`).toBeDefined();
    }).toPass({ timeout });
    return found as UploadStatusEntry;
  }

  /** Polls the status API (fast, and not subject to the table's own refresh/pagination) until the given upload is no longer in progress. */
  async waitForUploadToFinish(id: number, timeout: number): Promise<UploadStatusEntry> {
    let latest: UploadStatusEntry | undefined;
    await expect(async () => {
      const entries = await this.getUploadStatuses();
      latest = entries.find((e) => e.id === id);
      expect(latest, `upload ${id} to be present in the status list`).toBeDefined();
      expect(latest?.status, `upload ${id} to finish processing`).not.toBe('IN_PROGRESS');
    }).toPass({ intervals: [2_000], timeout });
    return latest as UploadStatusEntry;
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
