import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { test, expect } from '../../../../src/api/fixtures/apiFixture';
import { PageFactory } from '../../../../src/ui/pages/PageFactory';
import { ActionFactory } from '../../../../src/ui/actions/ActionFactory';

const UPLOADED_FILES_COLUMNS = ['Name', 'Date', 'Status', 'Error Message', 'Download'];
const STATUS_IN_PROGRESS = 'In progress';
const STATUS_COMPLETED = 'Completed';
const REFRESH_INTERVAL_MS = 10_000;
const IMPORT_TIMEOUT_MS = 90_000;
const FAILURE_SESSION_TIMEOUT_MS = 15 * 60_000;
const STATUS_COMPLETED_WITH_ERRORS = 'Completed with errors';
const STATUS_ERROR = 'Error';
const FAILED_RECORDS_MESSAGE = 'Some records failed. Download the Error File for details.';
const CONCEPT_FILE_NAME_PATTERN = /concept-\S+?\.csv/;
const UPLOADED_FILE_NAME_PATTERN = /[A-Za-z0-9]+-\d{4}-\S+?\.csv/;

test.describe('Admin CSV import tests', { tag: ['@regression'] }, () => {
  // All three tests upload "Concept" type CSVs to the same instance-wide Uploaded Files table, and
  // the server-generated filename carries nothing that ties it back to a specific test. Under
  // fullyParallel, two of these tests uploading at the same moment can't be told apart by filename,
  // so each one could pick up the other's row. Serializing them (this file is the only one that
  // touches this page) removes that ambiguity.
  test.describe.configure({ mode: 'serial' });

  const createdConceptNames: string[] = [];
  const tempDirs: string[] = [];

  test.beforeEach(async ({ page }) => {
    const actions = new ActionFactory(new PageFactory(page));
    await actions.auth.loginAsAdmin();
    await actions.admin.openAdmin();
    await actions.adminCsvUpload.openCsvUpload();
  });

  test.afterAll(async ({ api }) => {
    // Remove the concepts created by the import, then the temp CSV files
    for (const name of createdConceptNames) {
      const { body } = await api.concept.searchByName(name);
      for (const concept of body.results.filter((c) => c.display === name)) {
        await api.concept.purge(concept.uuid);
      }
    }
    createdConceptNames.length = 0;
    for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
    tempDirs.length = 0;
  });

  test('Verify CSV import page elements and import a concept CSV successfully', async ({ page, api }) => {
    test.setTimeout(IMPORT_TIMEOUT_MS + 60_000);
    const bahmni = new PageFactory(page);
    const actions = new ActionFactory(bahmni);
    const csvUpload = bahmni.adminCsvUploadPage;

    await test.step('Selector, upload button and uploaded files table are shown', async () => {
      await expect(csvUpload.getFileTypeDropdown()).toBeVisible();
      await expect(csvUpload.getUploadButton()).toBeVisible();
      await expect(csvUpload.getUploadedFilesTable()).toBeVisible();
      for (const column of UPLOADED_FILES_COLUMNS) {
        await expect(csvUpload.getUploadedFilesTable().getByRole('columnheader', { name: column })).toBeVisible();
      }
    });

    await test.step('File type dropdown lists all the supported import types', async () => {
      const expectedTypes = Object.values(csvUpload.FILE_TYPES);
      await csvUpload.getFileTypeDropdown().click();
      await expect(page.getByRole('option')).toHaveText(expectedTypes);
      await page.keyboard.press('Escape');
    });

    await test.step('Upload button is disabled until a file type is selected', async () => {
      await expect(csvUpload.getUploadButton()).toBeDisabled();
      await csvUpload.selectFileType(csvUpload.FILE_TYPES.PATIENT);
      await expect(csvUpload.getFileTypeDropdown()).toContainText(csvUpload.FILE_TYPES.PATIENT);
      await expect(csvUpload.getUploadButton()).toBeEnabled();
    });

    // Prerequisite for the import: a CSV with one uniquely named concept
    const conceptName = `AutoImport Concept ${Date.now()}`;
    createdConceptNames.push(conceptName);
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'csvimport-'));
    tempDirs.push(tempDir);
    const csvPath = path.join(tempDir, 'concept.csv');
    fs.writeFileSync(
      csvPath,
      `uuid,name,description,class,shortname,datatype\n,"${conceptName}","Created by UI automation","Misc",,"N/A"\n`
    );

    const existingFileNames = await csvUpload.getUploadedFileNames(CONCEPT_FILE_NAME_PATTERN);
    let uploadedFileName = '';

    await test.step('Upload the concept CSV', async () => {
      await actions.adminCsvUpload.uploadCsv(csvUpload.FILE_TYPES.CONCEPT, csvPath);
      // The upload adds a new row, which is processed asynchronously
      uploadedFileName = await csvUpload.waitForNewUploadedFile(CONCEPT_FILE_NAME_PATTERN, existingFileNames);
    });

    await test.step('Reload every 10 seconds until the import completes successfully', async () => {
      // The list does not refresh by itself, so reload until the import is no longer in progress
      const newRowStatus = csvUpload.getRowStatus(uploadedFileName);
      await expect(async () => {
        await csvUpload.reloadUploadedFiles();
        await expect(newRowStatus).not.toHaveText(STATUS_IN_PROGRESS, { timeout: 2_000 });
      }).toPass({ intervals: [REFRESH_INTERVAL_MS], timeout: IMPORT_TIMEOUT_MS });
      await expect(newRowStatus).toHaveText(STATUS_COMPLETED);
      await expect(csvUpload.getRowErrorMessage(uploadedFileName)).toBeEmpty();
    });

    await test.step('The imported concept exists with the class and datatype from the CSV', async () => {
      const { body } = await api.concept.searchByName(conceptName);
      const imported = body.results.find((c) => c.display === conceptName);
      expect(imported, `concept "${conceptName}" was created by the import`).toBeDefined();
      expect(imported?.conceptClass.display).toBe('Misc');
      expect(imported?.datatype.display).toBe('N/A');
    });
  });

  test('Importing a concept CSV with an invalid class fails and the error file explains why', async ({ page, api }) => {
    test.setTimeout(IMPORT_TIMEOUT_MS + 60_000);
    const bahmni = new PageFactory(page);
    const actions = new ActionFactory(bahmni);
    const csvUpload = bahmni.adminCsvUploadPage;

    // Prerequisite: a CSV whose only row names a concept class that does not exist, so it cannot import
    const conceptName = `AutoImport Invalid ${Date.now()}`;
    const invalidClass = 'NoSuchConceptClass';
    createdConceptNames.push(conceptName);
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'csvimport-'));
    tempDirs.push(tempDir);
    const csvPath = path.join(tempDir, 'concept.csv');
    fs.writeFileSync(
      csvPath,
      `uuid,name,description,class,shortname,datatype\n,"${conceptName}","Created by UI automation","${invalidClass}",,"N/A"\n`
    );

    const existingFileNames = await csvUpload.getUploadedFileNames(CONCEPT_FILE_NAME_PATTERN);
    await actions.adminCsvUpload.uploadCsv(csvUpload.FILE_TYPES.CONCEPT, csvPath);
    const uploadedFileName = await csvUpload.waitForNewUploadedFile(CONCEPT_FILE_NAME_PATTERN, existingFileNames);

    await test.step('Reload every 10 seconds until the import finishes with errors', async () => {
      const newRowStatus = csvUpload.getRowStatus(uploadedFileName);
      await expect(async () => {
        await csvUpload.reloadUploadedFiles();
        await expect(newRowStatus).not.toHaveText(STATUS_IN_PROGRESS, { timeout: 2_000 });
      }).toPass({ intervals: [REFRESH_INTERVAL_MS], timeout: IMPORT_TIMEOUT_MS });
      await expect(newRowStatus).toHaveText(STATUS_COMPLETED_WITH_ERRORS);
      await expect(csvUpload.getRowErrorMessage(uploadedFileName)).toHaveText(FAILED_RECORDS_MESSAGE);
      await expect(csvUpload.getRowErrorFileLink(uploadedFileName)).toBeVisible();
    });

    await test.step('Error file repeats the failed row and explains the reason', async () => {
      const [headerLine, ...dataLines] = await actions.adminCsvUpload.readErrorFileLines(uploadedFileName);
      // The original columns are kept, and the failure reason is added as an extra last column
      expect(headerLine).toContain('"name"');
      expect(dataLines, 'one failed row in the error file').toHaveLength(1);
      expect(dataLines[0]).toContain(conceptName);
      expect(dataLines[0]).toContain(`Concept Class ${invalidClass} not found`);
    });

    await test.step('The failed row did not create a concept', async () => {
      const { body } = await api.concept.searchByName(conceptName);
      expect(body.results.filter((c) => c.display === conceptName)).toHaveLength(0);
    });
  });

  // One failing CSV per import type. Each row is built to fail on a cause the server reports,
  // and failed rows write nothing, so there is nothing to clean up on the server.
  type FailureCase = {
    type: string;
    csv: (id: string) => string;
    // Row-level failures finish "Completed with errors" and offer an error file; a rejected file finishes "Error"
    outcome: 'rowErrors' | 'fileRejected';
    expectedReason?: (id: string) => string;
    expectedFileMessage?: string;
  };

  const failureCases = (types: Record<string, string>): FailureCase[] => [
    {
      type: types.CONCEPT,
      csv: (id) =>
        `uuid,name,description,class,shortname,datatype\n,"AutoFail Concept ${id}","x","NoSuchConceptClass",,"N/A"\n`,
      outcome: 'rowErrors',
      expectedReason: () => 'Concept Class NoSuchConceptClass not found',
    },
    {
      type: types.CONCEPT_SET,
      csv: (id) =>
        `uuid,name,description,class,shortname,child.1\n,"AutoFail Set ${id}","x","NoSuchClass",,"NoSuchChild ${id}"\n`,
      outcome: 'rowErrors',
    },
    {
      type: types.PROGRAM,
      csv: (id) =>
        `Registration Number,Patient.Name,Patient.AGE,Patient.Gender,Patient.Village,Program,EnrollmentDate\nNOSUCH${id},Jane Doe,30,F,,HIV,2018-04-12\n`,
      outcome: 'rowErrors',
      expectedReason: (id) => `No matching patients found with ID:'NOSUCH${id}'`,
    },
    {
      type: types.PATIENT,
      csv: (id) =>
        `Registration Number,Registration Date,First Name,Middle Name,Last Name,Gender,Birth Date,Address.Village\nNOSUCH${id},not-a-date,Jane,,Doe,F,not-a-date,Village\n`,
      outcome: 'rowErrors',
    },
    {
      type: types.ENCOUNTER,
      csv: (id) =>
        `Registration Number,encounterType,visitType,Patient.Name,Patient.AGE,Patient.Gender,Patient.Village,Visit Start Date,Visit End Date\nNOSUCH${id},Consultation,LAB_VISIT,Test Visit,23,M,Village,2010-12-12,2010-12-12\n`,
      outcome: 'rowErrors',
      expectedReason: (id) => `No matching patients found with ID:'NOSUCH${id}'`,
    },
    {
      type: types.FORM2_ENCOUNTER,
      csv: (id) =>
        `Registration Number,encounterType,visitType,Patient.Name,Patient.AGE,Patient.Gender,Patient.Village,Visit Start Date,Visit End Date\nNOSUCH${id},Consultation,OPD,Probe,30,M,Village,2020-01-01,2020-01-01\n`,
      outcome: 'rowErrors',
      expectedReason: (id) => `No matching patients found with ID:'NOSUCH${id}'`,
    },
    {
      type: types.DRUG,
      csv: (id) =>
        `uuid,Name,Generic Name,Strength,Dosage Form,Minimum Dose,Maximum Dose\n,"AutoFail Drug ${id}","NoSuchGenericName ${id}","1mg","Injection",,\n`,
      outcome: 'rowErrors',
      expectedReason: () => 'There is no concept available with the provided generic name.',
    },
    {
      type: types.LAB_RESULTS,
      csv: (id) =>
        `Registration Number,Patient.Name,Patient.AGE,Patient.Gender,Patient.Village,Date,Visit Type,Test,Result\nNOSUCH${id},Test Visit,23,M,Village,2015-12-16,PHARMACY_VISIT,HCV (Blood),34\n`,
      outcome: 'rowErrors',
    },
    {
      type: types.REFERENCE_TERMS,
      csv: (id) => `Source,Code,Name\nNoSuchSource${id},ZZ1,ZZ term\n`,
      outcome: 'rowErrors',
      expectedReason: (id) => `Concept reference source NoSuchSource${id} does not exists.`,
    },
    {
      type: types.NEW_REFERENCE_TERMS,
      csv: (id) =>
        `uuid,name,reference-term-source,reference-term-code,reference-term-relationship\n,"NoSuchConcept ${id}","NoSuchSource${id}","ZZ1","SAME-AS"\n`,
      outcome: 'fileRejected',
      expectedFileMessage: 'No Column found in the csv file. concept-name',
    },
    {
      type: types.RELATIONSHIP,
      csv: (id) =>
        `Registration_Number,Relationship_Type,Related_To_Registration_Number,Provider_Name,Relationship_StartDate,Relationship_EndDate\nNOSUCH${id},doctor,,ram,2014-08-24,2015-08-29\n`,
      outcome: 'rowErrors',
      expectedReason: (id) => `No matching patients found with ID:'NOSUCH${id}'`,
    },
  ];

  test('Importing an invalid CSV of every file type fails and is reported', async ({ page }) => {
    test.setTimeout(FAILURE_SESSION_TIMEOUT_MS);
    const bahmni = new PageFactory(page);
    const actions = new ActionFactory(bahmni);
    const csvUpload = bahmni.adminCsvUploadPage;
    const cases = failureCases(csvUpload.FILE_TYPES);
    expect(cases, 'a failing case exists for every file type').toHaveLength(Object.keys(csvUpload.FILE_TYPES).length);

    for (const failureCase of cases) {
      await test.step(`${failureCase.type}: invalid CSV fails`, async () => {
        const id = `${Date.now()}`;
        const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'csvimport-'));
        tempDirs.push(tempDir);
        const csvPath = path.join(tempDir, 'import.csv');
        fs.writeFileSync(csvPath, failureCase.csv(id));

        const existingFileNames = await csvUpload.getUploadedFileNames(UPLOADED_FILE_NAME_PATTERN);
        await actions.adminCsvUpload.uploadCsv(failureCase.type, csvPath);
        const uploadedFileName = await csvUpload.waitForNewUploadedFile(UPLOADED_FILE_NAME_PATTERN, existingFileNames);

        const status = csvUpload.getRowStatus(uploadedFileName);
        await expect(async () => {
          await csvUpload.reloadUploadedFiles();
          await expect(status).not.toHaveText(STATUS_IN_PROGRESS, { timeout: 2_000 });
        }).toPass({ intervals: [REFRESH_INTERVAL_MS], timeout: IMPORT_TIMEOUT_MS });

        if (failureCase.outcome === 'fileRejected') {
          await expect(status).toHaveText(STATUS_ERROR);
          await expect(csvUpload.getRowErrorMessage(uploadedFileName)).toHaveText(
            failureCase.expectedFileMessage ?? ''
          );
          await expect(csvUpload.getRowErrorFileLink(uploadedFileName)).toHaveCount(0);
          return;
        }

        await expect(status).toHaveText(STATUS_COMPLETED_WITH_ERRORS);
        await expect(csvUpload.getRowErrorMessage(uploadedFileName)).toHaveText(FAILED_RECORDS_MESSAGE);
        const [headerLine, ...dataLines] = await actions.adminCsvUpload.readErrorFileLines(uploadedFileName);
        expect(headerLine, 'error file keeps the original header').toBeTruthy();
        expect(dataLines, 'the failed row is in the error file').toHaveLength(1);
        if (failureCase.expectedReason) expect(dataLines[0]).toContain(failureCase.expectedReason(id));
      });
    }
  });
});
