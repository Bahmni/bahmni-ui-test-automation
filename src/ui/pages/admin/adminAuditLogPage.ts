import { Page, Locator } from '@playwright/test';
import { config } from '../../../config/env.config';

/**
 * AdminAuditLogPage for the Admin > Audit Log screen.
 * URL: ${BASE_URL}/bahmni-v2/admin/auditlog (also reachable from the Audit Log tile on the Admin page)
 */
export class AdminAuditLogPage {
  private readonly page: Page;

  // Column keys match the app's cell test ids: table-cell-<rowId>-<key>
  readonly COLUMNS = {
    EVENT_ID: 'auditLogId',
    CREATED_AT: 'dateCreated',
    EVENT_TYPE: 'eventType',
    USERNAME: 'userId',
    PATIENT_ID: 'patientId',
    MESSAGE: 'message',
    MODULE: 'module',
  } as const;

  constructor(page: Page) {
    this.page = page;
  }

  async goto() {
    await this.page.goto(`${config.baseUrl}/bahmni-v2/admin/auditlog`);
  }

  getPageContainer(): Locator {
    return this.page.getByTestId('admin-audit-log-page-test-id');
  }

  // ---- Filters ----
  getStartDateInput(): Locator {
    return this.page.getByTestId('audit-log-start-date-input');
  }

  getStartTimeInput(): Locator {
    return this.page.getByTestId('audit-log-start-time-input');
  }

  getUsernameInput(): Locator {
    return this.page.getByTestId('audit-log-username-input');
  }

  getPatientIdInput(): Locator {
    return this.page.getByTestId('audit-log-patient-id-input');
  }

  getApplyButton(): Locator {
    return this.page.getByTestId('audit-log-apply-button');
  }

  getResetButton(): Locator {
    return this.page.getByTestId('audit-log-reset-button');
  }

  async fillStartDate(date: string) {
    await this.getStartDateInput().fill(date);
  }

  async fillStartTime(time: string) {
    await this.getStartTimeInput().fill(time);
  }

  async fillUsername(username: string) {
    await this.getUsernameInput().fill(username);
  }

  async fillPatientId(patientId: string) {
    await this.getPatientIdInput().fill(patientId);
  }

  async clickApply() {
    await this.getApplyButton().click();
  }

  async clickReset() {
    await this.getResetButton().click();
  }

  // ---- Audit log events table ----
  getAuditLogTable(): Locator {
    return this.page.getByRole('table', { name: 'Audit Log Events' });
  }

  getAuditLogRows(): Locator {
    return this.getAuditLogTable().locator('tbody tr');
  }

  // Cells are scoped to the table body so the column header cells are not matched
  getColumnCells(columnKey: string): Locator {
    return this.getAuditLogRows().locator(`[data-testid$="-${columnKey}"]`);
  }

  async getColumnValues(columnKey: string): Promise<string[]> {
    const values = await this.getColumnCells(columnKey).allTextContents();
    return values.map((v) => v.trim());
  }

  // Fallback: rows carry numeric test ids, so match a row by its text (e.g. an event type or patient id)
  getRowsContaining(text: string): Locator {
    return this.getAuditLogRows().filter({ hasText: text });
  }

  // ---- Pagination ----
  getPagination(): Locator {
    return this.page.getByRole('navigation', { name: 'pagination' });
  }

  getNextPageButton(): Locator {
    return this.getPagination().getByRole('button', { name: 'Next' });
  }

  getPageButton(pageNumber: number): Locator {
    return this.getPagination().getByRole('button', { name: String(pageNumber), exact: true });
  }

  async clickNextPage() {
    await this.getNextPageButton().click();
  }
}
