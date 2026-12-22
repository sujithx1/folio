import { type ReactNode, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";

// A small built-in set, grouped and tagged with keywords for search. No external picker needed.
const GROUPS: { name: string; items: [string, string][] }[] = [
  {
    name: "Popular",
    items: [
      ["📄", "page document"],
      ["📝", "memo note write"],
      ["📌", "pin"],
      ["⭐", "star"],
      ["🚀", "rocket launch"],
      ["💡", "idea bulb"],
      ["✅", "check done task"],
      ["🎯", "target goal"],
      ["📚", "books library"],
      ["🗂️", "folder index"],
      ["📅", "calendar date"],
      ["🧠", "brain think"],
      ["🔥", "fire hot"],
      ["✨", "sparkles"],
      ["❤️", "heart love"],
      ["👋", "wave hello"],
      ["🏠", "home house"],
      ["📊", "chart stats"],
      ["🛠️", "tools build"],
      ["🎉", "party celebrate"],
    ],
  },
  {
    name: "Work",
    items: [
      ["💼", "briefcase work"],
      ["📈", "growth chart up"],
      ["📉", "chart down"],
      ["🗓️", "calendar plan"],
      ["📋", "clipboard"],
      ["📎", "paperclip"],
      ["✏️", "pencil edit"],
      ["🖊️", "pen"],
      ["📁", "folder"],
      ["🗃️", "file box archive"],
      ["🧾", "receipt invoice"],
      ["💰", "money"],
      ["🏦", "bank"],
      ["📦", "package box"],
      ["🔖", "bookmark"],
      ["🧪", "test lab"],
      ["🐛", "bug"],
      ["⚙️", "settings gear"],
      ["🔒", "lock private"],
      ["🔑", "key"],
      ["📣", "announce megaphone"],
      ["🤝", "deal handshake"],
      ["🏆", "trophy win"],
      ["⏰", "alarm time"],
      ["🧭", "compass"],
    ],
  },
  {
    name: "Objects",
    items: [
      ["💻", "laptop computer"],
      ["🖥️", "desktop"],
      ["📱", "phone mobile"],
      ["⌨️", "keyboard"],
      ["🖼️", "picture image"],
      ["🎨", "art palette design"],
      ["🎵", "music"],
      ["🎬", "film movie"],
      ["📷", "camera photo"],
      ["🎮", "game"],
      ["📖", "book read"],
      ["🗺️", "map"],
      ["✈️", "plane travel"],
      ["🚗", "car"],
      ["🏃", "run sport"],
      ["☕", "coffee"],
      ["🍕", "pizza food"],
      ["🍎", "apple fruit"],
      ["🌱", "plant grow"],
      ["🌍", "world globe"],
    ],
  },
  {
    name: "Symbols",
    items: [
      ["❗", "important"],
      ["❓", "question"],
      ["⚠️", "warning"],
      ["🚧", "construction wip"],
      ["🔴", "red"],
      ["🟠", "orange"],
      ["🟡", "yellow"],
      ["🟢", "green"],
      ["🔵", "blue"],
      ["🟣", "purple"],
      ["⚫", "black"],
      ["⚪", "white"],
      ["🔶", "diamond"],
      ["💎", "gem"],
      ["♻️", "recycle"],
      ["➡️", "arrow right"],
      ["🔗", "link"],
      ["💬", "chat comment"],
      ["🧩", "puzzle"],
      ["🎲", "dice random"],
    ],
  },
  {
    name: "Faces",
    items: [
      ["😀", "smile happy"],
      ["😎", "cool"],
      ["🤔", "thinking"],
      ["😴", "sleep"],
      ["🥳", "party"],
      ["🤖", "robot"],
      ["👻", "ghost"],
      ["👀", "eyes look"],
      ["🙌", "hands"],
      ["👍", "thumbs up"],
      ["🐱", "cat"],
      ["🐶", "dog"],
      ["🦊", "fox"],
      ["🐼", "panda"],
      ["🦄", "unicorn"],
    ],
  },
];

export function EmojiPicker({
  value,
  onChange,
  children,
  allowRemove = true,
}: {
  value?: string | null;
  onChange: (emoji: string | null) => void;
  children: ReactNode;
  allowRemove?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return GROUPS;
    return [{ name: "Results", items: GROUPS.flatMap((g) => g.items).filter(([, k]) => k.includes(term)) }];
  }, [q]);

  const pick = (e: string | null) => {
    onChange(e);
    setOpen(false);
    setQ("");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-80 p-2" align="start">
        <div className="flex gap-2">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search icons…"
            className="h-8"
            autoFocus
          />
          {allowRemove && value && (
            <Button variant="ghost" size="sm" onClick={() => pick(null)}>
              Remove
            </Button>
          )}
        </div>
        <ScrollArea className="mt-2 h-64">
          {filtered.map((g) => (
            <div key={g.name} className="mb-2">
              <p className="px-1 pb-1 text-xs text-muted-foreground">{g.name}</p>
              <div className="grid grid-cols-8 gap-0.5">
                {g.items.map(([e, k]) => (
                  <button
                    type="button"
                    key={e + k}
                    title={k}
                    onClick={() => pick(e)}
                    className="grid size-8 place-items-center rounded-md text-lg hover:bg-accent"
                  >
                    {e}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {filtered[0]?.items.length === 0 && (
            <p className="p-4 text-center text-sm text-muted-foreground">No match</p>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
