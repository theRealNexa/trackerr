import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarRange, Repeat } from "lucide-react";
import { call, client, errorMessage , rpc} from "@/lib/api";
import { useMe, useTeam } from "@/lib/session";
import { readDraft, useDraft } from "@/lib/drafts";
import { cn } from "@/lib/cn";
import { Button, Field, FormError, Input, Textarea } from "./ui";
import { Modal } from "./ui/Modal";
import { useToast } from "./ui/Toast";

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

interface MilestoneDraft {
  type: "duration" | "daily";
  name: string;
  description: string;
  startDate: string;
  endDate: string;
}

function isDraft(v: unknown): v is MilestoneDraft {
  const d = v as MilestoneDraft | null;
  return (
    !!d &&
    (d.type === "duration" || d.type === "daily") &&
    typeof d.name === "string" &&
    typeof d.description === "string" &&
    typeof d.startDate === "string" &&
    typeof d.endDate === "string"
  );
}

export function MilestoneModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { teamId } = useTeam();
  const userId = useMe().data?.user?.id;
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const [type, setType] = useState<"duration" | "daily">("duration");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStart] = useState(localToday());
  const [endDate, setEnd] = useState("");
  const [restored, setRestored] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const draftKey = open && userId ? `${userId}:${teamId}:milestone-new` : null;

  const reset = () => {
    setName("");
    setDescription("");
    setStart(localToday());
    setEnd("");
    setType("duration");
    setRestored(false);
  };

  // Load any unsent draft each time the modal opens.
  useEffect(() => {
    if (!open) {
      setHydrated(false);
      return;
    }
    const saved = draftKey ? readDraft<unknown>(draftKey) : null;
    if (isDraft(saved) && (saved.name.trim() || saved.description.trim() || saved.endDate)) {
      setType(saved.type);
      setName(saved.name);
      setDescription(saved.description);
      // A start date that has already passed is replaced with today; the server still enforces its own rules.
      setStart(saved.startDate && saved.startDate >= localToday() ? saved.startDate : localToday());
      setEnd(saved.endDate);
      setRestored(true);
    }
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const hasContent = name.trim() !== "" || description.trim() !== "" || endDate !== "";
  const discard = useDraft<MilestoneDraft>(hydrated ? draftKey : null, { type, name, description, startDate, endDate }, hasContent);

  const m = useMutation({
    mutationFn: () =>
      call(
        client.teams[":teamId"].milestones.$post(rpc({
          param: { teamId },
          json:
            type === "duration"
              ? { type, name, description: description || undefined, startDate, endDate }
              : { type, name, description: description || undefined, startDate },
        })),
      ),
    onSuccess: (r) => {
      discard();
      toast("Milestone created.");
      qc.invalidateQueries({ queryKey: ["team", teamId] });
      reset();
      onClose();
      nav(`/app/milestones/${r.id}`);
    },
  });

  const valid = name.trim().length >= 2 && (type === "daily" || (endDate && endDate >= startDate));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New milestone"
      description="Set a goal for yourself. Only you can report on it."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="milestone-form" loading={m.isPending} disabled={!valid}>
            Create milestone
          </Button>
        </>
      }
    >
      <form
        id="milestone-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) m.mutate();
        }}
      >
        <FormError message={m.error ? errorMessage(m.error) : null} />
        {restored && (
          <p className="flex items-center justify-between gap-3 rounded-md bg-brand-soft px-3 py-2 text-xs text-brand-ink">
            <span>Restored your unsent draft.</span>
            <button
              type="button"
              className="font-medium underline"
              onClick={() => {
                discard();
                reset();
              }}
            >
              Start over
            </button>
          </p>
        )}
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium">Type</legend>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { v: "duration", title: "Duration", body: "Has a start and a deadline", Icon: CalendarRange },
                { v: "daily", title: "Daily", body: "Ongoing, no end date", Icon: Repeat },
              ] as const
            ).map((o) => (
              <label
                key={o.v}
                className={cn(
                  "flex cursor-pointer gap-2.5 rounded-md border p-3 transition-colors",
                  type === o.v ? "border-brand bg-brand-soft" : "border-line-strong hover:bg-surface-2",
                )}
              >
                <input type="radio" name="type" value={o.v} checked={type === o.v} onChange={() => setType(o.v)} className="sr-only" />
                <o.Icon className={cn("mt-0.5 size-4 shrink-0", type === o.v ? "text-brand" : "text-muted")} />
                <span>
                  <span className="block text-sm font-medium">{o.title}</span>
                  <span className="block text-xs text-muted">{o.body}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Name">
          {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} placeholder={type === "duration" ? "Complete CSC 335" : "Practice data structures"} maxLength={100} autoFocus />}
        </Field>
        <Field label="Description" optional>
          {(p) => <Textarea {...p} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What does done look like?" className="min-h-20" maxLength={1000} />}
        </Field>
        <div className={cn("grid gap-3", type === "duration" && "sm:grid-cols-2")}>
          <Field label="Start date">{(p) => <Input {...p} type="date" value={startDate} onChange={(e) => setStart(e.target.value)} />}</Field>
          {type === "duration" && (
            <Field label="Deadline" hint="You can extend it once, before it passes." error={endDate && endDate < startDate ? "Must be on or after the start date." : null}>
              {(p) => <Input {...p} type="date" value={endDate} min={startDate} onChange={(e) => setEnd(e.target.value)} required />}
            </Field>
          )}
        </div>
      </form>
    </Modal>
  );
}