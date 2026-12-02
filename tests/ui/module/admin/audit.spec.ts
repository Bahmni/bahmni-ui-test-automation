import { test, expect, request } from '@playwright/test';
import { PageFactory } from '../../../../src/ui/pages/PageFactory';
import { ActionFactory } from '../../../../src/ui/actions/ActionFactory';
import { ApiFactory } from '../../../../src/api/ApiFactory';
import { generatePatientData } from '../../../../test-data/common/patientData';

const REGISTER_PATIENT_EVENT = 'REGISTER_NEW_PATIENT';
const NO_RESULTS_MESSAGE = 'No matching events found for given criteria !!';

test.describe('Admin audit log tests', { tag: ['@regression'] }, () => {
  const createdPatientIds: string[] = [];

  test.afterEach(async () => {
    if (createdPatientIds.length === 0) return;
    const apiContext = await request.newContext({ ignoreHTTPSErrors: true });
    const api = new ApiFactory(apiContext);
    try {
      for (const id of createdPatientIds) {
        const { body } = await api.patient.search(id);
        const uuid = body.entry?.[0]?.resource.id;
        if (uuid) await api.patient.delete(uuid);
      }
    } finally {
      createdPatientIds.length = 0;
      await apiContext.dispose();
    }
  });

  test('Audit log shows the filters and events table', async ({ page }) => {
    const bahmni = new PageFactory(page);
    const actions = new ActionFactory(bahmni);

    await actions.auth.loginAsAdmin();
    await actions.admin.openAdmin();
    await actions.adminAuditLog.openAuditLog();

    const auditLog = bahmni.adminAuditLogPage;
    await expect(auditLog.getStartDateInput()).toBeVisible();
    await expect(auditLog.getStartTimeInput()).toBeVisible();
    await expect(auditLog.getUsernameInput()).toBeVisible();
    await expect(auditLog.getPatientIdInput()).toBeVisible();
    await expect(auditLog.getApplyButton()).toBeVisible();
    await expect(auditLog.getResetButton()).toBeVisible();
    await expect(auditLog.getAuditLogTable()).toBeVisible();
    // Every audit event row exposes all the columns
    for (const columnKey of Object.values(auditLog.COLUMNS)) {
      await expect(auditLog.getColumnCells(columnKey).first(), `column "${columnKey}" is present`).toBeAttached();
    }
  });

  test('Filtering by username shows only that user events', async ({ page }) => {
    const bahmni = new PageFactory(page);
    const actions = new ActionFactory(bahmni);

    await actions.auth.loginAsAdmin();
    await actions.adminAuditLog.gotoAuditLog();
    const adminUsername = (
      await bahmni.adminAuditLogPage.getColumnValues(bahmni.adminAuditLogPage.COLUMNS.USERNAME)
    )[0];

    await actions.adminAuditLog.applyFilters({ username: adminUsername });

    await expect(bahmni.adminAuditLogPage.getAuditLogRows().first()).toBeVisible();
    await expect
      .poll(async () => {
        const users = await bahmni.adminAuditLogPage.getColumnValues(bahmni.adminAuditLogPage.COLUMNS.USERNAME);
        return users.length > 0 && users.every((u) => u === adminUsername);
      })
      .toBe(true);
  });

  test('Filtering by patient ID shows the registration event for a newly registered patient', async ({ page }) => {
    const bahmni = new PageFactory(page);
    const actions = new ActionFactory(bahmni);

    // Prerequisite: register a patient through the UI so the audit log has a known event for them
    await actions.auth.loginAsAdmin();
    const patientId = await actions.registration.registerPatient(generatePatientData());
    createdPatientIds.push(patientId);

    await actions.adminAuditLog.gotoAuditLog();
    await actions.adminAuditLog.applyFilters({ patientId });

    const auditLog = bahmni.adminAuditLogPage;
    await expect(auditLog.getRowsContaining(REGISTER_PATIENT_EVENT).first()).toBeVisible();
    await expect
      .poll(async () => {
        const ids = await auditLog.getColumnValues(auditLog.COLUMNS.PATIENT_ID);
        return ids.length > 0 && ids.every((id) => id === patientId);
      })
      .toBe(true);
    expect(await auditLog.getColumnValues(auditLog.COLUMNS.EVENT_TYPE)).toContain(REGISTER_PATIENT_EVENT);
    expect(await auditLog.getColumnValues(auditLog.COLUMNS.MODULE)).toContain('Registration');
  });

  test('Filter with no matching events shows the empty message and Reset restores the list', async ({ page }) => {
    const bahmni = new PageFactory(page);
    const actions = new ActionFactory(bahmni);

    await actions.auth.loginAsAdmin();
    await actions.adminAuditLog.gotoAuditLog();
    const auditLog = bahmni.adminAuditLogPage;
    const unfilteredCount = await auditLog.getAuditLogRows().count();

    await actions.adminAuditLog.applyFilters({ patientId: 'NOSUCHPATIENT999' });
    await expect(auditLog.getAuditLogTable()).toContainText(NO_RESULTS_MESSAGE);

    await actions.adminAuditLog.resetFilters();
    await expect(auditLog.getPatientIdInput()).toHaveValue('');
    await expect(auditLog.getUsernameInput()).toHaveValue('');
    await expect(auditLog.getAuditLogTable()).not.toContainText(NO_RESULTS_MESSAGE);
    // The log is instance-wide and append-only, so other tests keep adding events while this one
    // runs - the count after Reset can only grow from the baseline, never shrink below it.
    await expect.poll(async () => auditLog.getAuditLogRows().count()).toBeGreaterThanOrEqual(unfilteredCount);
  });
});
