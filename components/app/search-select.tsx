"use client";

import { Combobox } from "@base-ui/react/combobox";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { cn } from "@/lib/utils";

export type SearchOption = {
  value: string;
  label: string;
  /** Other words that find this option. */
  aliases?: string[];
};

type Item = SearchOption & { custom?: boolean };

/** Long lists show this many. Typing finds the rest. */
const MAX_SHOWN = 100;

/** "São Paulo" → "sao paulo", so accents and capitals never matter. */
const fold = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Options that start with the text first, then those that contain it. */
function search(options: SearchOption[], wanted: string): Item[] {
  if (!wanted) return options.slice(0, MAX_SHOWN);
  const exact: Item[] = [];
  const starts: Item[] = [];
  const contains: Item[] = [];
  for (const option of options) {
    const words = [option.label, ...(option.aliases ?? [])].map(fold);
    if (words.includes(wanted)) exact.push(option);
    else if (words.some((word) => word.startsWith(wanted))) starts.push(option);
    else if (words.some((word) => word.includes(wanted))) contains.push(option);
  }
  return [...exact, ...starts, ...contains].slice(0, MAX_SHOWN);
}

/** A dropdown with a search box in it. */
export function SearchSelect({
  id,
  value,
  onChange,
  options,
  placeholder,
  allowCustom = false,
  emptyText = "Nothing found.",
  disabled,
  ...aria
}: {
  id: string;
  value: string | null;
  onChange: (value: string | null) => void;
  options: SearchOption[];
  placeholder?: string;
  /** The user may also use a text that is not in the list. */
  allowCustom?: boolean;
  emptyText?: string;
  disabled?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  // Null until the user types, so opening the list always shows all of it.
  const [typed, setTyped] = useState<string | null>(null);

  const text = (typed ?? "").trim().replace(/\s+/g, " ");
  const items = useMemo(() => {
    const wanted = fold(text);
    const found = search(options, wanted);
    const known = found.some((option) => fold(option.label) === wanted);
    if (allowCustom && text.length > 1 && !known) {
      found.push({ value: text, label: text, custom: true });
    }
    return found;
  }, [options, text, allowCustom]);

  const selected = useMemo<Item | null>(() => {
    if (value === null) return null;
    return (
      options.find((option) => option.value === value) ?? {
        value,
        label: value,
      }
    );
  }, [options, value]);

  /** Leaving the field keeps what was typed, without having to pick it. */
  function keepTyped() {
    if (typed === null) return;
    const wanted = fold(text);
    const match = items.find(
      (item) =>
        !item.custom &&
        [item.label, ...(item.aliases ?? [])].some(
          (word) => fold(word) === wanted,
        ),
    );
    if (match) onChange(match.value);
    else if (allowCustom && text.length > 1) onChange(text);
    setTyped(null);
  }

  return (
    <Combobox.Root<Item>
      items={items}
      filteredItems={items}
      value={selected}
      onValueChange={(item) => {
        onChange(item?.value ?? null);
        if (item) setTyped(null);
      }}
      isItemEqualToValue={(a, b) => a.value === b.value}
      inputValue={typed ?? selected?.label ?? ""}
      onInputValueChange={(next, { reason }) => {
        if (reason === "input-change") setTyped(next);
        else if (reason === "input-clear" || reason === "clear-press") {
          setTyped(next || null);
        }
      }}
      autoHighlight
      disabled={disabled}
    >
      <Combobox.InputGroup className="relative">
        <Combobox.Input
          id={id}
          placeholder={placeholder}
          maxLength={120}
          autoComplete="off"
          onBlur={keepTyped}
          className="h-8 w-full min-w-0 rounded-lg border border-input bg-card py-1 pr-8 pl-2.5 text-base text-ellipsis transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm"
          {...aria}
        />
        <Combobox.Trigger
          aria-label="Show the list"
          className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-ring disabled:opacity-50"
        >
          <ChevronDownIcon className="size-4" aria-hidden="true" />
        </Combobox.Trigger>
      </Combobox.InputGroup>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} className="isolate z-50">
          <Combobox.Popup className="w-(--anchor-width) min-w-48 overflow-hidden rounded-lg bg-popover text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10">
            <Combobox.Empty className="px-2.5 py-2 text-muted-foreground empty:p-0">
              {emptyText}
            </Combobox.Empty>
            <Combobox.List className="max-h-[min(18rem,var(--available-height))] scroll-py-1 overflow-y-auto overscroll-contain p-1 outline-none data-empty:p-0">
              {(item: Item) => (
                <Combobox.Item
                  key={item.custom ? `custom:${item.value}` : item.value}
                  value={item}
                  className={cn(
                    "flex cursor-default items-center gap-2 rounded-md px-1.5 py-1 outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground",
                    item.custom && "text-primary",
                  )}
                >
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    {item.custom ? `Use “${item.label}”` : item.label}
                  </span>
                  <Combobox.ItemIndicator>
                    <CheckIcon className="size-4" aria-hidden="true" />
                  </Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
            {!text && options.length > MAX_SHOWN ? (
              <p className="border-t px-2.5 py-1.5 text-xs text-muted-foreground">
                Type to search all {options.length.toLocaleString("en-US")}.
              </p>
            ) : null}
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
