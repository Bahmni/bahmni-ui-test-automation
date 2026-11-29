import { Page, Locator, Download } from '@playwright/test';
import { config } from '../../../config/env.config';

/**
 * AdminCsvExportPage for the Admin > CSV Export screen (Concept CSV Export).
 * URL: ${BASE_URL}/bahmni-v2/admin/csvExport (also reachable from the CSV Export tile on the Admin page)
 */
export class AdminCsvExportPage {
  private readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async goto() {
    await this.page.goto(`${config.baseUrl}/bahmni-v2/admin/csvExport`);
  }

  getPageContainer(): Locator {
    return this.page.getByTestId('admin-csv-export-page-test-id');
  }

  getHeading(): Locator {
    return this.page.getByRole('heading', { name: 'Concept CSV Export' });
  }

  // Typeahead: options only appear after typing, none are listed on open
  getConceptSearchInput(): Locator {
    return this.page.getByTestId('csv-export-concept-search-test-id');
  }

  getConceptOptions(): Locator {
    return this.page.getByRole('option');
  }

  getConceptOption(conceptName: string): Locator {
    return this.page.getByRole('option', { name: conceptName, exact: true });
  }

  // Disabled until a concept is selected (it enables shortly after the selection)
  getExportButton(): Locator {
    return this.page.getByTestId('csv-export-button-test-id');
  }

  async searchConcept(searchTerm: string) {
    await this.getConceptSearchInput().click();
    await this.getConceptSearchInput().pressSequentially(searchTerm);
  }

  async selectConceptOption(conceptName: string) {
    await this.getConceptOption(conceptName).click();
  }

  async clickExport() {
    await this.getExportButton().click();
  }

  // Exporting a concept set downloads "<concept name>.zip" on this page (no popup)
  async clickExportAndWaitForDownload(): Promise<Download> {
    const downloadPromise = this.page.waitForEvent('download');
    await this.clickExport();
    return downloadPromise;
  }
}
