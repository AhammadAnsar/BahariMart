import type { BangladeshDivision, Language } from './commerce';

export interface BdGeoOption {
  id: string;
  name: string;
  nameBn: string;
  kind?: 'upazila' | 'city_corp' | 'union' | 'thana';
  postOffice?: string;
  postalCode?: string;
}

export interface BdAddressSelection {
  divisionId: string;
  divisionName: string;
  divisionNameBn: string;
  districtId: string;
  districtName: string;
  districtNameBn: string;
  upazilaId: string;
  upazilaName: string;
  upazilaNameBn: string;
  upazilaKind?: 'upazila' | 'city_corp';
  unionId: string;
  unionName: string;
  unionNameBn: string;
  postOffice: string;
  village: string;
  houseName: string;
  landmark: string;
}

export type BdAddressErrorMap = Partial<
  Record<
    | 'divisionId'
    | 'districtId'
    | 'upazilaId'
    | 'unionId'
    | 'postOffice'
    | 'village'
    | 'houseName',
    string
  >
>;

export function createEmptyBdAddress(): BdAddressSelection {
  return {
    divisionId: '',
    divisionName: '',
    divisionNameBn: '',
    districtId: '',
    districtName: '',
    districtNameBn: '',
    upazilaId: '',
    upazilaName: '',
    upazilaNameBn: '',
    upazilaKind: undefined,
    unionId: '',
    unionName: '',
    unionNameBn: '',
    postOffice: '',
    village: '',
    houseName: '',
    landmark: '',
  };
}

/**
 * Maps a hierarchical Bangladesh geo selection (Division + District + Upazila/City Corp)
 * to BahariMart's delivery zone pricing taxonomy so shipping fees update automatically.
 */
export function mapBdGeoToDeliveryZone(
  divisionName: string,
  districtName = '',
  upazilaKind?: 'upazila' | 'city_corp'
): BangladeshDivision {
  const div = divisionName.trim().toLowerCase();
  const dis = districtName.trim().toLowerCase();

  if (div === 'chattogram' || div === 'chittagong') return 'Chattogram';
  if (div === 'sylhet') return 'Sylhet';
  if (div === 'rajshahi') return 'Rajshahi';
  if (div === 'khulna') return 'Khulna';
  if (div === 'barishal' || div === 'barisal') return 'Barishal';
  if (div === 'rangpur') return 'Rangpur';
  if (div === 'mymensingh') return 'Mymensingh';

  if (div === 'dhaka') {
    if (dis === 'dhaka' && upazilaKind === 'city_corp') {
      return 'Dhaka Metro';
    }
    if (!dis) {
      return 'Dhaka Metro';
    }
    return 'Dhaka Sub-Urban';
  }

  return 'Dhaka Metro';
}

export function formatBdFullAddress(addr: BdAddressSelection, lang: Language): string {
  const house = addr.houseName.trim();
  const village = addr.village.trim();
  const postOffice = addr.postOffice.trim();
  const landmark = addr.landmark.trim();

  const union = (lang === 'bn' ? addr.unionNameBn || addr.unionName : addr.unionName || addr.unionNameBn).trim();
  const upazila = (lang === 'bn' ? addr.upazilaNameBn || addr.upazilaName : addr.upazilaName || addr.upazilaNameBn).trim();
  const district = (lang === 'bn' ? addr.districtNameBn || addr.districtName : addr.districtName || addr.districtNameBn).trim();
  const division = (lang === 'bn' ? addr.divisionNameBn || addr.divisionName : addr.divisionName || addr.divisionNameBn).trim();

  const parts: string[] = [];
  if (house) parts.push(house);
  if (village) parts.push(village);
  if (postOffice) {
    parts.push(lang === 'bn' ? `ডাকঘর: ${postOffice}` : `PO: ${postOffice}`);
  }
  if (union) parts.push(union);
  if (upazila) parts.push(upazila);
  if (district) parts.push(district);
  if (division) parts.push(lang === 'bn' ? `${division} বিভাগ` : `${division} Division`);

  const base = parts.join(', ');
  if (landmark) {
    const landmarkTag = lang === 'bn' ? `ল্যান্ডমার্ক: ${landmark}` : `Landmark: ${landmark}`;
    return base ? `${base} (${landmarkTag})` : landmarkTag;
  }
  return base;
}

export function validateBdAddress(
  addr: BdAddressSelection,
  lang: Language
): { valid: boolean; errors: BdAddressErrorMap } {
  const errors: BdAddressErrorMap = {};

  if (!addr.divisionId) {
    errors.divisionId = lang === 'bn' ? 'বিভাগ নির্বাচন করুন' : 'Select a division';
  }
  if (!addr.districtId) {
    errors.districtId = lang === 'bn' ? 'জেলা নির্বাচন করুন' : 'Select a district';
  }
  if (!addr.upazilaId) {
    errors.upazilaId = lang === 'bn' ? 'উপজেলা / থানা নির্বাচন করুন' : 'Select an upazila or city corp';
  }
  if (!addr.unionId) {
    errors.unionId = lang === 'bn' ? 'ইউনিয়ন / এলাকা নির্বাচন করুন' : 'Select a union or area';
  }
  if (addr.postOffice.trim().length < 2) {
    errors.postOffice = lang === 'bn' ? 'ডাকঘরের নাম লিখুন' : 'Enter post office';
  }
  if (addr.village.trim().length < 2) {
    errors.village = lang === 'bn' ? 'গ্রাম বা মহল্লার নাম লিখুন' : 'Enter village or area';
  }
  if (addr.houseName.trim().length < 2) {
    errors.houseName = lang === 'bn' ? 'বাড়ীর নাম বা বাসা/রোড লিখুন' : 'Enter house name or street';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
