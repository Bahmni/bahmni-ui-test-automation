import { Page } from '@playwright/test';
import { test, expect } from '../../../../src/api/fixtures/apiFixture';
import {
  setupConsultationContext,
  teardownConsultationContext,
  ConsultationContext,
} from '../../../../src/api/helpers/consultationSetup';
import { PageFactory } from '../../../../src/ui/pages/PageFactory';
import { ActionFactory } from '../../../../src/ui/actions/ActionFactory';

// Known server bugs: Run Now returns a 500 for these reports, so they are not required to produce a PDF
const REPORTS_FAILING_ON_SERVER = ['Form builder form Report'];

test.describe('Reports UI tests', { tag: ['@regression'] }, () => {
  test.beforeEach(async ({ page }) => {
    const actions = new ActionFactory(new PageFactory(page));
    await actions.auth.loginAsAdmin();
    await actions.report.openReports();
  });

  test('Verify reports Home page elements', async ({ page }) => {
    const bahmni = new PageFactory(page);
    const actions = new ActionFactory(bahmni);

    await test.step('Global filters are shown', async () => {
      await expect(bahmni.reportsPage.getGlobalDateRangeSelect()).toBeVisible();
      await expect(bahmni.reportsPage.getGlobalStartDateInput()).toBeVisible();
      await expect(bahmni.reportsPage.getGlobalEndDateInput()).toBeVisible();
      await expect(bahmni.reportsPage.getGlobalFormatSelect()).toBeVisible();
      await expect(bahmni.reportsPage.getApplyButton()).toBeVisible();
      await expect(bahmni.reportsPage.getResetButton()).toBeVisible();
    });

    const reportNames = await actions.report.getListedReportNames();
    expect(reportNames.length).toBeGreaterThan(0);

    for (const name of reportNames) {
      await test.step(`Filters shown for "${name}"`, async () => {
        await expect(bahmni.reportsPage.getRowStartDateInput(name)).toBeVisible();
        await expect(bahmni.reportsPage.getRowEndDateInput(name)).toBeVisible();
        await expect(bahmni.reportsPage.getRowFormatSelect(name)).toBeVisible();
        await expect(bahmni.reportsPage.getRowOptionsButton(name)).toBeVisible();
      });
    }

    const { LAST_7_DAYS } = bahmni.reportsPage.DATE_RANGES;
    const { CSV } = bahmni.reportsPage.FORMATS;

    await test.step(`Select "${LAST_7_DAYS}" and verify global start and end dates are set`, async () => {
      await bahmni.reportsPage.selectGlobalDateRange(LAST_7_DAYS);
      await expect(bahmni.reportsPage.getGlobalDateRangeSelect()).toContainText(LAST_7_DAYS);
      await expect(bahmni.reportsPage.getGlobalStartDateInput()).not.toHaveValue('');
      await expect(bahmni.reportsPage.getGlobalEndDateInput()).not.toHaveValue('');
    });

    await test.step(`Select format "${CSV}" and apply`, async () => {
      await bahmni.reportsPage.selectGlobalFormat(CSV);
      await bahmni.reportsPage.clickApply();
    });

    await test.step('Applied filters are set for every report', async () => {
      // Row start/end dates only populate after Apply, so compare them to the global dates
      const startDate = await bahmni.reportsPage.getGlobalStartDateInput().inputValue();
      const endDate = await bahmni.reportsPage.getGlobalEndDateInput().inputValue();
      for (const name of reportNames) {
        await expect(bahmni.reportsPage.getRowStartDateInput(name), `${name} start date`).toHaveValue(startDate);
        await expect(bahmni.reportsPage.getRowEndDateInput(name), `${name} end date`).toHaveValue(endDate);
        await expect(bahmni.reportsPage.getRowFormatSelect(name), `${name} format`).toContainText(CSV);
      }
    });
  });

  test.describe('Run Now generates the Visit Report', () => {
    let apiContext: ConsultationContext;
    let patientIdentifier: string;

    // Prerequisite: a new patient with an active OPD visit, so the report has at least one known row
    test.beforeAll(async ({ api }) => {
      apiContext = await setupConsultationContext(api);
      const { body } = await api.patient.getById(apiContext.patientUuid);
      patientIdentifier = body.identifier[0].value;
    });

    test.afterAll(async ({ api }) => {
      await teardownConsultationContext(api, apiContext);
    });

    const reportName = 'Visit Report';

    // Applies Last 7 Days + PDF, runs the report and returns its date range and PDF contents
    async function runVisitReportForLast7Days(page: Page) {
      const bahmni = new PageFactory(page);
      const actions = new ActionFactory(bahmni);
      const { LAST_7_DAYS } = bahmni.reportsPage.DATE_RANGES;
      const { PDF } = bahmni.reportsPage.FORMATS;

      await actions.report.applyGlobalFilters(LAST_7_DAYS, PDF);
      await expect(bahmni.reportsPage.getRowFormatSelect(reportName)).toContainText(PDF);
      // dd/mm/yyyy in the UI -> yyyy-mm-dd in the generated report header
      const toIso = (d: string) => d.split('/').reverse().join('-');
      const startDate = toIso(await bahmni.reportsPage.getRowStartDateInput(reportName).inputValue());
      const endDate = toIso(await bahmni.reportsPage.getRowEndDateInput(reportName).inputValue());
      const pdf = await actions.report.runReportNowAndReadPdf(reportName);
      return { startDate, endDate, ...pdf };
    }

    test('Run Now generates a PDF Visit Report with data for the last 7 days', async ({ page }) => {
      const { startDate, endDate, fileName, textRuns } = await runVisitReportForLast7Days(page);

      expect(fileName).toBe(`${reportName}.pdf`);
      expect(textRuns).toContain(reportName);
      expect(textRuns).toContain(`From ${startDate} to ${endDate}`);
      const lastHeaderIndex = textRuns.lastIndexOf('Visit Id');
      expect(lastHeaderIndex, 'report column headers found').toBeGreaterThan(-1);
      expect(textRuns.length - lastHeaderIndex - 1, 'report has data rows after the headers').toBeGreaterThan(0);
    });

    test('Visit Report lists the patient created in the prerequisite', async ({ page }) => {
      const { textRuns } = await runVisitReportForLast7Days(page);

      expect(textRuns, 'report lists the patient created in the prerequisite').toContain(patientIdentifier);
    });
  });

  test('Run Now generates a valid PDF for every listed report', async ({ page }) => {
    const bahmni = new PageFactory(page);
    const actions = new ActionFactory(bahmni);
    const { LAST_7_DAYS } = bahmni.reportsPage.DATE_RANGES;
    const { PDF } = bahmni.reportsPage.FORMATS;
    test.setTimeout(10 * 60_000);

    const reportNames = await actions.report.getListedReportNames();
    expect(reportNames.length).toBeGreaterThan(0);

    await actions.report.applyGlobalFilters(LAST_7_DAYS, PDF);
    // Row dates only populate after Apply (dd/mm/yyyy in the UI, yyyy-mm-dd in the generated report header)
    const toIso = (d: string) => d.split('/').reverse().join('-');
    const startDate = toIso(await bahmni.reportsPage.getRowStartDateInput(reportNames[0]).inputValue());
    const endDate = toIso(await bahmni.reportsPage.getRowEndDateInput(reportNames[0]).inputValue());

    for (const name of reportNames) {
      await test.step(`Run Now: ${name}`, async () => {
        await expect(bahmni.reportsPage.getRowFormatSelect(name)).toContainText(PDF);
        const result = await actions.report.runReportNowAndGetResult(name);

        if (!result.generated && REPORTS_FAILING_ON_SERVER.includes(name)) {
          test.info().annotations.push({ type: 'known-bug', description: `${name}: HTTP ${result.httpStatus}` });
          return;
        }

        expect(result.generated, `${name} generated a PDF`).toBe(true);
        if (!result.generated) return;
        // The file is named after the report, and "/" in a report name becomes "_"
        expect(result.fileName).toBe(`${name.replace(/\//g, '_')}.pdf`);
        expect(result.textRuns, 'report title').toContain(name);
        expect(result.textRuns, 'report date range').toContain(`From ${startDate} to ${endDate}`);
        expect(result.textRuns.some((run) => run.startsWith('Report Generated On:')), 'generated-on line').toBe(true);
        expect(result.textRuns.length, 'report has content beyond the header').toBeGreaterThan(4);
      });
    }
  });
});
