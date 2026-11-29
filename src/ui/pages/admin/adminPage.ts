import { Page, Locator } from '@playwright/test';

/**
 * AdminPage for the Admin module landing page of the redesigned Bahmni UI.
 * URL: ${BASE_URL}/bahmni-v2/admin/ (reached via the Admin module on the home page)
 */
export class AdminPage {
  private readonly page: Page;

  // Tile keys match the app's test ids: app-tile-bahmni.admin.<key>
  readonly TILES = {
    CSV_UPLOAD: 'csv',
    CSV_EXPORT: 'csvExport',
    AUDIT_LOG: 'auditLog',
    ORDER_SET: 'orderSet',
    BEDS: 'adt',
  } as const;

  constructor(page: Page) {
    this.page = page;
  }

  getModulesContainer(): Locator {
    return this.page.getByTestId('admin-modules-test-id');
  }

  getTile(tileKey: string): Locator {
    return this.page.getByTestId(`app-tile-bahmni.admin.${tileKey}`);
  }

  getAllTiles(): Locator {
    return this.page.locator('[data-testid^="app-tile-bahmni.admin."]');
  }

  async clickTile(tileKey: string) {
    await this.getTile(tileKey).click();
  }
}
