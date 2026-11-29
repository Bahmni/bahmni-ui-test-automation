import { Page, Locator, Download } from '@playwright/test';

/**
 * ReportsPage for the Reports module of the redesigned Bahmni UI.
 * URL: ${BASE_URL}/bahmni-v2/reports/ (reached via the Reports module on the home page)
 */
export class ReportsPage {
  private readonly page: Page;

  readonly DATE_RANGES = {
    TODAY: 'Today',
    THIS_MONTH: 'This Month',
    PREVIOUS_MONTH: 'Previous Month',
    THIS_QUARTER: 'This Quarter',
    THIS_YEAR: 'This Year',
    LAST_7_DAYS: 'Last 7 Days',
    LAST_30_DAYS: 'Last 30 Days',
  } as const;

  readonly FORMATS = {
    PDF: 'PDF',
    CSV: 'CSV',
    HTML: 'HTML',
    EXCEL: 'Excel',
    CUSTOM_EXCEL: 'Custom Excel',
    ODS: 'ODS',
  } as const;

  constructor(page: Page) {
    this.page = page;
  }

  // ---- Global filters panel ----
  getFiltersHeading(): Locator {
    return this.page.getByRole('heading', { name: 'Filters' });
  }

  // The global filter inputs come first in the DOM, before the per-row inputs
  getGlobalDateRangeSelect(): Locator {
    return this.page.getByRole('combobox', { name: 'Select Date Range' });
  }

  getGlobalStartDateInput(): Locator {
    return this.page.getByRole('textbox', { name: 'Start Date' }).first();
  }

  getGlobalEndDateInput(): Locator {
    return this.page.getByRole('textbox', { name: 'End Date' }).first();
  }

  getGlobalFormatSelect(): Locator {
    return this.page.getByRole('combobox', { name: 'Format' }).first();
  }

  async selectGlobalDateRange(range: string) {
    await this.getGlobalDateRangeSelect().click();
    await this.page.getByRole('option', { name: range, exact: true }).click();
  }

  async selectGlobalFormat(format: string) {
    await this.getGlobalFormatSelect().click();
    await this.page.getByRole('option', { name: format, exact: true }).click();
  }

  async clickApply() {
    await this.getApplyButton().click();
  }

  getApplyButton(): Locator {
    return this.page.getByRole('button', { name: 'Apply' });
  }

  getResetButton(): Locator {
    return this.page.getByRole('button', { name: 'Reset' });
  }

  // ---- Reports table ----
  getReportsTable(): Locator {
    return this.page.getByRole('table', { name: 'Reports table' });
  }

  getReportRows(): Locator {
    return this.getReportsTable()
      .getByRole('row')
      .filter({ has: this.page.getByRole('cell') });
  }

  async getReportNames(): Promise<string[]> {
    // Fallback: the name is the first cell of each row
    const names = await this.getReportRows().locator('td:first-child').allTextContents();
    return names.map((n) => n.trim()).filter(Boolean);
  }

  getReportRow(reportName: string): Locator {
    return this.getReportRows().filter({ has: this.page.getByRole('cell', { name: reportName, exact: true }) });
  }

  getRowStartDateInput(reportName: string): Locator {
    return this.getReportRow(reportName).getByRole('textbox', { name: 'Start Date' });
  }

  getRowEndDateInput(reportName: string): Locator {
    return this.getReportRow(reportName).getByRole('textbox', { name: 'End Date' });
  }

  getRowFormatSelect(reportName: string): Locator {
    return this.getReportRow(reportName).getByRole('combobox', { name: 'Format' });
  }

  getRowOptionsButton(reportName: string): Locator {
    return this.getReportRow(reportName).getByRole('button', { name: 'Options' });
  }

  getRowActionMenuItem(name: string): Locator {
    return this.page.getByRole('menuitem', { name, exact: true });
  }

  // Run Now opens a popup window, and the file download fires on that popup, not on the main page
  async runReportNow(reportName: string): Promise<Download> {
    await this.getRowOptionsButton(reportName).click();
    const popupPromise = this.page.waitForEvent('popup');
    await this.getRowActionMenuItem('Run Now').click();
    const popup = await popupPromise;
    return popup.waitForEvent('download', { timeout: 60000 });
  }

  /**
   * Runs the report and reports what happened. Run Now opens a popup that starts a download about 100ms
   * later and closes itself right after, so the listeners are attached the moment the popup is created.
   * A report that fails on the server leaves the popup on an error page instead of downloading.
   */
  async runReportNowAndGetOutcome(
    reportName: string
  ): Promise<{ download: Download } | { download: null; httpStatus: number }> {
    const context = this.page.context();
    const outcomePromise = new Promise<{ download: Download } | { download: null; httpStatus: number }>((resolve) => {
      const onPopup = (popup: Page) => {
        context.off('page', onPopup);
        popup.once('download', (download) => resolve({ download }));
        popup.on('response', (response) => {
          if (response.request().isNavigationRequest() && response.status() >= 400) {
            resolve({ download: null, httpStatus: response.status() });
          }
        });
      };
      context.on('page', onPopup);
    });
    await this.getRowOptionsButton(reportName).click();
    await this.getRowActionMenuItem('Run Now').click();
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`Run Now for "${reportName}" neither downloaded a file nor failed`)), 60000)
    );
    return Promise.race([outcomePromise, timeout]);
  }

  async setRowStartDate(reportName: string, date: string) {
    await this.getRowStartDateInput(reportName).fill(date);
  }

  async setRowEndDate(reportName: string, date: string) {
    await this.getRowEndDateInput(reportName).fill(date);
  }
}
