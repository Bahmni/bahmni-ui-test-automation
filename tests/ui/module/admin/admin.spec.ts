import { test, expect } from '../../../../src/api/fixtures/apiFixture';
import { PageFactory } from '../../../../src/ui/pages/PageFactory';
import { ActionFactory } from '../../../../src/ui/actions/ActionFactory';

const ADMIN_PRIVILEGE = 'app:admin';

test.describe('Admin module tests', { tag: ['@regression'] }, () => {
  test.describe('User with app:admin privilege', () => {
    // Prerequisite: the user under test must hold the app:admin privilege
    test.beforeAll(async ({ api }) => {
      expect(await api.user.hasPrivilege(ADMIN_PRIVILEGE, 'doctor'), `doctor user has ${ADMIN_PRIVILEGE}`).toBe(true);
    });

    test('sees all the tiles on the Admin page', async ({ page }) => {
      const bahmni = new PageFactory(page);
      const actions = new ActionFactory(bahmni);

      await actions.auth.loginAsDoctor();
      await actions.admin.openAdmin();

      for (const tileKey of Object.values(bahmni.adminPage.TILES)) {
        await expect(bahmni.adminPage.getTile(tileKey), `tile "${tileKey}" is visible`).toBeVisible();
      }
      await expect(bahmni.adminPage.getAllTiles()).toHaveCount(Object.keys(bahmni.adminPage.TILES).length);
    });
  });
});
