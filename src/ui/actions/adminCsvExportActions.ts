import { Download } from '@playwright/test';
import { PageFactory } from '../pages/PageFactory';

export class AdminCsvExportActions {
  constructor(private readonly bahmni: PageFactory) {}

  async openCsvExport() {
    await this.bahmni.adminPage.clickTile(this.bahmni.adminPage.TILES.CSV_EXPORT);
    await this.waitForCsvExportPage();
  }

  async gotoCsvExport() {
    await this.bahmni.adminCsvExportPage.goto();
    await this.waitForCsvExportPage();
  }

  private async waitForCsvExportPage() {
    await this.bahmni.adminCsvExportPage.getPageContainer().waitFor({ state: 'visible', timeout: 20000 });
    await this.bahmni.adminCsvExportPage.getConceptSearchInput().waitFor({ state: 'visible', timeout: 20000 });
  }

  /** Types the concept name and picks the exact match from the typeahead results. */
  async selectConcept(conceptName: string) {
    const exportPage = this.bahmni.adminCsvExportPage;
    await exportPage.searchConcept(conceptName);
    await exportPage.getConceptOption(conceptName).waitFor({ state: 'visible', timeout: 10000 });
    await exportPage.selectConceptOption(conceptName);
  }

  /** Selects the concept set and exports it, returning the downloaded zip. */
  async exportConceptSet(conceptName: string): Promise<Download> {
    await this.selectConcept(conceptName);
    await this.bahmni.adminCsvExportPage.getExportButton().waitFor({ state: 'visible' });
    return this.bahmni.adminCsvExportPage.clickExportAndWaitForDownload();
  }
}
