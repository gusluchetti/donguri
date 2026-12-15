import type { Virtualizer } from "@tanstack/react-virtual";
import { useEffect, useRef, useState } from "react";
import { useHotkey, useHotkeySequence } from "~/lib/hotkeys/use-hotkey";

export function useListCursor({
  itemCount,
  virtualizer,
  fetchNextPage,
  hasNextPage,
  enabled = true,
}: {
  itemCount: number;
  virtualizer: Virtualizer<HTMLDivElement, Element>;
  fetchNextPage: () => void;
  hasNextPage: boolean;
  enabled?: boolean;
}) {
  const [selectedIndex, setSelectedIndex] = useState(-1);

  // Reset when item count drops (new search/filter)
  const count = useRef(itemCount);
  useEffect(() => {
    if (itemCount < count.current) setSelectedIndex(-1);
    count.current = itemCount;
  }, [itemCount]);

  // The picked row is brought on screen when the pick moves, and only then: more rows arriving
  // under a row picked long ago must not pull the list back up to it.
  useEffect(() => {
    if (selectedIndex >= 0 && selectedIndex < count.current) {
      virtualizer.scrollToIndex(selectedIndex, { align: "auto" });
    }
  }, [selectedIndex, virtualizer]);

  useEffect(() => {
    if (selectedIndex >= 0 && selectedIndex >= itemCount - 5 && hasNextPage) {
      fetchNextPage();
    }
  }, [selectedIndex, itemCount, hasNextPage, fetchNextPage]);

  const moveDown = () => {
    setSelectedIndex((prev) => Math.min(prev + 1, itemCount - 1));
  };
  useHotkey("J", moveDown, { enabled: enabled && itemCount > 0 });
  useHotkey("ArrowDown", moveDown, { enabled: enabled && itemCount > 0 });

  const moveUp = () => {
    setSelectedIndex((prev) => (prev <= 0 ? prev : prev - 1));
  };
  useHotkey("K", moveUp, { enabled: enabled && itemCount > 0 });
  useHotkey("ArrowUp", moveUp, { enabled: enabled && itemCount > 0 });

  useHotkey(
    "Shift+G",
    () => {
      if (itemCount > 0) setSelectedIndex(itemCount - 1);
    },
    { enabled },
  );

  useHotkeySequence(
    ["G", "G"],
    () => {
      if (itemCount > 0) setSelectedIndex(0);
    },
    { enabled },
  );

  return { selectedIndex, setSelectedIndex };
}
