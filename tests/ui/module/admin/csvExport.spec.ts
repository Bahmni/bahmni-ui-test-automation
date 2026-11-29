import { test, expect } from '@playwright/test';
import { PageFactory } from '../../../../src/ui/pages/PageFactory';
import { ActionFactory } from '../../../../src/ui/actions/ActionFactory';
import { listZipEntryNames } from '../../../../src/utils/zipEntries';

// Concept set present in the standard environment's concept dictionary
const CONCEPT_SET_NAME = 'Pulse set';

test.describe('Admin CSV export tests', { tag: ['@regression'] }, () => {
  test.beforeEach(async ({ page }) => {
    const actions = new ActionFactory(new PageFactory(page));
    await actions.auth.loginAsAdmin();
    await actions.admin.openAdmin();
    await actions.adminCsvExport.openCsvExport();
  });

  test('CSV export page shows the concept search and a disabled Export button', async ({ page }) => {
    const exportPage = new PageFactory(page).adminCsvExportPage;

    await expect(exportPage.getHeading()).toBeVisible();
    await expect(exportPage.getConceptSearchInput()).toBeVisible();
    await expect(exportPage.getExportButton()).toBeDisabled();
  });

  test('Export is enabled after selecting a concept set and downloads its zip', async ({ page }) => {
    const bahmni = new PageFactory(page);
    const actions = new ActionFactory(bahmni);

    await actions.adminCsvExport.selectConcept(CONCEPT_SET_NAME);
    await expect(bahmni.adminCsvExportPage.getConceptSearchInput()).toHaveValue(CONCEPT_SET_NAME);
    await expect(bahmni.adminCsvExportPage.getExportButton()).toBeEnabled();

    const download = await bahmni.adminCsvExportPage.clickExportAndWaitForDownload();

    expect(download.suggestedFilename()).toBe(`${CONCEPT_SET_NAME}.zip`);
    const entries = listZipEntryNames(await download.path());
    expect(entries).toEqual(expect.arrayContaining(['concept_sets.csv', 'concepts.csv']));
  });
});
