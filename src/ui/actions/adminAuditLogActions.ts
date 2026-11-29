import { PageFactory } from '../pages/PageFactory';

export interface AuditLogFilters {
  startDate?: string;
  startTime?: string;
  username?: string;
  patientId?: string;
}

export class AdminAuditLogActions {
  constructor(private readonly bahmni: PageFactory) {}

  async openAuditLog() {
    await this.bahmni.adminPage.clickTile(this.bahmni.adminPage.TILES.AUDIT_LOG);
    await this.waitForAuditLogPage();
  }

  async gotoAuditLog() {
    await this.bahmni.adminAuditLogPage.goto();
    await this.waitForAuditLogPage();
  }

  private async waitForAuditLogPage() {
    await this.bahmni.adminAuditLogPage.getPageContainer().waitFor({ state: 'visible', timeout: 20000 });
    await this.bahmni.adminAuditLogPage.getAuditLogRows().first().waitFor({ state: 'visible', timeout: 20000 });
  }

  /** Fills whichever filters are given and clicks Apply. */
  async applyFilters(filters: AuditLogFilters) {
    const auditLogPage = this.bahmni.adminAuditLogPage;
    if (filters.startDate) await auditLogPage.fillStartDate(filters.startDate);
    if (filters.startTime) await auditLogPage.fillStartTime(filters.startTime);
    if (filters.username) await auditLogPage.fillUsername(filters.username);
    if (filters.patientId) await auditLogPage.fillPatientId(filters.patientId);
    await auditLogPage.clickApply();
  }

  async resetFilters() {
    await this.bahmni.adminAuditLogPage.clickReset();
  }
}
