import * as fs from 'fs';
import { PageFactory } from '../pages/PageFactory';

export class AdminCsvUploadActions {
  constructor(private readonly bahmni: PageFactory) {}

  async openCsvUpload() {
    await this.bahmni.adminPage.clickTile(this.bahmni.adminPage.TILES.CSV_UPLOAD);
    await this.waitForCsvUploadPage();
  }

  async gotoCsvUpload() {
    await this.bahmni.adminCsvUploadPage.goto();
    await this.waitForCsvUploadPage();
  }

  private async waitForCsvUploadPage() {
    await this.bahmni.adminCsvUploadPage.getPageContainer().waitFor({ state: 'visible', timeout: 20000 });
    await this.bahmni.adminCsvUploadPage.getFileTypeDropdown().waitFor({ state: 'visible', timeout: 20000 });
  }

  async uploadCsv(fileType: string, filePaths: string | string[]) {
    await this.bahmni.adminCsvUploadPage.selectFileType(fileType);
    await this.bahmni.adminCsvUploadPage.uploadFiles(filePaths);
  }

  /** Downloads the error file for an uploaded file and returns its lines (header first). */
  async readErrorFileLines(fileName: string): Promise<string[]> {
    const download = await this.bahmni.adminCsvUploadPage.downloadErrorFile(fileName);
    const content = fs.readFileSync(await download.path(), 'utf8');
    return content.split('\n').filter((line) => line.trim() !== '');
  }
}
