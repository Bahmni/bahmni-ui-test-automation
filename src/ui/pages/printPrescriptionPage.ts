import { Page, Locator } from '@playwright/test';

export interface RenderedPrescription {
  status: number;
  request: { templateId: string; format: string; context: Record<string, string> };
  html: string;
}

/**
 * PrintPrescriptionPage covers the print controls in the clinical dashboard header: the
 * "Print latest medications" split button, its "Print prescription" menu item and the
 * "Select encounter for prescription print" dialog.
 * Neither print action downloads a file: the page asks the server to render a template
 * (POST .../bahmnicore/template/api/render) and prints the returned HTML.
 *  - Print prescription, then an encounter: template PRESCRIPTION_ENCOUNTER_V1, for that encounter.
 *  - Print latest medications: template PRESCRIPTION_V1, for the whole visit.
 */
export class PrintPrescriptionPage {
  private readonly page: Page;

  readonly ENCOUNTER_TYPES = { CONSULTATION: 'Consultation', OPD: 'OPD' } as const;

  constructor(page: Page) {
    this.page = page;
  }

  getPrintLatestMedicationsButton(): Locator {
    return this.page.getByRole('button', { name: 'Print latest medications' });
  }

  // Fallback: the chevron has no test id or label, so find the split button's container and take its popup toggle
  getPrintMenuToggle(): Locator {
    return this.getPrintLatestMedicationsButton()
      .locator('xpath=ancestor::*[.//button[@aria-haspopup="true"]][1]')
      .locator('button[aria-haspopup="true"]')
      .first();
  }

  getPrintPrescriptionMenuItem(): Locator {
    return this.page.getByRole('menuitem', { name: 'Print prescription' });
  }

  getEncounterDialog(): Locator {
    return this.page.getByRole('dialog').filter({ hasText: 'Select encounter for prescription print' });
  }

  // Fallback: the entries are not buttons or list items with roles, so match their title text, newest first
  getEncounterEntries(encounterType: string): Locator {
    return this.getEncounterDialog().getByText(encounterType, { exact: true });
  }

  async openPrintPrescriptionMenu() {
    await this.getPrintMenuToggle().click();
    await this.getPrintPrescriptionMenuItem().click();
  }

  /**
   * Runs an action that makes the page ask the server to render a document, and returns the render request the
   * page sent and the server's answer. A failed render answers with an error message and no HTML, so html is ''.
   */
  private async captureRender(trigger: () => Promise<void>): Promise<RenderedPrescription> {
    const responsePromise = this.page.waitForResponse((response) => response.url().includes('/template/api/render'), {
      timeout: 30000,
    });
    await trigger();
    const response = await responsePromise;
    const body = (await response.json()) as { html?: string };
    return { status: response.status(), request: response.request().postDataJSON(), html: body.html ?? '' };
  }

  /** Picks the encounter in the dialog and captures the encounter prescription that is rendered. */
  async selectEncounterAndCaptureRender(entry: Locator): Promise<RenderedPrescription> {
    return this.captureRender(() => entry.click());
  }

  /** Clicks "Print latest medications" and captures the visit's medications document that is rendered. */
  async clickPrintLatestMedicationsAndCaptureRender(): Promise<RenderedPrescription> {
    return this.captureRender(() => this.getPrintLatestMedicationsButton().click());
  }
}
