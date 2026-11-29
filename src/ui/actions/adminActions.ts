import { PageFactory } from '../pages/PageFactory';

export class AdminActions {
  constructor(private readonly bahmni: PageFactory) {}

  async openAdmin() {
    await this.bahmni.homePage.goto();
    await this.bahmni.homePage.navigateToModule(this.bahmni.homePage.MODULES.ADMIN);
    await this.bahmni.adminPage.getModulesContainer().waitFor({ state: 'visible', timeout: 20000 });
  }

  async openTile(tileKey: string) {
    await this.bahmni.adminPage.clickTile(tileKey);
  }
}
