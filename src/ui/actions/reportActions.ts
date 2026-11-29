import { PageFactory } from '../pages/PageFactory';
import { extractPdfTextRuns } from '../../utils/pdfText';

export class ReportActions {
  constructor(private readonly bahmni: PageFactory) {}

  async openReports() {
    await this.bahmni.homePage.goto();
    await this.bahmni.homePage.navigateToModule(this.bahmni.homePage.MODULES.REPORTS);
    await this.bahmni.reportsPage.getFiltersHeading().waitFor({ state: 'visible', timeout: 20000 });
    await this.bahmni.reportsPage.getReportRows().first().waitFor({ state: 'visible', timeout: 20000 });
  }

  async getListedReportNames(): Promise<string[]> {
    return this.bahmni.reportsPage.getReportNames();
  }

  async applyGlobalFilters(dateRange: string, format: string) {
    await this.bahmni.reportsPage.selectGlobalDateRange(dateRange);
    await this.bahmni.reportsPage.selectGlobalFormat(format);
    await this.bahmni.reportsPage.clickApply();
  }

  /** Runs the report now and returns the text runs of the downloaded PDF. */
  async runReportNowAndReadPdf(reportName: string): Promise<{ fileName: string; textRuns: string[] }> {
    const download = await this.bahmni.reportsPage.runReportNow(reportName);
    const filePath = await download.path();
    return { fileName: download.suggestedFilename(), textRuns: extractPdfTextRuns(filePath) };
  }

  /**
   * Runs a report now. Returns the downloaded PDF's name and text when it generates,
   * or the HTTP status when the server fails to generate it.
   */
  async runReportNowAndGetResult(
    reportName: string
  ): Promise<{ generated: true; fileName: string; textRuns: string[] } | { generated: false; httpStatus: number }> {
    const outcome = await this.bahmni.reportsPage.runReportNowAndGetOutcome(reportName);
    if (!outcome.download) return { generated: false, httpStatus: outcome.httpStatus };
    const filePath = await outcome.download.path();
    return { generated: true, fileName: outcome.download.suggestedFilename(), textRuns: extractPdfTextRuns(filePath) };
  }
}
