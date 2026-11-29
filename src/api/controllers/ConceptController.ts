import { BaseApiController } from './BaseApiController';
import { REST } from '../endpoints';
import { ApiResponse, UserRole } from '../types/api.types';

type ConceptMapping = { display: string };

export type ConceptSummary = {
  uuid: string;
  display: string;
  retired: boolean;
  conceptClass: { display: string };
  datatype: { display: string };
};

type ConceptResponse = { uuid: string; mappings?: ConceptMapping[] };

export class ConceptController extends BaseApiController {
  private readonly canonicalCodeCache = new Map<string, string>();

  /**
   * OpenMRS FHIR serializes a Concept's `code` using its canonical reference-terminology mapping
   * (SNOMED CT preferred, then CIEL, then any other source). When a test posts a Concept by UUID
   * and reads it back, the response `code` won't be the UUID — it'll be that mapping code.
   * This resolves the UUID to that expected code so assertions can round-trip.
   *
   * The v=full concept response leaves `conceptReferenceTerm.code` null but populates `display`
   * as "SOURCE: code" (e.g. "SNOMED-CT: 385055001"), so we parse the display string.
   */
  async getCanonicalCode(uuid: string, role: UserRole = 'admin'): Promise<string> {
    const cached = this.canonicalCodeCache.get(uuid);
    if (cached) return cached;

    const { body } = await this.get<ConceptResponse>(`${REST.concept}/${uuid}?v=full`, role);
    const parsed = (body.mappings ?? [])
      .map((m) => {
        const [source, code] = m.display.split(/:\s*/, 2);
        return { source: source?.toLowerCase() ?? '', code: code ?? '' };
      })
      .filter((m) => m.code);
    const preferred =
      parsed.find((m) => m.source.includes('snomed')) ?? parsed.find((m) => m.source === 'ciel') ?? parsed[0];
    const code = preferred?.code ?? uuid;
    this.canonicalCodeCache.set(uuid, code);
    return code;
  }

  async searchByName(name: string, role: UserRole = 'admin'): Promise<ApiResponse<{ results: ConceptSummary[] }>> {
    return this.get<{ results: ConceptSummary[] }>(
      `${REST.concept}?q=${encodeURIComponent(name)}&v=custom:(uuid,display,retired,conceptClass:(display),datatype:(display))`,
      role
    );
  }

  /** Permanently removes a concept (used to clean up concepts created by tests). */
  async purge(uuid: string, role: UserRole = 'admin'): Promise<ApiResponse<void>> {
    return this.del(`${REST.concept}/${uuid}?purge=true`, role);
  }
}
