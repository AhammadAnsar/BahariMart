import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { BangladeshDivision } from '../shared/commerce';
import type { DeliveryEstimateResult } from '../shared/catalogDiscovery';
import { api } from '../lib/api';

const STORAGE_KEY = 'baharimart_delivery_division_v1';

export const DELIVERY_DIVISIONS: Array<{
  value: BangladeshDivision;
  labelEn: string;
  labelBn: string;
}> = [
  { value: 'Dhaka Metro', labelEn: 'Dhaka Metro', labelBn: 'ঢাকা মেট্রো' },
  { value: 'Dhaka Sub-Urban', labelEn: 'Dhaka Sub-Urban', labelBn: 'ঢাকা শহরতলী' },
  { value: 'Chattogram', labelEn: 'Chattogram', labelBn: 'চট্টগ্রাম' },
  { value: 'Sylhet', labelEn: 'Sylhet', labelBn: 'সিলেট' },
  { value: 'Rajshahi', labelEn: 'Rajshahi', labelBn: 'রাজশাহী' },
  { value: 'Khulna', labelEn: 'Khulna', labelBn: 'খুলনা' },
  { value: 'Barishal', labelEn: 'Barishal', labelBn: 'বরিশাল' },
  { value: 'Rangpur', labelEn: 'Rangpur', labelBn: 'রংপুর' },
  { value: 'Mymensingh', labelEn: 'Mymensingh', labelBn: 'ময়মনসিংহ' },
];

const VALID_DIVISIONS = new Set<string>(DELIVERY_DIVISIONS.map((d) => d.value));

function loadStoredDivision(): BangladeshDivision {
  if (typeof window === 'undefined') return 'Dhaka Metro';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw && VALID_DIVISIONS.has(raw)) {
      return raw as BangladeshDivision;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'Dhaka Metro';
}

interface DeliveryLocationContextValue {
  division: BangladeshDivision;
  setDivision: (next: BangladeshDivision) => void;
  estimate: DeliveryEstimateResult | null;
  loading: boolean;
}

const DeliveryLocationContext = createContext<DeliveryLocationContextValue>({
  division: 'Dhaka Metro',
  setDivision: () => undefined,
  estimate: null,
  loading: false,
});

export function DeliveryLocationProvider({ children }: { children: ReactNode }) {
  const [division, setDivisionState] = useState<BangladeshDivision>(loadStoredDivision);
  const [estimate, setEstimate] = useState<DeliveryEstimateResult | null>(null);
  const [loading, setLoading] = useState(false);

  const setDivision = useCallback((next: BangladeshDivision) => {
    setDivisionState(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage write errors
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    api
      .getDeliveryEstimate(division, 0, false, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setEstimate(res);
        }
      })
      .catch(() => {
        // Fallback silently; server checkout quote remains authoritative
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [division]);

  const value = useMemo(
    () => ({ division, setDivision, estimate, loading }),
    [division, setDivision, estimate, loading]
  );

  return (
    <DeliveryLocationContext.Provider value={value}>
      {children}
    </DeliveryLocationContext.Provider>
  );
}

export function useDeliveryLocation(): DeliveryLocationContextValue {
  return useContext(DeliveryLocationContext);
}
