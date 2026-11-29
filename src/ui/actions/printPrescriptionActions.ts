import { PageFactory } from '../pages/PageFactory';
import { RenderedPrescription } from '../pages/printPrescriptionPage';
import { htmlToText } from '../../utils/htmlText';

export interface PrintedPrescription extends RenderedPrescription {
  /** The prescription's visible text, whitespace collapsed. */
  text: string;
}

export class PrintPrescriptionActions {
  constructor(private readonly bahmni: PageFactory) {}

  /**
   * Prints the prescription for a consultation encounter from the dashboard header.
   * @param index 0 is the most recent consultation encounter
   */
  async printPrescriptionForConsultation(index = 0): Promise<PrintedPrescription> {
    const printPage = this.bahmni.printPrescriptionPage;
    await printPage.openPrintPrescriptionMenu();
    await printPage.getEncounterDialog().waitFor({ state: 'visible', timeout: 10000 });
    const entry = printPage.getEncounterEntries(printPage.ENCOUNTER_TYPES.CONSULTATION).nth(index);
    const rendered = await printPage.selectEncounterAndCaptureRender(entry);
    return { ...rendered, text: htmlToText(rendered.html) };
  }

  /** Prints the visit's latest medications from the dashboard header. */
  async printLatestMedications(): Promise<PrintedPrescription> {
    const rendered = await this.bahmni.printPrescriptionPage.clickPrintLatestMedicationsAndCaptureRender();
    return { ...rendered, text: htmlToText(rendered.html) };
  }
}
