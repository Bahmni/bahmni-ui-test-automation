import { Page } from '@playwright/test';
import { config } from '../../config/env.config';

/**
 * LoginPage class for Bahmni EMR login page
 */
export class LoginPage {
  private readonly page: Page;

  // Locator selectors
  private readonly selectors = {
    usernameInput: '[data-testid="login-username"]',
    passwordInput: '[data-testid="login-password"]',
    loginButton: '[data-testid="login-submit"]',
    pageTitle: 'h1:has-text("Login")',
    helpLink: 'a[href*="bahmni.atlassian.net"]',
  } as const;

  constructor(page: Page) {
    this.page = page;
  }

  /**
   * Navigate to the login page
   */
  async goto() {
    if (!this.page.url().includes('/login')) {
      await this.page.goto(config.urls.login);
    }
    await this.page.waitForLoadState('networkidle');
  }

  async waitForPage() {
    await this.page.waitForURL(/\/login/, { timeout: 10000 });
  }

  /**
   * Perform complete login action
   * @param username - Username to login with
   * @param password - Password to login with
   */
  async login(username: string, password: string) {
    await this.page.locator(this.selectors.usernameInput).fill(username);
    await this.page.locator(this.selectors.passwordInput).fill(password);
    await this.page.locator(this.selectors.loginButton).first().click();
  }
}
