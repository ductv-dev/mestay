import type { Resident, VisaRecord } from '@mestay/shared';

export type ForeignResident = Extract<Resident, { type: 'foreign' }>;

export function currentVisa(person: ForeignResident): VisaRecord {
  return { visaNumber: person.visaNumber, visaExpiry: person.visaExpiry, imageId: person.documents?.visa };
}

export function hasVisa(visa: VisaRecord) {
  return !!(visa.visaNumber.trim() || visa.visaExpiry || visa.imageId);
}

export function setVisa(person: ForeignResident, visa: VisaRecord, renew = false): ForeignResident {
  const documents = { ...person.documents };
  if (visa.imageId) documents.visa = visa.imageId;
  else delete documents.visa;
  const next = { ...person, documents, visaNumber: visa.visaNumber, visaExpiry: visa.visaExpiry };
  const previous = currentVisa(person);
  if (renew && hasVisa(previous)) next.visaHistory = [previous, ...(person.visaHistory ?? [])];
  return next;
}
