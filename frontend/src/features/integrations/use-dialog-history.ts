import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { poll } from "../../shared/live";
import { DialogCache } from "./bitrix-cache";
import {
  historyData,
  historyPage,
  initialHistory,
  newerHistory,
  olderHistory,
  type DialogHistory,
} from "./dialog-history";

type Anchor = { id: string; top: number } | "bottom" | null;
// offsetTop ignores the entrance animation's translateY. Measuring transformed
// rectangles would add a small scroll jump whenever another page arrives.
function layoutTop(element: HTMLElement, root: HTMLElement) {
  const offset = (node: HTMLElement) => {
    let top = 0;
    for (
      let current: HTMLElement | null = node;
      current;
      current = current.offsetParent as HTMLElement | null
    )
      top += current.offsetTop;
    return top;
  };
  return offset(element) - offset(root) - root.scrollTop;
}
export function useDialogHistory(
  account: string,
  dialog: string,
  cache: DialogCache,
  refresh: number,
) {
  const [history, setHistory] = useState(() =>
    initialHistory(
      cache.get(account, dialog, "") || historyPage({ items: [] }),
    ),
  );
  const current = useRef(history);
  const scroll = useRef<HTMLDivElement>(null);
  const bottom = useRef(true);
  const anchor = useRef<Anchor>("bottom");
  const [loading, setLoading] = useState(!history.first.items.length);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState("");
  const [edgeError, setEdgeError] = useState("");
  const [edge, setEdge] = useState<"older" | "newer" | "">("");
  const edgeRequest = useRef<AbortController | null>(null);
  const edgeLock = useRef(false);
  const failedEdge = useRef<"older" | "newer">("older");
  const alive = useRef(true);
  const wantLatest = useRef(false);
  const [fresh, setFresh] = useState(false);
  const [reload, setReload] = useState(0);
  const data = useMemo(() => historyData(history), [history]);

  function publish(value: DialogHistory, toBottom = false) {
    const root = scroll.current;
    anchor.current = toBottom ? "bottom" : null;
    if (root && !toBottom) {
      const top = root.getBoundingClientRect().top;
      const visible = [
        ...root.querySelectorAll<HTMLElement>("[data-history-message]"),
      ].find((el) => el.getBoundingClientRect().bottom > top);
      if (visible)
        anchor.current = {
          id: visible.dataset.historyMessage!,
          top: layoutTop(visible, root),
        };
    }
    current.current = value;
    setHistory(value);
  }
  useLayoutEffect(() => {
    const root = scroll.current,
      saved = anchor.current;
    if (!root || !saved) return;
    if (saved === "bottom") root.scrollTop = root.scrollHeight;
    else {
      const message = root.querySelector<HTMLElement>(
        `[data-history-message="${saved.id}"]`,
      );
      if (message) root.scrollTop += layoutTop(message, root) - saved.top;
    }
    anchor.current = null;
  }, [history, loading]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      edgeRequest.current?.abort();
    };
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const value = await cache.load(account, dialog, "", abort.signal);
        if (abort.signal.aborted) return;
        const previous = current.current;
        const changed =
          JSON.stringify(previous.first) !== JSON.stringify(value);
        if (
          !edgeLock.current &&
          (!previous.first.items.length ||
            wantLatest.current ||
            (bottom.current && !previous.newer.length))
        ) {
          if (wantLatest.current || changed)
            publish(initialHistory(value), true);
          wantLatest.current = false;
          setFresh(false);
        } else
          setFresh(previous.first.items.at(-1)?.id !== value.items.at(-1)?.id);
        setVerified(true);
        setLoading(false);
        setError("");
      } catch (e) {
        if (!abort.signal.aborted) {
          setError((e as Error).message);
          setLoading(false);
        }
        throw e;
      }
    }
    poll(load, { signal: abort.signal, interval: 4000 });
    return () => abort.abort();
  }, [account, dialog, cache, refresh, reload]);

  // Keep the next scroll boundary ready even beyond the initial unread window.
  useEffect(() => {
    const cursor = data.next;
    if (!verified || !account || !cursor || cache.get(account, dialog, cursor)) return;
    const abort = new AbortController();
    if (!document.hidden && navigator.onLine !== false)
      void cache.load(account, dialog, cursor, abort.signal).catch(() => {});
    return () => abort.abort();
  }, [verified, account, dialog, cache, data.next]);

  async function loadEdge(direction: "older" | "newer") {
    if (edgeLock.current || wantLatest.current) return;
    const previous = current.current;
    const cursor =
      direction === "older"
        ? previous.pages.at(-1)!.data.next
        : previous.newer.at(-1);
    if (cursor === undefined) return;
    edgeLock.current = true;
    failedEdge.current = direction;
    bottom.current = false;
    const abort = new AbortController();
    edgeRequest.current = abort;
    setEdge(direction);
    setEdgeError("");
    try {
      // The first page is pinned while browsing history. A fresh latest page
      // could otherwise skip the messages between the old and new live tails.
      const cached =
        direction === "newer" && cursor === ""
          ? previous.first
          : cache.get(account, dialog, cursor);
      const value = cached || await cache.load(account, dialog, cursor, abort.signal);
      if (abort.signal.aborted || !alive.current) return;
      publish(
        direction === "older"
          ? olderHistory(previous, value)
          : newerHistory(previous, value),
      );
    } catch (e) {
      if (!abort.signal.aborted && alive.current)
        setEdgeError((e as Error).message);
    } finally {
      if (edgeRequest.current === abort) {
        edgeLock.current = false;
        edgeRequest.current = null;
        if (alive.current) setEdge("");
      }
    }
  }
  function latest() {
    edgeRequest.current?.abort();
    edgeRequest.current = null;
    edgeLock.current = false;
    setEdge("");
    setEdgeError("");
    wantLatest.current = true;
    bottom.current = true;
    const cached = cache.get(account, dialog, "");
    if (cached) publish(initialHistory(cached), true);
    setReload((n) => n + 1);
  }
  function onScroll() {
    const root = scroll.current;
    if (!root) return;
    const distance = root.scrollHeight - root.scrollTop - root.clientHeight;
    bottom.current = distance < 90 && !current.current.newer.length;
    if (edgeLock.current || edgeError || error || loading)
      return;
    if (root.scrollTop < 140 && current.current.pages.at(-1)!.data.next)
      void loadEdge("older");
    else if (distance < 140 && current.current.newer.length)
      void loadEdge("newer");
  }
  // Fill short pages without requiring a scroll event that cannot fire yet.
  useEffect(() => {
    onScroll();
  }, [history, verified, loading, edge, edgeError, error]);

  return {
    data,
    scroll,
    loading,
    verified,
    error,
    edgeError,
    edge,
    fresh,
    hasNewer: history.newer.length > 0,
    onScroll,
    latest,
    setReload,
    loadOlder: () => loadEdge("older"),
    loadNewer: () => loadEdge("newer"),
    retryEdge: () => loadEdge(failedEdge.current),
  };
}
