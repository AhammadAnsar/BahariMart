import { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import type { Language } from '../shared/commerce';
import {
  formatBdFullAddress,
  type BdAddressErrorMap,
  type BdAddressSelection,
  type BdGeoOption,
} from '../shared/bdAddress';
import { api } from '../lib/api';

interface BdAddressPickerProps {
  idPrefix: string;
  lang: Language;
  value: BdAddressSelection;
  onChange: (next: BdAddressSelection) => void;
  errors?: BdAddressErrorMap;
  compact?: boolean;
}

export function BdAddressPicker({
  idPrefix,
  lang,
  value,
  onChange,
  errors = {},
  compact = false,
}: BdAddressPickerProps) {
  const [divisions, setDivisions] = useState<BdGeoOption[]>([]);
  const [districts, setDistricts] = useState<BdGeoOption[]>([]);
  const [upazilas, setUpazilas] = useState<BdGeoOption[]>([]);
  const [unions, setUnions] = useState<BdGeoOption[]>([]);

  const [loadingDivisions, setLoadingDivisions] = useState(false);
  const [loadingDistricts, setLoadingDistricts] = useState(false);
  const [loadingUpazilas, setLoadingUpazilas] = useState(false);
  const [loadingUnions, setLoadingUnions] = useState(false);

  // Load all 8 Divisions on mount
  useEffect(() => {
    let cancelled = false;
    setLoadingDivisions(true);
    api
      .getGeoDivisions()
      .then((items) => {
        if (!cancelled) setDivisions(items);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingDivisions(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load Districts when Division changes
  useEffect(() => {
    if (!value.divisionId) {
      setDistricts([]);
      return;
    }
    let cancelled = false;
    setLoadingDistricts(true);
    api
      .getGeoDistricts(value.divisionId)
      .then((items) => {
        if (!cancelled) setDistricts(items);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingDistricts(false);
      });
    return () => {
      cancelled = true;
    };
  }, [value.divisionId]);

  // Load Upazilas & City Corporations when District changes
  useEffect(() => {
    if (!value.districtId) {
      setUpazilas([]);
      return;
    }
    let cancelled = false;
    setLoadingUpazilas(true);
    api
      .getGeoUpazilas(value.districtId)
      .then((items) => {
        if (!cancelled) setUpazilas(items);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingUpazilas(false);
      });
    return () => {
      cancelled = true;
    };
  }, [value.districtId]);

  // Load Unions (or City Corp Thanas) when Upazila changes
  useEffect(() => {
    if (!value.upazilaId) {
      setUnions([]);
      return;
    }
    let cancelled = false;
    setLoadingUnions(true);
    api
      .getGeoUnions(value.upazilaId)
      .then((items) => {
        if (!cancelled) setUnions(items);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingUnions(false);
      });
    return () => {
      cancelled = true;
    };
  }, [value.upazilaId]);

  const labelFor = (item: BdGeoOption) =>
    lang === 'bn' ? item.nameBn || item.name : item.name || item.nameBn;

  const handleDivisionChange = (divisionId: string) => {
    const picked = divisions.find((d) => d.id === divisionId);
    onChange({
      ...value,
      divisionId: picked?.id ?? '',
      divisionName: picked?.name ?? '',
      divisionNameBn: picked?.nameBn ?? '',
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
    });
  };

  const handleDistrictChange = (districtId: string) => {
    const picked = districts.find((d) => d.id === districtId);
    onChange({
      ...value,
      districtId: picked?.id ?? '',
      districtName: picked?.name ?? '',
      districtNameBn: picked?.nameBn ?? '',
      upazilaId: '',
      upazilaName: '',
      upazilaNameBn: '',
      upazilaKind: undefined,
      unionId: '',
      unionName: '',
      unionNameBn: '',
    });
  };

  const handleUpazilaChange = (upazilaId: string) => {
    const picked = upazilas.find((u) => u.id === upazilaId);
    onChange({
      ...value,
      upazilaId: picked?.id ?? '',
      upazilaName: picked?.name ?? '',
      upazilaNameBn: picked?.nameBn ?? '',
      upazilaKind: picked?.kind === 'city_corp' ? 'city_corp' : 'upazila',
      unionId: '',
      unionName: '',
      unionNameBn: '',
    });
  };

  const handleUnionChange = (unionId: string) => {
    const picked = unions.find((u) => u.id === unionId);
    const suggestedPost =
      picked?.postOffice || picked?.postalCode
        ? [picked.postOffice, picked.postalCode].filter(Boolean).join(' - ')
        : '';

    onChange({
      ...value,
      unionId: picked?.id ?? '',
      unionName: picked?.name ?? '',
      unionNameBn: picked?.nameBn ?? '',
      postOffice: value.postOffice.trim() ? value.postOffice : suggestedPost,
    });
  };

  const labelClass = compact
    ? 'block text-[11px] font-medium text-zinc-700 mb-1'
    : 'block text-xs font-medium text-zinc-700 mb-1.5';
  const inputHeight = compact ? 'h-10 text-xs' : 'h-11 text-sm';
  const selectBase = (hasError?: boolean, disabled?: boolean) =>
    `w-full ${inputHeight} px-3 rounded-lg border bg-white text-zinc-900 focus:outline-none transition-colors ${
      disabled
        ? 'border-zinc-200 bg-zinc-50 text-zinc-400 cursor-not-allowed'
        : hasError
          ? 'border-red-400 focus:border-red-600 cursor-pointer'
          : 'border-zinc-200 focus:border-zinc-900 cursor-pointer'
    }`;
  const inputBase = (hasError?: boolean) =>
    `w-full ${inputHeight} px-3 rounded-lg border text-zinc-900 placeholder:text-zinc-400 focus:outline-none transition-colors ${
      hasError ? 'border-red-400 focus:border-red-600' : 'border-zinc-200 focus:border-zinc-900'
    }`;
  const errClass = compact ? 'mt-1 text-[11px] text-red-600' : 'mt-1 text-xs text-red-600';

  const isCityCorp = value.upazilaKind === 'city_corp';
  const formattedPreview = value.divisionId ? formatBdFullAddress(value, lang) : '';

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {/* Step 1-4: Cascading Bangladesh Geo Selectors (বিভাগ -> জেলা -> উপজেলা -> ইউনিয়ন) */}
      <div className={compact ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'grid grid-cols-1 sm:grid-cols-2 gap-4'}>
        {/* 1. বিভাগ (Division) */}
        <div>
          <label htmlFor={`${idPrefix}-bd-division`} className={labelClass}>
            {lang === 'bn' ? 'বিভাগ *' : 'Division *'}
          </label>
          <select
            id={`${idPrefix}-bd-division`}
            value={value.divisionId}
            onChange={(e) => handleDivisionChange(e.target.value)}
            disabled={loadingDivisions}
            className={selectBase(Boolean(errors.divisionId), loadingDivisions)}
          >
            <option value="">
              {loadingDivisions
                ? lang === 'bn'
                  ? 'লোড হচ্ছে...'
                  : 'Loading...'
                : lang === 'bn'
                  ? 'বিভাগ নির্বাচন করুন'
                  : 'Select Division'}
            </option>
            {value.divisionId && !divisions.some((d) => d.id === value.divisionId) && (
              <option value={value.divisionId}>
                {lang === 'bn'
                  ? value.divisionNameBn || value.divisionName || value.divisionId
                  : value.divisionName || value.divisionNameBn || value.divisionId}
              </option>
            )}
            {divisions.map((d) => (
              <option key={d.id} value={d.id}>
                {labelFor(d)}
              </option>
            ))}
          </select>
          {errors.divisionId && <p className={errClass}>{errors.divisionId}</p>}
        </div>

        {/* 2. জেলা (District) */}
        <div>
          <label htmlFor={`${idPrefix}-bd-district`} className={labelClass}>
            {lang === 'bn' ? 'জেলা *' : 'District *'}
          </label>
          <select
            id={`${idPrefix}-bd-district`}
            value={value.districtId}
            onChange={(e) => handleDistrictChange(e.target.value)}
            disabled={!value.divisionId || loadingDistricts}
            className={selectBase(Boolean(errors.districtId), !value.divisionId || loadingDistricts)}
          >
            <option value="">
              {!value.divisionId
                ? lang === 'bn'
                  ? 'আগে বিভাগ নির্বাচন করুন'
                  : 'Select division first'
                : loadingDistricts
                  ? lang === 'bn'
                    ? 'জেলা লোড হচ্ছে...'
                    : 'Loading districts...'
                  : lang === 'bn'
                    ? 'জেলা নির্বাচন করুন'
                    : 'Select District'}
            </option>
            {value.districtId && !districts.some((d) => d.id === value.districtId) && (
              <option value={value.districtId}>
                {lang === 'bn'
                  ? value.districtNameBn || value.districtName || value.districtId
                  : value.districtName || value.districtNameBn || value.districtId}
              </option>
            )}
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {labelFor(d)}
              </option>
            ))}
          </select>
          {errors.districtId && <p className={errClass}>{errors.districtId}</p>}
        </div>

        {/* 3. উপজেলা / সিটি কর্পোরেশন (Upazila) */}
        <div>
          <label htmlFor={`${idPrefix}-bd-upazila`} className={labelClass}>
            {lang === 'bn' ? 'উপজেলা / সিটি কর্পোরেশন *' : 'Upazila / City Corp *'}
          </label>
          <select
            id={`${idPrefix}-bd-upazila`}
            value={value.upazilaId}
            onChange={(e) => handleUpazilaChange(e.target.value)}
            disabled={!value.districtId || loadingUpazilas}
            className={selectBase(Boolean(errors.upazilaId), !value.districtId || loadingUpazilas)}
          >
            <option value="">
              {!value.districtId
                ? lang === 'bn'
                  ? 'আগে জেলা নির্বাচন করুন'
                  : 'Select district first'
                : loadingUpazilas
                  ? lang === 'bn'
                    ? 'উপজেলা লোড হচ্ছে...'
                    : 'Loading upazilas...'
                  : lang === 'bn'
                    ? 'উপজেলা নির্বাচন করুন'
                    : 'Select Upazila'}
            </option>
            {value.upazilaId && !upazilas.some((u) => u.id === value.upazilaId) && (
              <option value={value.upazilaId}>
                {lang === 'bn'
                  ? value.upazilaNameBn || value.upazilaName || value.upazilaId
                  : value.upazilaName || value.upazilaNameBn || value.upazilaId}
              </option>
            )}
            {upazilas.map((u) => (
              <option key={u.id} value={u.id}>
                {labelFor(u)}
              </option>
            ))}
          </select>
          {errors.upazilaId && <p className={errClass}>{errors.upazilaId}</p>}
        </div>

        {/* 4. ইউনিয়ন / থানা (Union / Area) */}
        <div>
          <label htmlFor={`${idPrefix}-bd-union`} className={labelClass}>
            {isCityCorp
              ? lang === 'bn'
                ? 'থানা / এলাকা *'
                : 'Thana / Area *'
              : lang === 'bn'
                ? 'ইউনিয়ন *'
                : 'Union *'}
          </label>
          <select
            id={`${idPrefix}-bd-union`}
            value={value.unionId}
            onChange={(e) => handleUnionChange(e.target.value)}
            disabled={!value.upazilaId || loadingUnions}
            className={selectBase(Boolean(errors.unionId), !value.upazilaId || loadingUnions)}
          >
            <option value="">
              {!value.upazilaId
                ? lang === 'bn'
                  ? 'আগে উপজেলা নির্বাচন করুন'
                  : 'Select upazila first'
                : loadingUnions
                  ? lang === 'bn'
                    ? 'ইউনিয়ন লোড হচ্ছে...'
                    : 'Loading unions...'
                  : isCityCorp
                    ? lang === 'bn'
                      ? 'থানা / এলাকা নির্বাচন করুন'
                      : 'Select Thana / Area'
                    : lang === 'bn'
                      ? 'ইউনিয়ন নির্বাচন করুন'
                      : 'Select Union'}
            </option>
            {value.unionId && !unions.some((u) => u.id === value.unionId) && (
              <option value={value.unionId}>
                {lang === 'bn'
                  ? value.unionNameBn || value.unionName || value.unionId
                  : value.unionName || value.unionNameBn || value.unionId}
              </option>
            )}
            {unions.map((u) => (
              <option key={u.id} value={u.id}>
                {labelFor(u)}
              </option>
            ))}
          </select>
          {errors.unionId && <p className={errClass}>{errors.unionId}</p>}
        </div>
      </div>

      {/* Step 5: Customer Manual Address Details (ডাকঘর, গ্রাম, বাড়ীর নাম, ল্যান্ডমার্ক) */}
      <div className={compact ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'grid grid-cols-1 sm:grid-cols-2 gap-4'}>
        <div>
          <label htmlFor={`${idPrefix}-bd-post-office`} className={labelClass}>
            {lang === 'bn' ? 'ডাকঘর *' : 'Post Office *'}
          </label>
          <input
            id={`${idPrefix}-bd-post-office`}
            type="text"
            required
            value={value.postOffice}
            onChange={(e) => onChange({ ...value, postOffice: e.target.value })}
            placeholder={lang === 'bn' ? 'যেমন: সাভার বাজার - ১৩৪০' : 'e.g. Savar Bazar - 1340'}
            className={inputBase(Boolean(errors.postOffice))}
          />
          {errors.postOffice && <p className={errClass}>{errors.postOffice}</p>}
        </div>

        <div>
          <label htmlFor={`${idPrefix}-bd-village`} className={labelClass}>
            {lang === 'bn' ? 'গ্রাম / মহল্লা *' : 'Village / Area *'}
          </label>
          <input
            id={`${idPrefix}-bd-village`}
            type="text"
            required
            value={value.village}
            onChange={(e) => onChange({ ...value, village: e.target.value })}
            placeholder={lang === 'bn' ? 'যেমন: দক্ষিণপাড়া / ধানমন্ডি' : 'e.g. Dakshinpara / Dhanmondi'}
            className={inputBase(Boolean(errors.village))}
          />
          {errors.village && <p className={errClass}>{errors.village}</p>}
        </div>

        <div>
          <label htmlFor={`${idPrefix}-bd-house`} className={labelClass}>
            {lang === 'bn' ? 'বাড়ীর নাম / বাসা ও রোড *' : 'House Name / Road *'}
          </label>
          <input
            id={`${idPrefix}-bd-house`}
            type="text"
            required
            value={value.houseName}
            onChange={(e) => onChange({ ...value, houseName: e.target.value })}
            placeholder={lang === 'bn' ? 'যেমন: হাজী বাড়ী, বাসা ১২, রোড ৪' : 'e.g. Haji Bari, House 12, Road 4'}
            className={inputBase(Boolean(errors.houseName))}
          />
          {errors.houseName && <p className={errClass}>{errors.houseName}</p>}
        </div>

        <div>
          <label htmlFor={`${idPrefix}-bd-landmark`} className={labelClass}>
            {lang === 'bn' ? 'ল্যান্ডমার্ক' : 'Landmark'}
          </label>
          <input
            id={`${idPrefix}-bd-landmark`}
            type="text"
            value={value.landmark}
            onChange={(e) => onChange({ ...value, landmark: e.target.value })}
            placeholder={lang === 'bn' ? 'যেমন: বড় মসজিদের পাশে' : 'e.g. Beside Central Mosque'}
            className={inputBase(false)}
          />
        </div>
      </div>

      {/* Live Formatted Delivery Address Preview */}
      {formattedPreview && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-zinc-50 border border-zinc-200/80 text-[11px] text-zinc-600">
          <MapPin className="w-3.5 h-3.5 text-zinc-500 mt-0.5 shrink-0" aria-hidden="true" />
          <p className="leading-relaxed">{formattedPreview}</p>
        </div>
      )}
    </div>
  );
}
