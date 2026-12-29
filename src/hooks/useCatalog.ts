import { useCallback, useEffect, useState } from 'react';
import { CENTER_INFO, type CenterCatalog } from '../shared/types.ts';

const DEFAULT_CATALOG: CenterCatalog = {
  classes: [...CENTER_INFO.classes],
  subjects: [...CENTER_INFO.subjects],
  customClasses: [],
  customSubjects: [],
};

export const CATALOG_UPDATED_EVENT = 'dtc-catalog-updated';

export function emitCatalogUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CATALOG_UPDATED_EVENT));
  }
}

export function useCatalog() {
  const [catalog, setCatalog] = useState<CenterCatalog>(DEFAULT_CATALOG);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/catalog');
      if (!res.ok) return;
      const data = (await res.json()) as CenterCatalog;
      if (Array.isArray(data.classes) && Array.isArray(data.subjects)) {
        setCatalog({
          classes: data.classes.length > 0 ? data.classes : [...CENTER_INFO.classes],
          subjects: data.subjects.length > 0 ? data.subjects : [...CENTER_INFO.subjects],
          customClasses: Array.isArray(data.customClasses) ? data.customClasses : [],
          customSubjects: Array.isArray(data.customSubjects) ? data.customSubjects : [],
        });
      }
    } catch {
      // Keep default catalog silently on network hiccup
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const onUpdated = () => {
      void load();
    };
    window.addEventListener(CATALOG_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(CATALOG_UPDATED_EVENT, onUpdated);
  }, [load]);

  return {
    ...catalog,
    loading,
    reload: load,
  };
}
