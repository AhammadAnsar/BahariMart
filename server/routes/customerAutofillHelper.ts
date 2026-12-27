import {
  getAllDivisions,
  getCityCorporationsByDistrict,
  getDistrictsByDivision,
  getThanasByCityCorporation,
  getUnionsByUpazila,
  getUpazilasByDistrict,
} from 'bangladesh-geo-data';
import { createEmptyBdAddress, type BdAddressSelection } from '../../src/shared/bdAddress';
import type { CustomerRecord } from '../../src/shared/cms';
import {
  sanitizeBdAddressSelection,
  splitFullName,
  type CheckoutCustomerAutofillProfile,
} from '../../src/shared/customerAutofill';

function normalizeToken(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function textIncludesName(haystackLower: string, name: string, nameBn: string): boolean {
  const en = normalizeToken(name)
    .replace(/\b(city corporation|sadar|upazila|thana|district|division)\b/g, '')
    .trim();
  const bn = normalizeToken(nameBn);
  if (en.length >= 3 && haystackLower.includes(en)) return true;
  if (bn.length >= 2 && haystackLower.includes(bn)) return true;
  return false;
}

export function resolveBdAddressForCustomer(
  divisionHint: string,
  addressText: string,
  savedBdAddress?: BdAddressSelection
): BdAddressSelection | undefined {
  const cleanSaved = sanitizeBdAddressSelection(savedBdAddress);
  if (cleanSaved && cleanSaved.divisionId) {
    return cleanSaved;
  }

  const rawAddress = (addressText || '').trim();
  const rawDivision = (divisionHint || '').trim();
  if (!rawAddress && !rawDivision) return undefined;

  const haystack = normalizeToken(`${rawDivision} ${rawAddress}`);
  const divisions = getAllDivisions();

  // 1. Resolve Division
  let matchedDivision = divisions.find((d) => textIncludesName(haystack, d.name, d.nameBn));
  if (!matchedDivision && haystack.includes('chittagong')) {
    matchedDivision = divisions.find((d) => normalizeToken(d.name).includes('chattogram'));
  }
  if (!matchedDivision && haystack.includes('barisal')) {
    matchedDivision = divisions.find((d) => normalizeToken(d.name).includes('barishal'));
  }
  if (!matchedDivision && haystack.includes('dhaka')) {
    matchedDivision = divisions.find((d) => normalizeToken(d.name).includes('dhaka'));
  }

  const result = createEmptyBdAddress();

  if (matchedDivision) {
    result.divisionId = matchedDivision.id;
    result.divisionName = matchedDivision.name;
    result.divisionNameBn = matchedDivision.nameBn;

    // 2. Resolve District
    const districts = getDistrictsByDivision(matchedDivision.id);
    const matchedDistrict =
      districts.find((d) => textIncludesName(haystack, d.name, d.nameBn)) ||
      districts.find((d) => normalizeToken(d.name) === normalizeToken(matchedDivision!.name)) ||
      districts[0];

    if (matchedDistrict) {
      result.districtId = matchedDistrict.id;
      result.districtName = matchedDistrict.name;
      result.districtNameBn = matchedDistrict.nameBn;

      // 3. Resolve City Corporation or Upazila + Thana/Union
      const cityCorps = getCityCorporationsByDistrict(matchedDistrict.id);
      const upazilas = getUpazilasByDistrict(matchedDistrict.id);

      let matchedCityCorp: (typeof cityCorps)[number] | undefined;
      let matchedThana: { id: string; name: string; nameBn: string } | undefined;

      // Check thanas inside city corporations first (e.g. "Dhanmondi" -> Dhaka South City Corporation)
      for (const cc of cityCorps) {
        const thanas = getThanasByCityCorporation(cc.id);
        const thana = thanas.find((t) => textIncludesName(haystack, t.name, t.nameBn));
        if (thana) {
          matchedCityCorp = cc;
          matchedThana = thana;
          break;
        }
      }

      if (!matchedCityCorp && haystack.includes('metro') && cityCorps.length > 0) {
        matchedCityCorp = cityCorps[0];
        const thanas = getThanasByCityCorporation(matchedCityCorp.id);
        matchedThana = thanas.find((t) => textIncludesName(haystack, t.name, t.nameBn)) || thanas[0];
      }

      if (matchedCityCorp) {
        result.upazilaId = matchedCityCorp.id;
        result.upazilaName = matchedCityCorp.name;
        result.upazilaNameBn = matchedCityCorp.nameBn;
        result.upazilaKind = 'city_corp';
        if (matchedThana) {
          result.unionId = matchedThana.id;
          result.unionName = matchedThana.name;
          result.unionNameBn = matchedThana.nameBn;
        }
      } else {
        const matchedUpazila =
          upazilas.find((u) => textIncludesName(haystack, u.name, u.nameBn)) ||
          upazilas.find((u) => normalizeToken(u.name).includes('sadar')) ||
          upazilas[0];

        if (matchedUpazila) {
          result.upazilaId = matchedUpazila.id;
          result.upazilaName = matchedUpazila.name;
          result.upazilaNameBn = matchedUpazila.nameBn;
          result.upazilaKind = 'upazila';

          const unions = getUnionsByUpazila(matchedUpazila.id);
          const matchedUnion =
            unions.find((u) => textIncludesName(haystack, u.name, u.nameBn)) || unions[0];
          if (matchedUnion) {
            result.unionId = matchedUnion.id;
            result.unionName = matchedUnion.name;
            result.unionNameBn = matchedUnion.nameBn;
            if (matchedUnion.postOffice || matchedUnion.postalCode) {
              result.postOffice = [matchedUnion.postOffice, matchedUnion.postalCode]
                .filter(Boolean)
                .join(' - ');
            }
          }
        }
      }
    }
  }

  // 4. Populate manual address fields cleanly from raw address string
  if (rawAddress && !rawAddress.toLowerCase().includes('instant digital download')) {
    const parts = rawAddress
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);

    const postalMatch = rawAddress.match(/\b(\d{4})\b/);
    const postcode = postalMatch ? postalMatch[1] : '';

    result.houseName =
      parts.length >= 2 ? parts.slice(0, 2).join(', ').slice(0, 180) : rawAddress.slice(0, 180);

    const areaCandidate =
      result.unionName ||
      (parts.length >= 3 ? parts[2] : parts[parts.length - 1] || '');
    result.village = areaCandidate.replace(/\b\d{4}\b/g, '').trim().slice(0, 120);

    if (!result.postOffice) {
      const postBase = result.unionName || result.districtName || result.village;
      result.postOffice = [postBase, postcode].filter(Boolean).join(' - ').slice(0, 100);
    }
  }

  return result.divisionId || result.houseName ? result : undefined;
}

export function buildCheckoutAutofillProfile(
  customer: CustomerRecord,
  fallbackOrder?: { customerName?: string; email?: string; division?: string; address?: string }
): CheckoutCustomerAutofillProfile {
  const fullName = (customer.name || fallbackOrder?.customerName || '').trim();
  const { firstName, lastName } = splitFullName(fullName);
  const email = (customer.email || fallbackOrder?.email || '').trim();
  const division = (customer.division || fallbackOrder?.division || 'Dhaka Metro').trim();
  const address = (customer.address || fallbackOrder?.address || '').trim();
  const bdAddress = resolveBdAddressForCustomer(division, address, customer.bdAddress);

  return {
    firstName,
    lastName,
    fullName,
    email,
    division,
    address,
    bdAddress,
  };
}
