import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

// Preset covers are stored as "preset:<n>", links as plain https URLs. Nothing is uploaded.
export const COVER_PRESETS = [
  "linear-gradient(135deg,#f6d365,#fda085)",
  "linear-gradient(135deg,#a1c4fd,#c2e9fb)",
  "linear-gradient(135deg,#84fab0,#8fd3f4)",
  "linear-gradient(135deg,#fbc2eb,#a6c1ee)",
  "linear-gradient(135deg,#ff9a9e,#fecfef)",
  "linear-gradient(135deg,#667eea,#764ba2)",
  "linear-gradient(135deg,#43e97b,#38f9d7)",
  "linear-gradient(135deg,#fa709a,#fee140)",
  "linear-gradient(135deg,#30cfd0,#330867)",
  "linear-gradient(135deg,#0f2027,#2c5364)",
  "linear-gradient(180deg,#e0c3fc,#8ec5fc)",
  "linear-gradient(135deg,#f5f7fa,#c3cfe2)",
  "#e9e5e3",
  "#f8e7d1",
  "#dbeddb",
  "#d3e5ef",
  "#e8deee",
  "#f5e0e9",
];

export function coverStyle(cover: string | null | undefined): React.CSSProperties | undefined {
  if (!cover) return undefined;
  if (cover.startsWith("preset:"))
    return { background: COVER_PRESETS[Number(cover.slice(7))] ?? COVER_PRESETS[0] };
  if (/^https?:\/\//.test(cover))
    return {
      backgroundImage: `url("${cover.replace(/"/g, "%22")}")`,
      backgroundSize: "cover",
      backgroundPosition: "center",
    };
  return undefined;
}

export const randomCover = () => `preset:${Math.floor(Math.random() * 12)}`;

export function CoverPicker({
  onChange,
  children,
}: {
  onChange: (cover: string | null) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const pick = (c: string | null) => {
    onChange(c);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-[26rem]" align="end">
        <Tabs defaultValue="gallery">
          <div className="flex items-center justify-between">
            <TabsList>
              <TabsTrigger value="gallery">Gallery</TabsTrigger>
              <TabsTrigger value="link">Link</TabsTrigger>
            </TabsList>
            <Button variant="ghost" size="sm" onClick={() => pick(null)}>
              Remove
            </Button>
          </div>
          <TabsContent value="gallery" className="mt-3 grid grid-cols-6 gap-1.5">
            {COVER_PRESETS.map((bg, i) => (
              <button
                type="button"
                key={bg}
                onClick={() => pick(`preset:${i}`)}
                style={{ background: bg }}
                className="h-10 rounded-md ring-offset-2 hover:ring-2 hover:ring-ring"
                aria-label={`Cover ${i + 1}`}
              />
            ))}
          </TabsContent>
          <TabsContent value="link" className="mt-3">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (/^https:\/\/\S+$/.test(url)) pick(url.trim());
              }}
            >
              <Input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="Paste an image link (https://…)"
              />
              <Button type="submit" disabled={!/^https:\/\/\S+$/.test(url)}>
                Add
              </Button>
            </form>
            <p className="mt-2 text-xs text-muted-foreground">
              Works with any image on the web. Uploads are coming later.
            </p>
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}
