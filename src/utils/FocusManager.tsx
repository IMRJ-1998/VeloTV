import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';

export type FocusZone = 'stage' | 'gridbar' | 'rows' | 'player';
export type Direction = 'up' | 'down' | 'left' | 'right';

export interface FocusNode {
  id: string;
  zone: FocusZone;
  el: HTMLElement;
  onEnter?: () => void;
  onFocus?: () => void;
  disabled?: boolean;
}

export interface ZoneNavigator {
  onNavigate: (dir: Direction, currentId: string) => void;
}

interface FocusContextValue {
  setFocus: (id: string) => void;
  getFocusedId: () => string | null;
  registerNode: (node: FocusNode) => void;
  unregisterNode: (id: string) => void;
  registerZoneNavigator: (zone: FocusZone, nav: ZoneNavigator) => void;
  unregisterZoneNavigator: (zone: FocusZone) => void;
  setScopeZone: (zone: FocusZone | null) => void;
}

const FocusContext = createContext<FocusContextValue | null>(null);

export const FocusProvider: React.FC<{
  children: React.ReactNode;
  onBack?: () => void;
}> = ({ children, onBack }) => {
  const focusedIdRef = useRef<string | null>(null);
  const nodesRef = useRef<Map<string, FocusNode>>(new Map());
  const zoneNavRef = useRef<Map<FocusZone, ZoneNavigator>>(new Map());
  const scopeZoneRef = useRef<FocusZone | null>(null);
  const preScopeFocusRef = useRef<string | null>(null);
  const rafLockRef = useRef<number | null>(null);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  const setFocus = useCallback((id: string) => {
    const nextNode = nodesRef.current.get(id);
    if (!nextNode || nextNode.disabled) return;
    if (scopeZoneRef.current && nextNode.zone !== scopeZoneRef.current) return;

    const prevId = focusedIdRef.current;
    if (prevId && prevId !== id) {
      const prevNode = nodesRef.current.get(prevId);
      prevNode?.el.classList.remove('is-focused');
    }

    focusedIdRef.current = id;
    nextNode.el.classList.add('is-focused');
    nextNode.onFocus?.();
  }, []);

  const getFocusedId = useCallback(() => focusedIdRef.current, []);

  const registerNode = useCallback((node: FocusNode) => {
    nodesRef.current.set(node.id, node);
    if (focusedIdRef.current === node.id) {
      node.el.classList.add('is-focused');
    }
  }, []);

  const unregisterNode = useCallback((id: string) => {
    const existing = nodesRef.current.get(id);
    existing?.el.classList.remove('is-focused');
    nodesRef.current.delete(id);
  }, []);

  const registerZoneNavigator = useCallback((zone: FocusZone, nav: ZoneNavigator) => {
    zoneNavRef.current.set(zone, nav);
  }, []);

  const unregisterZoneNavigator = useCallback((zone: FocusZone) => {
    zoneNavRef.current.delete(zone);
  }, []);

  const setScopeZone = useCallback(
    (zone: FocusZone | null) => {
      if (zone) {
        preScopeFocusRef.current = focusedIdRef.current;
        scopeZoneRef.current = zone;
      } else {
        scopeZoneRef.current = null;
        const restore = preScopeFocusRef.current;
        if (restore) {
          window.requestAnimationFrame(() => {
            if (nodesRef.current.has(restore)) {
              setFocus(restore);
            }
          });
        }
      }
    },
    [setFocus]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const isEditingInput = activeEl && activeEl.tagName === 'INPUT';

      if (e.key === 'Escape' || e.key === 'Backspace') {
        if (isEditingInput && e.key === 'Backspace') return;
        e.preventDefault();
        if (isEditingInput) {
          activeEl.blur();
          return;
        }
        onBackRef.current?.();
        return;
      }

      const currId = focusedIdRef.current;
      const curr = currId ? nodesRef.current.get(currId) : null;

      if (e.key === 'Enter') {
        if (isEditingInput) {
          activeEl.blur();
          return;
        }
        if (curr && !curr.disabled) {
          e.preventDefault();
          curr.onEnter?.();
        }
        return;
      }

      const dirMap: Record<string, Direction> = {
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: 'left',
        ArrowRight: 'right',
      };
      const dir = dirMap[e.key];
      if (!dir) return;

      if (isEditingInput && (dir === 'left' || dir === 'right')) {
        return;
      }

      e.preventDefault();
      if (isEditingInput && (dir === 'up' || dir === 'down')) {
        activeEl.blur();
      }

      if (rafLockRef.current !== null) return;

      rafLockRef.current = window.requestAnimationFrame(() => {
        rafLockRef.current = null;
        const activeId = focusedIdRef.current;
        const activeNode = activeId ? nodesRef.current.get(activeId) : null;

        if (!activeNode) {
          const fallbackId = scopeZoneRef.current === 'player' ? 'osd_play' : 'stage_fullscreen';
          setFocus(fallbackId);
          return;
        }

        const nav = zoneNavRef.current.get(activeNode.zone);
        nav?.onNavigate(dir, activeNode.id);
      });
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (rafLockRef.current !== null) {
        window.cancelAnimationFrame(rafLockRef.current);
      }
    };
  }, [setFocus]);

  const contextValue = useMemo<FocusContextValue>(
    () => ({
      setFocus,
      getFocusedId,
      registerNode,
      unregisterNode,
      registerZoneNavigator,
      unregisterZoneNavigator,
      setScopeZone,
    }),
    [
      setFocus,
      getFocusedId,
      registerNode,
      unregisterNode,
      registerZoneNavigator,
      unregisterZoneNavigator,
      setScopeZone,
    ]
  );

  return <FocusContext.Provider value={contextValue}>{children}</FocusContext.Provider>;
};

export function useFocusManager(): FocusContextValue {
  const ctx = useContext(FocusContext);
  if (!ctx) throw new Error('useFocusManager must be used inside FocusProvider');
  return ctx;
}

export function useFocusable(options: {
  id: string;
  zone: FocusZone;
  onEnter?: () => void;
  onFocus?: () => void;
  disabled?: boolean;
}) {
  const { id, zone, onEnter, onFocus, disabled } = options;
  const ctx = useFocusManager();
  const ref = useRef<HTMLButtonElement | HTMLDivElement | null>(null);
  const onEnterRef = useRef(onEnter);
  const onFocusRef = useRef(onFocus);
  onEnterRef.current = onEnter;
  onFocusRef.current = onFocus;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    ctx.registerNode({
      id,
      zone,
      el,
      disabled,
      onEnter: () => onEnterRef.current?.(),
      onFocus: () => onFocusRef.current?.(),
    });
    return () => ctx.unregisterNode(id);
  }, [id, zone, disabled, ctx]);

  // Preserve imperative .is-focused class across React className updates (e.g. toggling active/primary)
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && ctx.getFocusedId() === id) {
      el.classList.add('is-focused');
    }
  });

  const focusSelf = useCallback(() => {
    ctx.setFocus(id);
  }, [ctx, id]);

  return { ref, focusSelf };
}
