import type { BdAddressSelection } from './bdAddress';
import { createEmptyBdAddress } from './bdAddress';
import type { BangladeshDivision } from './commerce';
import {
  resolveDeliveryZoneFromAddress,
  type CheckoutFormInput,
} from './checkoutFlow';

const VALID_DELIVERY_DIVISIONS: readonly BangladeshDivision[] = [
  'Dhaka Metro',
  'Dhaka Sub-Urban',
  'Chattogram',
  'Sylhet',
  'Rajshahi',
  'Khulna',
  'Barishal',
  'Rangpur',
  'Mymensingh',
];

function coerceDeliveryDivision(
  value: string,
  fallback: BangladeshDivision
): BangladeshDivision {
  const trimmed = value.trim();
  if ((VALID_DELIVERY_DIVISIONS as readonly string[]).includes(trimmed)) {
    return trimmed as BangladeshDivision;
  }
  return fallback;
}

export interface CheckoutCustomerAutofillProfile {
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  division: string;
  address: string;
  bdAddress?: BdAddressSelection;
}

export function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const cleaned = fullName.trim().replace(/\s+/g, ' ');
  if (!cleaned) return { firstName: '', lastName: '' };
  const parts = cleaned.split(' ');
  if (parts.length === 1) {
    return { firstName: parts[0], lastName: '' };
  }
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(' '),
  };
}

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function sanitizeBdAddressSelection(raw: unknown): BdAddressSelection | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const divisionId = clampString(obj.divisionId, 40);
  const divisionName = clampString(obj.divisionName, 80);
  const divisionNameBn = clampString(obj.divisionNameBn, 80);
  const districtId = clampString(obj.districtId, 40);
  const districtName = clampString(obj.districtName, 80);
  const districtNameBn = clampString(obj.districtNameBn, 80);
  const upazilaId = clampString(obj.upazilaId, 40);
  const upazilaName = clampString(obj.upazilaName, 80);
  const upazilaNameBn = clampString(obj.upazilaNameBn, 80);
  const upazilaKind =
    obj.upazilaKind === 'city_corp'
      ? 'city_corp'
      : obj.upazilaKind === 'upazila'
        ? 'upazila'
        : undefined;
  const unionId = clampString(obj.unionId, 40);
  const unionName = clampString(obj.unionName, 80);
  const unionNameBn = clampString(obj.unionNameBn, 80);
  const postOffice = clampString(obj.postOffice, 100);
  const village = clampString(obj.village, 120);
  const houseName = clampString(obj.houseName, 180);
  const landmark = clampString(obj.landmark, 120);

  if (!divisionId && !houseName && !village && !postOffice) {
    return undefined;
  }

  return {
    divisionId,
    divisionName,
    divisionNameBn,
    districtId,
    districtName,
    districtNameBn,
    upazilaId,
    upazilaName,
    upazilaNameBn,
    upazilaKind,
    unionId,
    unionName,
    unionNameBn,
    postOffice,
    village,
    houseName,
    landmark,
  };
}

export function mergeAutofillIntoCheckoutForm(
  current: CheckoutFormInput,
  profile: CheckoutCustomerAutofillProfile
): CheckoutFormInput {
  const nameSplit =
    profile.firstName || profile.lastName
      ? { firstName: profile.firstName, lastName: profile.lastName }
      : splitFullName(profile.fullName);

  const nextBdAddress: BdAddressSelection = profile.bdAddress
    ? {
        ...createEmptyBdAddress(),
        ...profile.bdAddress,
      }
    : {
        ...current.bdAddress,
        houseName: profile.address || current.bdAddress.houseName,
      };

  const nextDivision: BangladeshDivision = nextBdAddress.divisionId
    ? resolveDeliveryZoneFromAddress(nextBdAddress)
    : coerceDeliveryDivision(profile.division, current.division);

  return {
    ...current,
    firstName: nameSplit.firstName || current.firstName,
    lastName: nameSplit.lastName,
    email: profile.email || current.email,
    division: nextDivision,
    bdAddress: nextBdAddress,
  };
}
