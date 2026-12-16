import { Client, TimeEntry } from './types';

// Required entry fields, configured per client (Kunden → Pflichtfelder).
// The project is required unless the client turns it off (it always was);
// the description only when the client turns it on. The internal pseudo-client
// has no settings: its entries need a project.

export const projectRequired = (client: Client | undefined): boolean => client?.projectRequired !== false;
export const descriptionRequired = (client: Client | undefined): boolean => !!client?.descriptionRequired;

/** Labels of the required fields the entry leaves empty (empty list: complete). */
export function missingFields(entry: Pick<TimeEntry, 'project' | 'description'>, client: Client | undefined): string[] {
  const missing: string[] = [];
  if (projectRequired(client) && !entry.project.trim()) missing.push('Projekt');
  if (descriptionRequired(client) && !entry.description.trim()) missing.push('Beschreibung');
  return missing;
}
