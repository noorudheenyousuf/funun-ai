'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

export type WorkspaceTabKey = 'favorites' | 'bookmarks' | 'ai_notes' | 'annotations';
export type MainTabKey = 'search' | 'library' | 'workspace' | 'profile';
export type ResponseLengthPref = 'short' | 'medium' | 'long';

export const DEFAULT_TAB_ROUTES: Record<MainTabKey, string> = {
  search: '/',
  library: '/library',
  workspace: '/workspace',
  profile: '/profile',
};

export function getMainTabForPath(pathname: string, fromSaved = false): MainTabKey | null {
  if (pathname === '/' || pIsSearch(pathname)) {
    return 'search';
  }
  if (
    pathname.startsWith('/workspace') ||
    pathname.startsWith('/dashboard') ||
    pathname.startsWith('/bookmarks') ||
    pathname.startsWith('/notes') ||
    pathname.startsWith('/history') ||
    pathname.startsWith('/library/recent') ||
    (pathname.startsWith('/read/') && fromSaved)
  ) {
    return 'workspace';
  }
  if (
    pathname.startsWith('/library') ||
    pathname.startsWith('/categories') ||
    pathname.startsWith('/read/')
  ) {
    return 'library';
  }
  if (pathname.startsWith('/profile') || pathname.startsWith('/settings')) {
    return 'profile';
  }
  return null;
}

function pIsSearch(pathname: string): boolean {
  return pathname.startsWith('/search') || pathname.startsWith('/research');
}

export interface PersistedSearchHit {
  text_block_id: string;
  book_slug: string;
  book_title_ar: string;
  author_name_ar: string | null;
  edition_name_ar: string;
  volume_number: number;
  volume_label: string | null;
  page_number: number;
  printed_page_number: number | null;
  section_title_ar: string | null;
  original_text: string;
  readerUrl: string;
}

export interface PersistedCatalogHit {
  kind: 'book' | 'author';
  id: string;
  slug: string;
  name_ar: string;
  name_en: string;
}

export interface PersistedSearchState {
  mode: 'ai' | 'text';
  aiQuery: string;
  textQuery: string;
  activeSearchQuery: string;
  activeMatchMode: 'keyword' | 'phrase';
  textScope: 'content' | 'titles' | 'authors';
  matchMode: 'keyword' | 'phrase';
  madhhab: string;
  matchHarakat: boolean;
  selectedBookIds: string[];
  selectedAuthorIds: string[];
  hasSearched: boolean;
  textHits: PersistedSearchHit[];
  catalogHits: PersistedCatalogHit[];
  nextPageOffset: string | number | null;
}

export interface PersistedResearchState {
  conversationId: string | null;
  messages: unknown[];
  prompt: string;
  selectedBookIds: string[];
  selectedAuthorIds: string[];
  selectedModel?: string;
}

interface TabStateContextValue {
  searchState: PersistedSearchState | null;
  setSearchState: React.Dispatch<React.SetStateAction<PersistedSearchState | null>>;
  researchState: PersistedResearchState | null;
  setResearchState: React.Dispatch<React.SetStateAction<PersistedResearchState | null>>;
  workspaceTab: WorkspaceTabKey;
  setWorkspaceTab: (tab: WorkspaceTabKey) => void;
  responseLength: ResponseLengthPref;
  setResponseLength: (mode: ResponseLengthPref) => void;
  lastRouteByTab: Record<MainTabKey, string>;
  setTabRoute: (tab: MainTabKey, fullRoute: string) => void;
  isFromSaved: boolean;
}

const SEARCH_STORAGE_KEY = 'funun_tab_search_state_v1';
const RESEARCH_STORAGE_KEY = 'funun_tab_research_state_v1';
const WORKSPACE_STORAGE_KEY = 'funun_tab_workspace_v1';
const RESPONSE_LENGTH_STORAGE_KEY = 'funun_response_length_v1';
const SCROLL_STORAGE_KEY = 'funun_scroll_positions_v1';
const TAB_ROUTES_STORAGE_KEY = 'funun_last_route_by_tab_v1';

function sanitizeRouteForTab(fullRoute: string): string {
  try {
    const url = new URL(fullRoute, 'http://localhost');
    if (url.searchParams.get('drawer') === 'recents') {
      url.searchParams.delete('drawer');
    }
    const qs = url.searchParams.toString();
    return qs ? `${url.pathname}?${qs}` : url.pathname;
  } catch {
    return fullRoute;
  }
}

const TabStateContext = createContext<TabStateContextValue | null>(null);

function readSessionJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeSessionJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function ScrollRestorationHandler({
  onRouteVisit,
}: {
  onRouteVisit: (pathname: string, fullRoute: string, fromSaved: boolean) => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const fromSaved = searchParams?.get('from') === 'saved';
  const routeKey = `${pathname}${searchParams?.toString() ? `?${searchParams.toString()}` : ''}`;

  const currentRouteRef = useRef(routeKey);
  const scrollMapRef = useRef<Record<string, number>>({});
  const isFirstMountRef = useRef(true);

  useEffect(() => {
    scrollMapRef.current = readSessionJson<Record<string, number>>(SCROLL_STORAGE_KEY, {});

    let timer: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        scrollMapRef.current[currentRouteRef.current] = window.scrollY;
        writeSessionJson(SCROLL_STORAGE_KEY, scrollMapRef.current);
      }, 120);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  useEffect(() => {
    currentRouteRef.current = routeKey;
    onRouteVisit(pathname, routeKey, fromSaved);

    if (isFirstMountRef.current) {
      isFirstMountRef.current = false;
      return;
    }

    const savedY = scrollMapRef.current[routeKey];
    if (typeof savedY === 'number' && savedY > 0) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          window.scrollTo({ top: savedY, behavior: 'instant' as ScrollBehavior });
        });
      });
    }
  }, [pathname, routeKey, onRouteVisit]);

  return null;
}

export function TabStateProvider({ children }: { children: React.ReactNode }) {
  const [searchState, setSearchState] = useState<PersistedSearchState | null>(() =>
    readSessionJson<PersistedSearchState | null>(SEARCH_STORAGE_KEY, null)
  );
  const [researchState, setResearchState] = useState<PersistedResearchState | null>(() =>
    readSessionJson<PersistedResearchState | null>(RESEARCH_STORAGE_KEY, null)
  );
  const [workspaceTab, setWorkspaceTabState] = useState<WorkspaceTabKey>(() =>
    readSessionJson<WorkspaceTabKey>(WORKSPACE_STORAGE_KEY, 'favorites')
  );
  const [responseLength, setResponseLengthState] = useState<ResponseLengthPref>(() =>
    readSessionJson<ResponseLengthPref>(RESPONSE_LENGTH_STORAGE_KEY, 'medium')
  );
  const [lastRouteByTab, setLastRouteByTab] = useState<Record<MainTabKey, string>>(() => ({
    ...DEFAULT_TAB_ROUTES,
    ...readSessionJson<Partial<Record<MainTabKey, string>>>(TAB_ROUTES_STORAGE_KEY, {}),
  }));

  useEffect(() => {
    if (searchState === null) {
      if (typeof window !== 'undefined') window.sessionStorage.removeItem(SEARCH_STORAGE_KEY);
    } else {
      writeSessionJson(SEARCH_STORAGE_KEY, searchState);
    }
  }, [searchState]);

  useEffect(() => {
    if (researchState === null) {
      if (typeof window !== 'undefined') window.sessionStorage.removeItem(RESEARCH_STORAGE_KEY);
    } else {
      writeSessionJson(RESEARCH_STORAGE_KEY, researchState);
    }
  }, [researchState]);

  const setWorkspaceTab = useCallback((tab: WorkspaceTabKey) => {
    setWorkspaceTabState(tab);
    writeSessionJson(WORKSPACE_STORAGE_KEY, tab);
  }, []);

  const setResponseLength = useCallback((mode: ResponseLengthPref) => {
    setResponseLengthState(mode);
    writeSessionJson(RESPONSE_LENGTH_STORAGE_KEY, mode);
  }, []);

  const setTabRoute = useCallback((tabKey: MainTabKey, fullRoute: string) => {
    const cleaned = sanitizeRouteForTab(fullRoute);
    setLastRouteByTab((prev) => {
      if (prev[tabKey] === cleaned) return prev;
      const next = { ...prev, [tabKey]: cleaned };
      writeSessionJson(TAB_ROUTES_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const [isFromSaved, setIsFromSaved] = useState(false);

  const handleRouteVisit = useCallback(
    (pathname: string, fullRoute: string, fromSaved: boolean) => {
      setIsFromSaved(fromSaved);
      const tabKey = getMainTabForPath(pathname, fromSaved);
      if (!tabKey) return;
      setTabRoute(tabKey, fullRoute);
    },
    [setTabRoute]
  );

  return (
    <TabStateContext.Provider
      value={{
        searchState,
        setSearchState,
        researchState,
        setResearchState,
        workspaceTab,
        setWorkspaceTab,
        responseLength,
        setResponseLength,
        lastRouteByTab,
        setTabRoute,
        isFromSaved,
      }}
    >
      <React.Suspense fallback={null}>
        <ScrollRestorationHandler onRouteVisit={handleRouteVisit} />
      </React.Suspense>
      {children}
    </TabStateContext.Provider>
  );
}

export function useTabState(): TabStateContextValue {
  const ctx = useContext(TabStateContext);
  if (!ctx) {
    throw new Error('useTabState must be used inside TabStateProvider');
  }
  return ctx;
}
